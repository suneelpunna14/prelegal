from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.db import connect

PASSWORD = "correct-horse-battery"


def insert_user(db_path: Path, email: str = "jane@example.com") -> None:
    with connect(db_path) as connection:
        connection.execute("INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)", (email, "Jane", "x"))


def count_users(db_path: Path) -> int:
    with connect(db_path) as connection:
        return connection.execute("SELECT COUNT(*) FROM users").fetchone()[0]


def sign_up(client: TestClient, email: str = "jane@example.com", name: str = "Jane Doe", password: str = PASSWORD) -> dict[str, Any]:
    """Creates an account through the API; the client keeps the session cookie."""
    response = client.post("/api/auth/signup", json={"name": name, "email": email, "password": password})
    assert response.status_code == 201, response.text
    return response.json()
