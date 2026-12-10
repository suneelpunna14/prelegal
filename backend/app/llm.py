"""Structured-output LLM calls through LiteLLM.

Two providers, chosen by which key is set:
- OpenRouter (OPENROUTER_API_KEY), the project default: gpt-oss-120b served by Cerebras.
- OpenAI (OPENAI_API_KEY), used when there is no OpenRouter key: OPENAI_MODEL, gpt-5.4-mini by default.

Knows nothing about documents; callers pass the messages and the Pydantic model
the reply must match.
"""

import logging
from dataclasses import dataclass, field
from typing import Any, Literal, TypeVar

from fastapi import Request
from litellm import completion
from pydantic import BaseModel, Field

from app.config import Settings

logger = logging.getLogger(__name__)

OPENROUTER_MODEL = "openrouter/openai/gpt-oss-120b"
OPENROUTER_EXTRA_BODY = {"provider": {"order": ["cerebras"]}}
DEFAULT_OPENAI_MODEL = "gpt-5.4-mini"
TIMEOUT_SECONDS = 45
MAX_MESSAGE_LENGTH = 4000  # also enforced by the chat box (frontend/components/ChatPanel.tsx)

T = TypeVar("T", bound=BaseModel)


class LlmNotConfigured(Exception):
    """No API key is set, so no call can be made."""


class LlmError(Exception):
    """The call failed or the reply did not match the expected model."""


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)


@dataclass(frozen=True)
class Provider:
    """The model to call and the provider-specific arguments LiteLLM needs for it."""

    model: str
    api_key: str = field(repr=False)
    extra_args: dict[str, Any] = field(default_factory=dict)


def choose_provider(settings: Settings) -> Provider | None:
    """OpenRouter if its key is set, else OpenAI, else None (not configured)."""
    if settings.openrouter_api_key:
        return Provider(OPENROUTER_MODEL, settings.openrouter_api_key, {"extra_body": OPENROUTER_EXTRA_BODY})
    if settings.openai_api_key:
        # drop_params: if OPENAI_MODEL names a model without reasoning_effort, LiteLLM leaves it out.
        model = f"openai/{settings.openai_model or DEFAULT_OPENAI_MODEL}"
        return Provider(model, settings.openai_api_key, {"drop_params": True})
    return None


class LlmClient:
    def __init__(self, provider: Provider | None) -> None:
        self.provider = provider

    def structured(self, messages: list[dict[str, str]], response_model: type[T]) -> T:
        """Sends `messages` and returns the reply parsed as `response_model`."""
        if self.provider is None:
            raise LlmNotConfigured
        try:
            response = completion(
                model=self.provider.model,
                messages=messages,
                response_format=response_model,
                reasoning_effort="low",
                api_key=self.provider.api_key,
                timeout=TIMEOUT_SECONDS,
                **self.provider.extra_args,
            )
            content = response.choices[0].message.content
            if not content:
                raise ValueError("empty reply")
            return response_model.model_validate_json(content)
        except Exception as exc:
            # The details (which may echo the request) stay in the server log.
            logger.exception("LLM call failed")
            raise LlmError from exc


def get_llm(request: Request) -> LlmClient:
    """FastAPI dependency; tests override it with a fake."""
    return LlmClient(choose_provider(request.app.state.settings))
