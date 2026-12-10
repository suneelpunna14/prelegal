import json
from pathlib import Path

import pytest

from app.config import REPO_DIR, get_settings
from app.documents import MUTUAL_NDA, Catalog, load_catalog


@pytest.fixture(scope="module")
def catalog() -> Catalog:
    return load_catalog(get_settings().documents_path)


def test_every_template_in_catalog_json_belongs_to_a_document(catalog: Catalog) -> None:
    templates = {t["filename"] for t in json.loads((REPO_DIR / "catalog.json").read_text(encoding="utf-8"))["templates"]}
    used = {d.standardTerms for d in catalog.documents} | {d.coverPage for d in catalog.documents if d.coverPage}
    assert used == templates


def test_every_referenced_template_exists(catalog: Catalog) -> None:
    for doc in catalog.documents:
        assert (REPO_DIR / "templates" / doc.standardTerms).is_file(), doc.id


def test_documents_other_than_the_nda_have_two_parties_and_required_fields(catalog: Catalog) -> None:
    for doc in catalog.documents:
        if doc.id == MUTUAL_NDA:
            assert doc.fields == [] and doc.coverPage
            continue
        assert len(doc.parties) == 2, doc.id
        assert any(f.required for f in doc.fields), doc.id
        assert len({f.key for f in doc.all_fields}) == len(doc.all_fields), doc.id


def test_party_details_become_fields(catalog: Catalog) -> None:
    doc = catalog.get("business-associate-agreement")
    assert doc is not None
    keys = [f.key for f in doc.all_fields][:8]
    assert keys == [
        "company.company",
        "company.name",
        "company.title",
        "company.noticeAddress",
        "provider.company",
        "provider.name",
        "provider.title",
        "provider.noticeAddress",
    ]
    title = doc.all_fields[2]
    assert (title.label, title.required) == ("Company signer's title", False)


def test_get_returns_none_for_unknown_ids(catalog: Catalog) -> None:
    assert catalog.get("lease") is None
    assert catalog.get(None) is None


def test_describe_lists_each_document_once(catalog: Catalog) -> None:
    lines = catalog.describe().splitlines()
    assert len(lines) == len(catalog.documents) == 11
    assert lines[0].startswith("- mutual-nda: Mutual Non-Disclosure Agreement.")


@pytest.mark.parametrize(
    "documents",
    [
        [{"id": "mutual-nda", "name": "N", "summary": "s", "standardTerms": "a.md"}] * 2,
        [{"id": "x", "name": "X", "summary": "s", "standardTerms": "x.md"}],
        [
            {"id": "mutual-nda", "name": "N", "summary": "s", "standardTerms": "a.md"},
            {"id": "x", "name": "X", "summary": "s", "standardTerms": "x.md", "parties": [], "fields": []},
        ],
    ],
)
def test_rejects_a_malformed_file(tmp_path: Path, documents: list[dict[str, object]]) -> None:
    path = tmp_path / "documents.json"
    path.write_text(json.dumps({"documents": documents}))
    with pytest.raises(ValueError):
        load_catalog(path)
