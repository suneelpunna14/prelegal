"""Drafting the Mutual NDA: its fields, prompt and the clean-up of the model's output.

The NDA keeps a schema of its own (rather than the generic field list in
app/document_chat.py) because its cover page template has term options and
year counts. Field names match the frontend's NdaValues (frontend/lib/nda.ts),
camelCase included, so the browser can merge updates without renaming anything.
"""

import json
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.drafting import (
    COMMON_RULES,
    MAX_LONG_TEXT,
    MAX_TEXT,
    MAX_YEAR,
    MIN_YEAR,
    DraftTurn,
    truncate,
    valid_date,
)
from app.llm import LlmClient

# Keep these in step with frontend/lib/nda.ts.
MIN_TERM_YEARS = 1
MAX_TERM_YEARS = 10

MndaTerm = Literal["expires", "until-terminated"]
ConfidentialityTerm = Literal["years", "perpetual"]

Text = Annotated[str, Field(max_length=MAX_TEXT)]
LongText = Annotated[str, Field(max_length=MAX_LONG_TEXT)]


# --- The values the browser sends ---


class Party(BaseModel):
    name: Text = ""
    title: Text = ""
    company: Text = ""
    noticeAddress: Text = ""


class NdaValues(BaseModel):
    purpose: LongText = ""
    effectiveDate: Annotated[str, Field(max_length=10)] = ""
    mndaTerm: MndaTerm = "expires"
    mndaTermYears: Annotated[int, Field(ge=0, le=100)] = 1
    confidentialityTerm: ConfidentialityTerm = "years"
    confidentialityYears: Annotated[int, Field(ge=0, le=100)] = 1
    governingLaw: Text = ""
    jurisdiction: Text = ""
    modifications: LongText = ""
    party1: Party = Party()
    party2: Party = Party()


# Starting values, as frontend/lib/nda.ts defaultNdaValues (the date is today's, filled in by the caller).
DEFAULT_PURPOSE = "Evaluating whether to enter into a business relationship with the other party."


def default_values(today: str) -> NdaValues:
    return NdaValues(purpose=DEFAULT_PURPOSE, effectiveDate=today)


# --- What the LLM returns ---
# Every field is required but nullable, as OpenAI-style strict structured outputs
# need: null means "leave unchanged", an empty string means "clear".


class PartyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None
    title: str | None
    company: str | None
    noticeAddress: str | None


class NdaUpdates(BaseModel):
    model_config = ConfigDict(extra="forbid")

    purpose: str | None
    effectiveDate: str | None = Field(description="YYYY-MM-DD")
    mndaTerm: MndaTerm | None
    mndaTermYears: int | None = Field(description=f"{MIN_TERM_YEARS}-{MAX_TERM_YEARS}")
    confidentialityTerm: ConfidentialityTerm | None
    confidentialityYears: int | None = Field(description=f"{MIN_TERM_YEARS}-{MAX_TERM_YEARS}")
    governingLaw: str | None
    jurisdiction: str | None
    modifications: str | None
    party1: PartyUpdate | None
    party2: PartyUpdate | None


class NdaTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str = Field(description="Your next message to the user.")
    switchTo: str | None = Field(description="Id of another supported document the user asked for, else null.")
    updates: NdaUpdates


# --- Prompt ---

REQUIRED_FIELDS: list[tuple[str, str]] = [
    ("party1.company", "Party 1 company"),
    ("party1.name", "Party 1 signer's name"),
    ("party1.noticeAddress", "Party 1 notice address"),
    ("party2.company", "Party 2 company"),
    ("party2.name", "Party 2 signer's name"),
    ("party2.noticeAddress", "Party 2 notice address"),
    ("purpose", "purpose"),
    ("effectiveDate", "effective date"),
    ("governingLaw", "governing law"),
    ("jurisdiction", "jurisdiction"),
]

SYSTEM_PROMPT = """\
You help the user fill in the cover page of a Common Paper Mutual Non-Disclosure Agreement (MNDA) \
by chatting with them.

Fields (the names you use in "updates"):
- purpose: how the parties may use each other's confidential information.
- effectiveDate: YYYY-MM-DD, in the years {min_year} to {max_year}. It defaults to today; change it \
only if the user gives another date.
- mndaTerm: "expires" (after mndaTermYears years) or "until-terminated".
- mndaTermYears: whole number of years, {min_years} to {max_years}.
- confidentialityTerm: "years" (confidentialityYears years) or "perpetual".
- confidentialityYears: whole number of years, {min_years} to {max_years}.
- governingLaw: the US state whose laws govern, e.g. "Delaware".
- jurisdiction: city or county and state of the courts, e.g. "courts located in New Castle, DE".
- modifications: optional changes to the standard terms, one per line.
- party1 and party2: each has company, name (the person who signs), title (optional) and \
noticeAddress (an email or postal address for legal notices).

Rules:
- In "updates", set only the fields the user has just given or confirmed; use null for every other \
field. Use "" only when the user asks to clear a field. For a party, set only the sub-fields that change.
- When the user names the companies, set party1.company and party2.company right away (the first \
one named is party1) without asking them to confirm the spelling.
- If the user asks for a term outside {min_years}-{max_years} years, explain the limit and suggest \
the nearest allowed value or the other option.
{common_rules}
Today's date: {today}
Current values (JSON):
{values}
Required fields still missing: {missing}
"""


def missing_fields(values: NdaValues) -> list[str]:
    data = values.model_dump()
    missing = []
    for path, label in REQUIRED_FIELDS:
        value = data
        for key in path.split("."):
            value = value[key]
        if not value.strip():
            missing.append(label)
    return missing


def build_messages(
    conversation: list[dict[str, str]], values: NdaValues, today: str, catalog: str
) -> list[dict[str, str]]:
    system = SYSTEM_PROMPT.format(
        min_years=MIN_TERM_YEARS,
        max_years=MAX_TERM_YEARS,
        min_year=MIN_YEAR,
        max_year=MAX_YEAR,
        common_rules=COMMON_RULES.format(catalog=catalog),
        today=today,
        values=json.dumps(values.model_dump(), indent=2, ensure_ascii=False),
        missing=", ".join(missing_fields(values)) or "none",
    )
    return [{"role": "system", "content": system}, *conversation]


# --- Cleaning the model's output ---


def _clamp_years(value: int | None) -> int | None:
    return None if value is None else min(max(value, MIN_TERM_YEARS), MAX_TERM_YEARS)


def _clean_party(party: PartyUpdate | None) -> PartyUpdate | None:
    if party is None:
        return None
    return PartyUpdate(
        name=truncate(party.name, MAX_TEXT),
        title=truncate(party.title, MAX_TEXT),
        company=truncate(party.company, MAX_TEXT),
        noticeAddress=truncate(party.noticeAddress, MAX_TEXT),
    )


def sanitize_updates(updates: NdaUpdates) -> NdaUpdates:
    """Keeps the model's updates within what the frontend accepts: lengths, 1-10 years, real dates in range."""
    return NdaUpdates(
        purpose=truncate(updates.purpose, MAX_LONG_TEXT),
        effectiveDate=valid_date(updates.effectiveDate),
        mndaTerm=updates.mndaTerm,
        mndaTermYears=_clamp_years(updates.mndaTermYears),
        confidentialityTerm=updates.confidentialityTerm,
        confidentialityYears=_clamp_years(updates.confidentialityYears),
        governingLaw=truncate(updates.governingLaw, MAX_TEXT),
        jurisdiction=truncate(updates.jurisdiction, MAX_TEXT),
        modifications=truncate(updates.modifications, MAX_LONG_TEXT),
        party1=_clean_party(updates.party1),
        party2=_clean_party(updates.party2),
    )


def apply_updates(values: NdaValues, updates: NdaUpdates) -> NdaValues:
    """`values` with every non-null update applied, as the browser will do it (frontend/lib/ndaChat.ts)."""
    data = values.model_dump()
    for key, value in updates.model_dump().items():
        if isinstance(value, dict):
            data[key].update({k: v for k, v in value.items() if v is not None})
        elif value is not None:
            data[key] = value
    return NdaValues.model_validate(data)


# --- A turn ---


def draft_nda(llm: LlmClient, conversation: list[dict[str, str]], values: NdaValues, today: str, catalog: str) -> DraftTurn:
    """Asks the model for the next turn of the NDA conversation. Raises LlmError or LlmNotConfigured."""
    turn = llm.structured(build_messages(conversation, values, today, catalog), NdaTurn)
    updates = sanitize_updates(turn.updates)
    return DraftTurn(
        reply=turn.reply,
        switch_to=turn.switchTo,
        updates=updates.model_dump(),
        missing=missing_fields(apply_updates(values, updates)),
    )
