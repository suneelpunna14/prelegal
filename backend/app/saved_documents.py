"""Each user's saved drafts: /api/documents.

The drafting page saves the document after every assistant reply (its type,
values, the conversation and whether it is complete), so the user can come back
to it later. A draft's values are checked exactly as the chat checks them
(`drafter_for` in app/chat.py), so anything saved can be reopened and drafted on.

Every query is scoped to the signed-in user: another user's document is
indistinguishable from one that does not exist (404).
"""

import json
import sqlite3
from contextlib import AbstractContextManager
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError, field_validator

from app.auth import CurrentUser
from app.chat import drafter_for
from app.db import NOW, connect
from app.llm import ChatMessage

MAX_TITLE = 200
# A saved conversation keeps at most this many messages (the chat sends the latest 40 to the assistant).
MAX_SAVED_MESSAGES = 200
# Generous: the longest document's values are a few kilobytes.
MAX_VALUES_BYTES = 100_000

NOT_FOUND = "Document not found."


class SaveRequest(BaseModel):
    documentType: str
    title: str = Field(max_length=MAX_TITLE)
    values: dict[str, Any]
    messages: Annotated[list[ChatMessage], Field(min_length=1, max_length=MAX_SAVED_MESSAGES)]
    # Whether every required field is filled in (the browser works this out, as it does for the download).
    complete: bool

    @field_validator("title")
    @classmethod
    def title_given(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("the title is empty")
        return value.strip()

    @field_validator("values")
    @classmethod
    def not_too_large(cls, value: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(value)) > MAX_VALUES_BYTES:
            raise ValueError("the values are too large")
        return value


class SavedDocumentSummary(BaseModel):
    id: int
    documentType: str
    title: str
    complete: bool
    createdAt: str
    updatedAt: str


class SavedDocument(SavedDocumentSummary):
    values: dict[str, Any]
    messages: list[ChatMessage]


_SUMMARY_COLUMNS = "id, document_type, title, complete, created_at, updated_at"


def _summary(row: sqlite3.Row) -> SavedDocumentSummary:
    return SavedDocumentSummary(
        id=row["id"],
        documentType=row["document_type"],
        title=row["title"],
        complete=bool(row["complete"]),
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
    )


def _document(row: sqlite3.Row) -> SavedDocument:
    return SavedDocument(
        **_summary(row).model_dump(), values=json.loads(row["values_json"]), messages=json.loads(row["messages_json"])
    )


def _check_values(request: Request, body: SaveRequest) -> None:
    """422 unless the type is one the assistant drafts and the values fit it."""
    doc = request.app.state.catalog.get(body.documentType)
    if doc is None:
        raise HTTPException(status_code=422, detail="Unknown document type.")
    try:
        drafter_for(doc).parse(body.values)
    except (ValidationError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=f"The values do not fit the {doc.name}.") from exc


def _row_values(body: SaveRequest) -> tuple[str, str, str, str, int]:
    messages = json.dumps([m.model_dump() for m in body.messages])
    return body.documentType, body.title, json.dumps(body.values), messages, int(body.complete)


def create_saved_documents_router() -> APIRouter:
    router = APIRouter(prefix="/documents")

    def db(request: Request) -> AbstractContextManager[sqlite3.Connection]:
        return connect(request.app.state.settings.db_path)

    def fetch(connection: sqlite3.Connection, user_id: int, document_id: int) -> SavedDocument:
        row = connection.execute(
            f"SELECT {_SUMMARY_COLUMNS}, values_json, messages_json FROM saved_documents WHERE id = ? AND user_id = ?",
            (document_id, user_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=NOT_FOUND)
        return _document(row)

    @router.get("")
    def list_documents(request: Request, user: CurrentUser) -> list[SavedDocumentSummary]:
        """The user's documents, most recently changed first."""
        with db(request) as connection:
            rows = connection.execute(
                f"SELECT {_SUMMARY_COLUMNS} FROM saved_documents WHERE user_id = ? ORDER BY updated_at DESC, id DESC",
                (user.id,),
            ).fetchall()
        return [_summary(row) for row in rows]

    @router.post("", status_code=201)
    def create_document(body: SaveRequest, request: Request, user: CurrentUser) -> SavedDocument:
        _check_values(request, body)
        with db(request) as connection:
            cursor = connection.execute(
                """INSERT INTO saved_documents (document_type, title, values_json, messages_json, complete, user_id)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (*_row_values(body), user.id),
            )
            assert cursor.lastrowid is not None
            return fetch(connection, user.id, cursor.lastrowid)

    @router.get("/{document_id}")
    def get_document(document_id: int, request: Request, user: CurrentUser) -> SavedDocument:
        with db(request) as connection:
            return fetch(connection, user.id, document_id)

    @router.put("/{document_id}")
    def update_document(document_id: int, body: SaveRequest, request: Request, user: CurrentUser) -> SavedDocument:
        """Replaces the document (its type may change: the user can switch documents mid-conversation)."""
        _check_values(request, body)
        with db(request) as connection:
            cursor = connection.execute(
                f"""UPDATE saved_documents
                    SET document_type = ?, title = ?, values_json = ?, messages_json = ?, complete = ?, updated_at = {NOW}
                    WHERE id = ? AND user_id = ?""",
                (*_row_values(body), document_id, user.id),
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail=NOT_FOUND)
            return fetch(connection, user.id, document_id)

    @router.delete("/{document_id}", status_code=204)
    def delete_document(document_id: int, request: Request, user: CurrentUser) -> None:
        with db(request) as connection:
            cursor = connection.execute(
                "DELETE FROM saved_documents WHERE id = ? AND user_id = ?", (document_id, user.id)
            )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail=NOT_FOUND)

    return router
