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
