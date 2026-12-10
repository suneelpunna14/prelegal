import sqlite3
from pathlib import Path

import pytest

from app.db import connect, reset_db
from tests.helpers import count_users, insert_user


def columns(db_path: Path) -> dict[str, sqlite3.Row]:
    with connect(db_path) as connection:
        return {row["name"]: row for row in connection.execute("PRAGMA table_info(users)")}


def test_creates_parent_folder_and_users_table(tmp_path: Path) -> None:
    db_path = tmp_path / "nested" / "prelegal.db"
    reset_db(db_path)
    cols = columns(db_path)
    assert set(cols) == {"id", "email", "name", "password_hash", "created_at"}
    assert cols["id"]["pk"] == 1
    assert cols["email"]["notnull"] == 1
    assert cols["name"]["notnull"] == 1
    assert cols["password_hash"]["notnull"] == 0


def test_new_user_gets_an_id_and_timestamp(tmp_path: Path) -> None:
    db_path = tmp_path / "prelegal.db"
    reset_db(db_path)
    insert_user(db_path)
    with connect(db_path) as connection:
        row = connection.execute("SELECT * FROM users").fetchone()
    assert row["id"] == 1
    assert row["password_hash"] is None
    assert row["created_at"].endswith("Z")


def test_email_is_unique_ignoring_case(tmp_path: Path) -> None:
    db_path = tmp_path / "prelegal.db"
    reset_db(db_path)
    insert_user(db_path, "jane@example.com")
    with pytest.raises(sqlite3.IntegrityError):
        insert_user(db_path, "Jane@Example.com")


def test_reset_starts_from_an_empty_database(tmp_path: Path) -> None:
    db_path = tmp_path / "prelegal.db"
    reset_db(db_path)
    insert_user(db_path)
    reset_db(db_path)
    assert count_users(db_path) == 0


def test_reset_replaces_a_corrupt_file_and_stale_journal(tmp_path: Path) -> None:
    db_path = tmp_path / "prelegal.db"
    db_path.write_text("not a database")
    journal = tmp_path / "prelegal.db-journal"
    journal.write_text("stale")
    reset_db(db_path)
    assert count_users(db_path) == 0
    assert not journal.exists()


def test_connect_rolls_back_on_error(tmp_path: Path) -> None:
    db_path = tmp_path / "prelegal.db"
    reset_db(db_path)
    with pytest.raises(RuntimeError):
        with connect(db_path) as connection:
            connection.execute("INSERT INTO users (email, name) VALUES ('a@b.co', 'A')")
            raise RuntimeError("boom")
    assert count_users(db_path) == 0
