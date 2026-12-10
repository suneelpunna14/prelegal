from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from tests.helpers import count_users, insert_user


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_unknown_api_path_is_a_json_404(client: TestClient) -> None:
    for method in ("get", "post"):
        response = client.request(method, "/api/does-not-exist")
        assert response.status_code == 404
        assert response.json() == {"detail": "Not found"}


def test_serves_the_frontend_home_page(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "home" in response.text
    assert response.headers["content-type"].startswith("text/html")


def test_serves_a_page_folder_with_a_trailing_slash(client: TestClient) -> None:
    response = client.get("/nda/")
    assert response.status_code == 200
    assert "nda page" in response.text


def test_redirects_a_page_without_trailing_slash(client: TestClient) -> None:
    response = client.get("/nda", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"].endswith("/nda/")


def test_serves_static_assets(client: TestClient) -> None:
    response = client.get("/_next/app.js")
    assert response.status_code == 200
    assert "console.log" in response.text


def test_unknown_page_shows_the_frontend_404(client: TestClient) -> None:
    response = client.get("/no-such-page/")
    assert response.status_code == 404
    assert "custom not found" in response.text


def test_each_start_begins_with_an_empty_database(settings: Settings) -> None:
    with TestClient(create_app(settings)):
        assert count_users(settings.db_path) == 0
        insert_user(settings.db_path)
    with TestClient(create_app(settings)):
        assert count_users(settings.db_path) == 0


def test_runs_api_only_without_a_frontend_build(tmp_path: Path) -> None:
    settings = Settings(db_path=tmp_path / "prelegal.db", static_dir=tmp_path / "missing")
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/").status_code == 404
