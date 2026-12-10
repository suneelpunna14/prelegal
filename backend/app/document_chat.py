"""Drafting any document defined by a field list in documents.json (every type but the Mutual NDA).

Values are a flat map from field key to text, e.g. {"customer.company": "Acme Inc",
"subscriptionPeriod": "1 year"}. The model answers with a list of field changes,
so one response schema serves every document type.
"""

import json

from pydantic import BaseModel, ConfigDict, Field

from app.documents import DocumentSpec, FieldSpec
from app.drafting import COMMON_RULES, MAX_YEAR, MIN_YEAR, DraftTurn, iso_date, truncate, valid_date
from app.llm import LlmClient

FieldValues = dict[str, str]


class FieldUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field: str = Field(description='A field name from the list, e.g. "customer.company".')
    value: str = Field(description='The new value; "" clears the field.')


class DocumentTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str = Field(description="Your next message to the user.")
    switchTo: str | None = Field(description="Id of another supported document the user asked for, else null.")
    updates: list[FieldUpdate] = Field(description="Only the fields the user has just given, changed or cleared.")


# --- Values ---


def default_values(doc: DocumentSpec, today: str) -> FieldValues:
    """Every field blank, except those that default to today's date."""
    return {f.key: today if f.default == "today" else "" for f in doc.all_fields}


def parse_values(doc: DocumentSpec, raw: dict[str, object]) -> FieldValues:
    """The browser's values for `doc`: known keys only, all text within limits. ValueError if not."""
    if unknown := set(raw) - {spec.key for spec in doc.all_fields}:
        raise ValueError(f"unknown fields: {', '.join(sorted(unknown))}")
    values: FieldValues = {}
    for spec in doc.all_fields:
        value = raw.get(spec.key, "")
        if not isinstance(value, str) or len(value) > spec.max_length:
            raise ValueError(f"{spec.key}: expected text of at most {spec.max_length} characters")
        if spec.type == "date" and value:
            iso_date(value)
        values[spec.key] = value
    return values


def missing_fields(doc: DocumentSpec, values: FieldValues) -> list[str]:
    return [f.label for f in doc.all_fields if f.required and not values.get(f.key, "").strip()]


# --- Prompt ---

SYSTEM_PROMPT = """\
You help the user fill in the cover page of a Common Paper {name} by chatting with them. \
{summary}

The two parties are the {party1} and the {party2}.

Fields (the names you use in "updates"):
{fields}

Rules:
- In "updates", list only the fields the user has just given, changed or confirmed, one entry per \
field; leave out every other field. Use "" as the value only when the user asks to clear a field.
- Dates are YYYY-MM-DD, in the years {min_year} to {max_year}. A date that defaults to today changes \
only if the user gives another date.
- When the user names the companies, fill in the company names right away. If it is not clear which \
one is the {party1} and which the {party2}, ask.
- Keep values short and in the style of a contract's cover page (e.g. "12 months", "$5,000 per \
month"); summarize long answers.
{common_rules}
Today's date: {today}
Current values (JSON):
{values}
Required fields still missing: {missing}
"""


def _describe(spec: FieldSpec) -> str:
    kind = "required" if spec.required else "optional"
    extra = ", YYYY-MM-DD, defaults to today" if spec.default == "today" else ", YYYY-MM-DD" if spec.type == "date" else ""
    return f"- {spec.key} ({spec.label}; {kind}{extra}): {spec.description}"


def build_messages(
    doc: DocumentSpec, conversation: list[dict[str, str]], values: FieldValues, today: str, catalog: str
) -> list[dict[str, str]]:
    system = SYSTEM_PROMPT.format(
        name=doc.name,
        summary=doc.summary,
        party1=doc.parties[0].label,
        party2=doc.parties[1].label,
        fields="\n".join(_describe(f) for f in doc.all_fields),
        min_year=MIN_YEAR,
        max_year=MAX_YEAR,
        common_rules=COMMON_RULES.format(catalog=catalog),
        today=today,
        values=json.dumps(values, indent=2, ensure_ascii=False),
        missing=", ".join(missing_fields(doc, values)) or "none",
    )
    return [{"role": "system", "content": system}, *conversation]


# --- Cleaning the model's output ---


def sanitize_updates(doc: DocumentSpec, updates: list[FieldUpdate]) -> FieldValues:
    """The model's updates as {key: value}: unknown fields and unusable dates dropped, text cut to its limit.
    A field listed twice takes its last value."""
    specs = {f.key: f for f in doc.all_fields}
    cleaned: FieldValues = {}
    for update in updates:
        spec = specs.get(update.field)
        if spec is None:
            continue
        value = valid_date(update.value) if spec.type == "date" else truncate(update.value, spec.max_length)
        if value is not None:
            cleaned[spec.key] = value
    return cleaned


# --- A turn ---


def draft_document(
    doc: DocumentSpec,
    llm: LlmClient,
    conversation: list[dict[str, str]],
    values: FieldValues,
    today: str,
    catalog: str,
) -> DraftTurn:
    """Asks the model for the next turn of the conversation about `doc`. Raises LlmError or LlmNotConfigured."""
    turn = llm.structured(build_messages(doc, conversation, values, today, catalog), DocumentTurn)
    updates = sanitize_updates(doc, turn.updates)
    return DraftTurn(
        reply=turn.reply,
        switch_to=turn.switchTo,
        updates=updates,
        missing=missing_fields(doc, {**values, **updates}),
    )
