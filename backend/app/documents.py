"""The document types the assistant can draft, read from documents.json at the repository root.

The frontend's build reads the same file (frontend/lib/templates.ts), so both sides
agree on each document's id, parties and fields. The Mutual NDA has no field list
there: it keeps its own schema and cover page template (app/nda_chat.py).
"""

import json
from functools import cached_property
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.drafting import MAX_LONG_TEXT, MAX_TEXT

MUTUAL_NDA = "mutual-nda"

FieldType = Literal["text", "longtext", "date"]


class FieldSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    key: str
    label: str
    description: str
    type: FieldType = "text"
    required: bool = False
    # "today": the field follows the user's local date until the assistant sets one.
    default: Literal["today"] | None = None

    @property
    def max_length(self) -> int:
        return MAX_LONG_TEXT if self.type == "longtext" else MAX_TEXT


class PartySpec(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    key: str
    label: str


# Every party has the same details; each becomes a field keyed "<party>.<detail>", e.g. "customer.company".
PARTY_DETAILS: list[tuple[str, str, str, bool]] = [
    ("company", "company name", "The {party}'s legal company name.", True),
    ("name", "signer's name", "The person who signs for the {party}.", True),
    ("title", "signer's title", "The signer's job title.", False),
    ("noticeAddress", "notice address", "Email or postal address for legal notices to the {party}.", True),
]


class DocumentSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str
    name: str
    summary: str
    standardTerms: str
    coverPage: str | None = None
    parties: list[PartySpec] = Field(default_factory=list)
    fields: list[FieldSpec] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_shape(self) -> "DocumentSpec":
        if self.id != MUTUAL_NDA and (len(self.parties) != 2 or not self.fields):
            raise ValueError(f"{self.id}: needs two parties and at least one field")
        keys = [f.key for f in self.all_fields]
        if len(keys) != len(set(keys)):
            raise ValueError(f"{self.id}: duplicate field keys")
        return self

    @cached_property
    def all_fields(self) -> list[FieldSpec]:
        """The party details (both parties) followed by the document's own fields."""
        party_fields = [
            FieldSpec(
                key=f"{party.key}.{detail}",
                label=f"{party.label} {label}",
                description=description.format(party=party.label),
                required=required,
            )
            for party in self.parties
            for detail, label, description, required in PARTY_DETAILS
        ]
        return party_fields + self.fields


class Catalog(BaseModel):
    documents: list[DocumentSpec]

    @model_validator(mode="after")
    def unique_ids(self) -> "Catalog":
        ids = [d.id for d in self.documents]
        if len(ids) != len(set(ids)) or MUTUAL_NDA not in ids:
            raise ValueError("document ids must be unique and include the Mutual NDA")
        return self

    def get(self, document_id: str | None) -> DocumentSpec | None:
        return next((d for d in self.documents if d.id == document_id), None)

    def describe(self) -> str:
        """One line per document for the prompts: id, name and what it is for."""
        return "\n".join(f"- {d.id}: {d.name}. {d.summary}" for d in self.documents)


def load_catalog(path: Path) -> Catalog:
    return Catalog.model_validate(json.loads(path.read_text(encoding="utf-8")))
