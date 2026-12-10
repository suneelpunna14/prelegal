from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from tests.helpers import sign_up


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    """A minimal stand-in for the frontend's static export."""
    out = tmp_path / "out"
    (out / "nda").mkdir(parents=True)
    (out / "_next").mkdir()
    (out / "index.html").write_text("<h1>home</h1>")
    (out / "nda" / "index.html").write_text("<h1>nda page</h1>")
    (out / "404.html").write_text("<h1>custom not found</h1>")
    (out / "_next" / "app.js").write_text("console.log('app')")
    return out


@pytest.fixture
def settings(tmp_path: Path, static_dir: Path) -> Settings:
    return Settings(db_path=tmp_path / "data" / "prelegal.db", static_dir=static_dir)


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    # Entering the client runs the app's startup (lifespan), which creates the database.
    with TestClient(create_app(settings)) as test_client:
        yield test_client


@pytest.fixture
def user_client(client: TestClient) -> TestClient:
    """`client`, signed in as a new user."""
    sign_up(client)
    return client
