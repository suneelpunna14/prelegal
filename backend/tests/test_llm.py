from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from pydantic import BaseModel

from app import llm
from app.config import Settings
from app.llm import (
    DEFAULT_OPENAI_MODEL,
    OPENROUTER_EXTRA_BODY,
    OPENROUTER_MODEL,
    LlmClient,
    LlmError,
    LlmNotConfigured,
    Provider,
    choose_provider,
)


class Answer(BaseModel):
    text: str


def fake_response(content: str | None) -> SimpleNamespace:
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])


MESSAGES = [{"role": "user", "content": "hi"}]
PROVIDER = Provider("some/model", "sk-test", {"extra": 1})


def settings(**keys: str | None) -> Settings:
    return Settings(db_path=Path("x.db"), static_dir=Path("out"), **keys)


def test_openrouter_uses_gpt_oss_on_cerebras() -> None:
    provider = choose_provider(settings(openrouter_api_key="sk-or"))
    assert provider == Provider(
        "openrouter/openai/gpt-oss-120b", "sk-or", {"extra_body": {"provider": {"order": ["cerebras"]}}}
    )
    assert provider.model == OPENROUTER_MODEL and provider.extra_args["extra_body"] == OPENROUTER_EXTRA_BODY


def test_openrouter_wins_when_both_keys_are_set() -> None:
    provider = choose_provider(settings(openrouter_api_key="sk-or", openai_api_key="sk-oa"))
    assert provider is not None and provider.model == OPENROUTER_MODEL


def test_openai_is_used_without_an_openrouter_key() -> None:
    assert choose_provider(settings(openai_api_key="sk-oa")) == Provider(
        f"openai/{DEFAULT_OPENAI_MODEL}", "sk-oa", {"drop_params": True}
    )


def test_the_openai_model_can_be_chosen() -> None:
    provider = choose_provider(settings(openai_api_key="sk-oa", openai_model="gpt-4.1"))
    assert provider is not None and provider.model == "openai/gpt-4.1"


def test_no_key_means_no_provider() -> None:
    assert choose_provider(settings()) is None


def test_keys_are_not_shown_in_repr() -> None:
    assert "sk-test" not in repr(PROVIDER)


def test_calls_litellm_with_the_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []

    def completion(**kwargs: Any) -> SimpleNamespace:
        calls.append(kwargs)
        return fake_response('{"text": "hello"}')

    monkeypatch.setattr(llm, "completion", completion)
    result = LlmClient(PROVIDER).structured(MESSAGES, Answer)

    assert result == Answer(text="hello")
    [kwargs] = calls
    assert kwargs["model"] == "some/model"
    assert kwargs["api_key"] == "sk-test"
    assert kwargs["extra"] == 1
    assert kwargs["response_format"] is Answer
    assert kwargs["reasoning_effort"] == "low"
    assert kwargs["messages"] == MESSAGES
    assert kwargs["timeout"] > 0


def test_without_a_provider_it_raises_before_calling(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(llm, "completion", lambda **_: pytest.fail("completion must not be called"))
    with pytest.raises(LlmNotConfigured):
        LlmClient(None).structured(MESSAGES, Answer)


@pytest.mark.parametrize("content", ["not json", '{"other": 1}', "", None])
def test_an_unusable_reply_is_an_llm_error(monkeypatch: pytest.MonkeyPatch, content: str | None) -> None:
    monkeypatch.setattr(llm, "completion", lambda **_: fake_response(content))
    with pytest.raises(LlmError):
        LlmClient(PROVIDER).structured(MESSAGES, Answer)


def test_a_failed_call_is_an_llm_error(monkeypatch: pytest.MonkeyPatch) -> None:
    def completion(**_: Any) -> None:
        raise TimeoutError("slow")

    monkeypatch.setattr(llm, "completion", completion)
    with pytest.raises(LlmError):
        LlmClient(PROVIDER).structured(MESSAGES, Answer)
