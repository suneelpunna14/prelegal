"""Structured-output LLM calls: LiteLLM via OpenRouter, served by Cerebras.

Knows nothing about documents; callers pass the messages and the Pydantic model
the reply must match.
"""

import logging
from typing import Literal, TypeVar

from fastapi import Request
from litellm import completion
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"]}}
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


class LlmClient:
    def __init__(self, api_key: str | None) -> None:
        self.api_key = api_key

    def structured(self, messages: list[dict[str, str]], response_model: type[T]) -> T:
        """Sends `messages` and returns the reply parsed as `response_model`."""
        if not self.api_key:
            raise LlmNotConfigured
        try:
            response = completion(
                model=MODEL,
                messages=messages,
                response_format=response_model,
                reasoning_effort="low",
                extra_body=EXTRA_BODY,
                api_key=self.api_key,
                timeout=TIMEOUT_SECONDS,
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
    return LlmClient(request.app.state.settings.openrouter_api_key)
