"""Settings read from the environment."""

import os
from dataclasses import dataclass
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent


@dataclass(frozen=True)
class Settings:
    # SQLite database file. It is deleted and recreated every time the app starts.
    db_path: Path
    # The frontend's static export (next build output). Not served if it does not exist.
    static_dir: Path


def get_settings() -> Settings:
    return Settings(
        db_path=Path(os.environ.get("PRELEGAL_DB_PATH", BACKEND_DIR / "data" / "prelegal.db")),
        static_dir=Path(os.environ.get("PRELEGAL_STATIC_DIR", REPO_DIR / "frontend" / "out")),
    )
