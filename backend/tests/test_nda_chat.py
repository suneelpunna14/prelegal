import pytest

from app.nda_chat import (
    NdaTurn,
    NdaValues,
    Party,
    PartyUpdate,
    apply_updates,
    build_messages,
    default_values,
    missing_fields,
    sanitize_updates,
)
from tests.fakes import nda_turn


def test_build_messages_puts_today_the_values_and_whats_missing_in_the_system_prompt() -> None:
    history = [{"role": "user", "content": "Acme and Globex"}]
    system, *rest = build_messages(history, NdaValues(governingLaw="Delaware"), "2026-12-10", "- mutual-nda: Mutual NDA.")

    assert system["role"] == "system"
    assert "Today's date: 2026-12-10" in system["content"]
    assert '"governingLaw": "Delaware"' in system["content"]
    assert "Party 1 company" in system["content"]  # listed as missing
    assert "- mutual-nda: Mutual NDA." in system["content"]  # the documents it can switch to
    assert "end every reply with a question" in system["content"]
    assert rest == history


def test_default_values_start_with_todays_date_and_the_template_purpose() -> None:
    values = default_values("2026-12-10")
    assert values.effectiveDate == "2026-12-10"
    assert values.purpose.startswith("Evaluating whether")
    assert "effective date" not in missing_fields(values)


def test_sanitize_clamps_years_drops_bad_dates_and_trims_text() -> None:
    cleaned = sanitize_updates(
        nda_turn(
            mndaTermYears=0,
            confidentialityYears=50,
            effectiveDate="2026-02-30",
            governingLaw="  Delaware  " + "x" * 400,
            party2=PartyUpdate(name=" Jo ", title=None, company="", noticeAddress=None),
        ).updates
    )
    assert cleaned.mndaTermYears == 1
    assert cleaned.confidentialityYears == 10
    assert cleaned.effectiveDate is None
    assert cleaned.governingLaw is not None and cleaned.governingLaw.startswith("Delaware") and len(cleaned.governingLaw) == 300
    assert cleaned.party2 == PartyUpdate(name="Jo", title=None, company="", noticeAddress=None)


@pytest.mark.parametrize("effective_date", ["1899-12-31", "2200-01-01", "0001-01-01", "next week"])
def test_sanitize_drops_dates_the_frontend_would_reject(effective_date: str) -> None:
    assert sanitize_updates(nda_turn(effectiveDate=effective_date).updates).effectiveDate is None


def test_sanitize_keeps_valid_values() -> None:
    cleaned = sanitize_updates(nda_turn(effectiveDate="2027-01-15", mndaTermYears=3, mndaTerm="expires").updates)
    assert (cleaned.effectiveDate, cleaned.mndaTermYears, cleaned.mndaTerm) == ("2027-01-15", 3, "expires")


def test_apply_updates_merges_like_the_browser() -> None:
    start = NdaValues(governingLaw="Delaware", party1=Party(name="Jane", company="Acme"))
    updated = apply_updates(
        start,
        nda_turn(
            purpose="",
            jurisdiction="New Castle, DE",
            party1=PartyUpdate(name=None, title="CEO", company=None, noticeAddress=None),
        ).updates,
    )
    assert updated.governingLaw == "Delaware"  # null leaves it
    assert updated.purpose == ""  # "" clears it
    assert updated.jurisdiction == "New Castle, DE"
    assert updated.party1 == Party(name="Jane", title="CEO", company="Acme")


def test_missing_fields_lists_blank_required_fields() -> None:
    assert "purpose" not in missing_fields(NdaValues(purpose="Evaluate a deal", effectiveDate="2026-12-10"))
    assert missing_fields(NdaValues(purpose=" "))[-4:] == ["purpose", "effective date", "governing law", "jurisdiction"]


def test_response_schema_is_strict() -> None:
    """Strict structured outputs need every property required and no extra properties, at every level."""
    schema = NdaTurn.model_json_schema()
    for obj in [schema, *schema["$defs"].values()]:
        assert obj["additionalProperties"] is False
        assert set(obj["required"]) == set(obj["properties"])
