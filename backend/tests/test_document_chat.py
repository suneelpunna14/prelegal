import pytest

from app.config import get_settings
from app.document_chat import (
    DocumentTurn,
    FieldUpdate,
    build_messages,
    default_values,
    missing_fields,
    parse_values,
    sanitize_updates,
)
from app.documents import DocumentSpec, load_catalog

TODAY = "2026-12-10"


@pytest.fixture(scope="module")
def csa() -> DocumentSpec:
    doc = load_catalog(get_settings().documents_path).get("cloud-service-agreement")
    assert doc is not None
    return doc


def test_default_values_blank_except_dates_that_follow_today(csa: DocumentSpec) -> None:
    values = default_values(csa, TODAY)
    assert values["effectiveDate"] == TODAY
    assert values["customer.company"] == ""
    assert set(values) == {f.key for f in csa.all_fields}


def test_parse_values_fills_in_missing_keys(csa: DocumentSpec) -> None:
    values = parse_values(csa, {"fees": "$1"})
    assert values["fees"] == "$1"
    assert values["governingLaw"] == ""


@pytest.mark.parametrize(
    "raw",
    [{"fees": None}, {"fees": 5}, {"governingLaw": "x" * 301}, {"effectiveDate": "soon"}, {"unknown": "x"}],
)
def test_parse_values_rejects_what_does_not_fit(csa: DocumentSpec, raw: dict[str, object]) -> None:
    with pytest.raises(ValueError):
        parse_values(csa, raw)


def test_missing_fields_uses_labels_in_order(csa: DocumentSpec) -> None:
    missing = missing_fields(csa, default_values(csa, TODAY))
    assert missing[:2] == ["Customer company name", "Customer signer's name"]
    assert "Effective Date" not in missing  # it follows today
    assert "Customer signer's title" not in missing  # optional
    assert "Technical Support" not in missing  # optional


def test_sanitize_drops_unknown_fields_and_bad_dates_and_trims(csa: DocumentSpec) -> None:
    updates = [
        FieldUpdate(field="customer.company", value="  Acme Inc "),
        FieldUpdate(field="nope", value="x"),
        FieldUpdate(field="effectiveDate", value="2026-02-30"),
        FieldUpdate(field="governingLaw", value="x" * 400),
        FieldUpdate(field="fees", value="y" * 2100),
        FieldUpdate(field="technicalSupport", value=""),
        FieldUpdate(field="customer.company", value="Acme Corp"),
    ]
    cleaned = sanitize_updates(csa, updates)
    assert cleaned == {
        "customer.company": "Acme Corp",
        "governingLaw": "x" * 300,
        "fees": "y" * 2000,
        "technicalSupport": "",
    }


def test_sanitize_keeps_a_valid_date(csa: DocumentSpec) -> None:
    assert sanitize_updates(csa, [FieldUpdate(field="effectiveDate", value=" 2027-01-15 ")]) == {"effectiveDate": "2027-01-15"}


def test_build_messages_describes_the_document_and_its_fields(csa: DocumentSpec) -> None:
    history = [{"role": "user", "content": "Acme and Globex"}]
    values = {**default_values(csa, TODAY), "fees": "$5"}
    system, *rest = build_messages(csa, history, values, TODAY, "- pilot-agreement: Pilot Agreement.")
    text = system["content"]

    assert "Common Paper Cloud Service Agreement" in text
    assert "The two parties are the Customer and the Provider." in text
    assert "- customer.company (Customer company name; required):" in text
    assert "- effectiveDate (Effective Date; required, YYYY-MM-DD, defaults to today):" in text
    assert "- technicalSupport (Technical Support; optional):" in text
    assert '"fees": "$5"' in text
    assert "Required fields still missing: Customer company name," in text
    assert "- pilot-agreement: Pilot Agreement." in text
    assert f"Today's date: {TODAY}" in text
    assert rest == history


def test_response_schema_is_strict() -> None:
    schema = DocumentTurn.model_json_schema()
    for obj in [schema, *schema["$defs"].values()]:
        assert obj["additionalProperties"] is False
        assert set(obj["required"]) == set(obj["properties"])
