from types import SimpleNamespace
from typing import Any

import pytest
from pydantic import BaseModel

from app import llm
from app.llm import EXTRA_BODY, MODEL, LlmClient, LlmError, LlmNotConfigured


class Answer(BaseModel):
    text: str


def fake_response(content: str | None) -> SimpleNamespace:
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])


MESSAGES = [{"role": "user", "content": "hi"}]


def test_calls_litellm_with_the_cerebras_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []

    def completion(**kwargs: Any) -> SimpleNamespace:
        calls.append(kwargs)
        return fake_response('{"text": "hello"}')

    monkeypatch.setattr(llm, "completion", completion)
    result = LlmClient("sk-test").structured(MESSAGES, Answer)

    assert result == Answer(text="hello")
    [kwargs] = calls
    assert kwargs["model"] == MODEL == "openrouter/openai/gpt-oss-120b"
    assert kwargs["extra_body"] == EXTRA_BODY == {"provider": {"order": ["cerebras"]}}
    assert kwargs["response_format"] is Answer
    assert kwargs["reasoning_effort"] == "low"
    assert kwargs["api_key"] == "sk-test"
    assert kwargs["messages"] == MESSAGES
    assert kwargs["timeout"] > 0


@pytest.mark.parametrize("key", [None, ""])
def test_without_a_key_it_raises_before_calling(monkeypatch: pytest.MonkeyPatch, key: str | None) -> None:
    monkeypatch.setattr(llm, "completion", lambda **_: pytest.fail("completion must not be called"))
    with pytest.raises(LlmNotConfigured):
        LlmClient(key).structured(MESSAGES, Answer)


@pytest.mark.parametrize("content", ["not json", '{"other": 1}', "", None])
def test_an_unusable_reply_is_an_llm_error(monkeypatch: pytest.MonkeyPatch, content: str | None) -> None:
    monkeypatch.setattr(llm, "completion", lambda **_: fake_response(content))
    with pytest.raises(LlmError):
        LlmClient("sk-test").structured(MESSAGES, Answer)


def test_a_failed_call_is_an_llm_error(monkeypatch: pytest.MonkeyPatch) -> None:
    def completion(**_: Any) -> None:
        raise TimeoutError("slow")

    monkeypatch.setattr(llm, "completion", completion)
    with pytest.raises(LlmError):
        LlmClient("sk-test").structured(MESSAGES, Answer)
