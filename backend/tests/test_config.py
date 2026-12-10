from pathlib import Path

import pytest

from app.config import BACKEND_DIR, REPO_DIR, get_settings


def test_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("PRELEGAL_DB_PATH", raising=False)
    monkeypatch.delenv("PRELEGAL_STATIC_DIR", raising=False)
    settings = get_settings()
    assert settings.db_path == BACKEND_DIR / "data" / "prelegal.db"
    assert settings.static_dir == REPO_DIR / "frontend" / "out"


def test_environment_overrides(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("PRELEGAL_DB_PATH", str(tmp_path / "x.db"))
    monkeypatch.setenv("PRELEGAL_STATIC_DIR", str(tmp_path / "static"))
    settings = get_settings()
    assert settings.db_path == tmp_path / "x.db"
    assert settings.static_dir == tmp_path / "static"


def test_reads_the_llm_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", " sk-or-test \n")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa-test")
    monkeypatch.setenv("OPENAI_MODEL", "gpt-4.1")
    settings = get_settings()
    assert settings.openrouter_api_key == "sk-or-test"
    assert settings.openai_api_key == "sk-oa-test"
    assert settings.openai_model == "gpt-4.1"
    assert "sk-or-test" not in repr(settings)
    assert "sk-oa-test" not in repr(settings)


@pytest.mark.parametrize("name", ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "OPENAI_MODEL"])
@pytest.mark.parametrize("value", [None, "", "   "])
def test_a_missing_or_blank_llm_setting_is_none(monkeypatch: pytest.MonkeyPatch, name: str, value: str | None) -> None:
    if value is None:
        monkeypatch.delenv(name, raising=False)
    else:
        monkeypatch.setenv(name, value)
    settings = get_settings()
    assert getattr(settings, name.lower()) is None


@pytest.mark.parametrize(("value", "expected"), [(None, False), ("", False), ("0", False), ("no", False), ("1", True), ("true", True), (" YES ", True)])
def test_reads_whether_the_session_cookie_is_secure(monkeypatch: pytest.MonkeyPatch, value: str | None, expected: bool) -> None:
    if value is None:
        monkeypatch.delenv("PRELEGAL_COOKIE_SECURE", raising=False)
    else:
        monkeypatch.setenv("PRELEGAL_COOKIE_SECURE", value)
    assert get_settings().cookie_secure is expected
