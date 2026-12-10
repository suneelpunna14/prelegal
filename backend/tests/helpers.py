from pathlib import Path

from app.db import connect


def insert_user(db_path: Path, email: str = "jane@example.com") -> None:
    with connect(db_path) as connection:
        connection.execute("INSERT INTO users (email, name) VALUES (?, ?)", (email, "Jane"))


def count_users(db_path: Path) -> int:
    with connect(db_path) as connection:
        return connection.execute("SELECT COUNT(*) FROM users").fetchone()[0]
