"""A stand-in for the LLM and builders for the turns it returns."""

from typing import Any

from pydantic import BaseModel

from app.chat import SelectionTurn
from app.document_chat import DocumentTurn, FieldUpdate
from app.nda_chat import NdaTurn, NdaUpdates

NO_NDA_UPDATES: dict[str, Any] = dict.fromkeys(NdaUpdates.model_fields)


def nda_turn(reply: str = "Who is the other party?", switch_to: str | None = None, **updates: Any) -> NdaTurn:
    return NdaTurn(reply=reply, switchTo=switch_to, updates=NdaUpdates(**{**NO_NDA_UPDATES, **updates}))


def document_turn(reply: str = "Who is the customer?", switch_to: str | None = None, **updates: str) -> DocumentTurn:
    return DocumentTurn(reply=reply, switchTo=switch_to, updates=[FieldUpdate(field=k, value=v) for k, v in updates.items()])


def selection_turn(reply: str = "What would you like to draft?", document_type: str | None = None) -> SelectionTurn:
    return SelectionTurn(reply=reply, documentType=document_type)


class FakeLlm:
    """Stands in for LlmClient: returns (or raises) `results` in order and records each call."""

    def __init__(self, *results: BaseModel | Exception) -> None:
        self.results = list(results)
        self.calls: list[tuple[list[dict[str, str]], type[BaseModel]]] = []

    def queue(self, *results: BaseModel | Exception) -> None:
        self.results = list(results)

    def structured(self, messages: list[dict[str, str]], response_model: type[BaseModel]) -> Any:
        self.calls.append((messages, response_model))
        result = self.results.pop(0)
        if isinstance(result, Exception):
            raise result
        assert isinstance(result, response_model), f"expected a {response_model.__name__}, got {type(result).__name__}"
        return result

    @property
    def systems(self) -> list[str]:
        """The system prompt of each call."""
        return [messages[0]["content"] for messages, _ in self.calls]
