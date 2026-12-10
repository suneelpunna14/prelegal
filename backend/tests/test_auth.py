from pathlib import Path

from fastapi.testclient import TestClient

from app.auth import SESSION_COOKIE, hash_password, hash_token, verify_password
from app.config import Settings
from app.db import connect
from app.main import create_app
from tests.helpers import PASSWORD, sign_up


def sign_in(client: TestClient, email: str = "jane@example.com", password: str = PASSWORD):  # noqa: ANN201
    return client.post("/api/auth/signin", json={"email": email, "password": password})


def me(client: TestClient) -> dict | None:
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    return response.json()["user"]


# --- Passwords ---


def test_password_hashes_verify_and_are_salted() -> None:
    first, second = hash_password("s3cret-pass"), hash_password("s3cret-pass")
    assert first != second
    assert first.startswith("scrypt$") and "s3cret-pass" not in first
    assert verify_password("s3cret-pass", first)
    assert verify_password("s3cret-pass", second)
    assert not verify_password("wrong-pass", first)


def test_a_malformed_hash_never_verifies() -> None:
    for stored in ["", "x", "bcrypt$1$2$3$aa$bb", "scrypt$16384$8$1$!!$!!", "scrypt$a$b$c$d$e"]:
        assert not verify_password("anything", stored)


# --- Sign up ---


def test_sign_up_creates_the_account_and_signs_in(client: TestClient, settings: Settings) -> None:
    assert me(client) is None
    response = client.post("/api/auth/signup", json={"name": "  Jane Doe ", "email": " jane@example.com", "password": PASSWORD})

    assert response.status_code == 201
    assert response.json() == {"user": {"name": "Jane Doe", "email": "jane@example.com"}}
    assert me(client) == {"name": "Jane Doe", "email": "jane@example.com"}

    cookie = response.headers["set-cookie"].lower()
    assert f"{SESSION_COOKIE}=" in cookie
    assert "httponly" in cookie and "samesite=lax" in cookie and "path=/" in cookie
    assert "secure" not in cookie.replace("samesite", "")

    # Neither the password nor the session token is stored.
    token = client.cookies[SESSION_COOKIE]
    with connect(settings.db_path) as connection:
        [stored_hash] = connection.execute("SELECT password_hash FROM users").fetchone()
        [token_hash] = connection.execute("SELECT token_hash FROM sessions").fetchone()
    assert PASSWORD not in stored_hash and verify_password(PASSWORD, stored_hash)
    assert token_hash == hash_token(token) != token


def test_an_email_can_only_sign_up_once_ignoring_case(client: TestClient) -> None:
    sign_up(client, "jane@example.com")
    response = client.post("/api/auth/signup", json={"name": "Other", "email": "JANE@example.com", "password": PASSWORD})
    assert response.status_code == 409
    assert response.json() == {"detail": "An account with this email already exists. Sign in instead."}


def test_sign_up_rejects_invalid_details(client: TestClient) -> None:
    valid = {"name": "Jane", "email": "jane@example.com", "password": PASSWORD}
    for override in [
        {"name": "   "},
        {"name": "x" * 101},
        {"email": "not-an-email"},
        {"email": "a@b"},
        {"email": "x" * 250 + "@example.com"},
        {"password": "short"},
        {"password": "x" * 129},
    ]:
        response = client.post("/api/auth/signup", json={**valid, **override})
        assert response.status_code == 422, override
    assert me(client) is None


def test_sign_up_rejects_a_password_that_cannot_be_hashed(client: TestClient) -> None:
    # JSON allows a lone surrogate (\ud800), which has no UTF-8 form: a clear 422, not a crash.
    body = '{"name": "Jane", "email": "jane@example.com", "password": "long enough \\ud800"}'
    response = client.post("/api/auth/signup", content=body, headers={"Content-Type": "application/json"})
    assert response.status_code == 422
    assert me(client) is None


def test_validation_errors_never_echo_the_password(client: TestClient) -> None:
    response = client.post("/api/auth/signup", json={"name": "Jane", "email": "jane@example.com", "password": "Zq9!xy"})
    assert response.status_code == 422
    assert "Zq9!xy" not in response.text
    [error] = response.json()["detail"]
    assert set(error) == {"type", "loc", "msg"} and error["loc"] == ["body", "password"]


def test_the_secure_flag_is_set_when_configured(tmp_path: Path) -> None:
    settings = Settings(db_path=tmp_path / "prelegal.db", static_dir=tmp_path / "missing", cookie_secure=True)
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/auth/signup", json={"name": "Jane", "email": "jane@example.com", "password": PASSWORD})
    assert "; secure" in response.headers["set-cookie"].lower()


# --- Sign in and out ---


def test_sign_in_with_the_right_password(client: TestClient) -> None:
    sign_up(client)
    client.post("/api/auth/signout")
    assert me(client) is None

    response = sign_in(client, "Jane@Example.com")
    assert response.status_code == 200
    assert response.json() == {"user": {"name": "Jane Doe", "email": "jane@example.com"}}
    assert me(client) == {"name": "Jane Doe", "email": "jane@example.com"}


def test_a_wrong_password_and_an_unknown_email_get_the_same_answer(client: TestClient) -> None:
    sign_up(client)
    client.post("/api/auth/signout")
    wrong_password = sign_in(client, password="not-the-password")
    unknown_email = sign_in(client, email="nobody@example.com")
    for response in (wrong_password, unknown_email):
        assert response.status_code == 401
        assert response.json() == {"detail": "Incorrect email or password."}
    assert me(client) is None


def test_signing_out_ends_the_session_on_the_server(client: TestClient, settings: Settings) -> None:
    sign_up(client)
    token = client.cookies[SESSION_COOKIE]
    response = client.post("/api/auth/signout")
    assert response.status_code == 204
    assert me(client) is None
    # The old cookie no longer works even if the browser kept it.
    client.cookies.set(SESSION_COOKIE, token)
    assert me(client) is None
    with connect(settings.db_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0


def test_signing_out_when_signed_out_is_fine(client: TestClient) -> None:
    assert client.post("/api/auth/signout").status_code == 204


def test_signing_in_again_replaces_the_browser_session(client: TestClient, settings: Settings) -> None:
    sign_up(client)
    assert sign_in(client).status_code == 200
    with connect(settings.db_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 1


def test_an_expired_or_unknown_session_is_signed_out(client: TestClient, settings: Settings) -> None:
    sign_up(client)
    with connect(settings.db_path) as connection:
        connection.execute("UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z'")
    assert me(client) is None
    client.cookies.set(SESSION_COOKIE, "made-up-token")
    assert me(client) is None


def test_a_restart_signs_everyone_out(settings: Settings) -> None:
    with TestClient(create_app(settings)) as client:
        sign_up(client)
        token = client.cookies[SESSION_COOKIE]
    with TestClient(create_app(settings)) as client:
        client.cookies.set(SESSION_COOKIE, token)
        assert me(client) is None
