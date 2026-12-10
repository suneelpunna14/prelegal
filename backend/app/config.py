"""Settings read from the environment."""

import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent
DEFAULT_DOCUMENTS_PATH = REPO_DIR / "documents.json"


@dataclass(frozen=True)
class Settings:
    # SQLite database file. It is deleted and recreated every time the app starts.
    db_path: Path
    # The frontend's static export (next build output). Not served if it does not exist.
    static_dir: Path
    # Keys for the AI chat (see app/llm.py): OpenRouter is used if set, else OpenAI.
    # With neither, the chat endpoint answers 503.
    openrouter_api_key: str | None = field(default=None, repr=False)
    openai_api_key: str | None = field(default=None, repr=False)
    # OpenAI model name, e.g. "gpt-5.4-mini"; None means the default in app/llm.py.
    openai_model: str | None = None
    # The document types the assistant can draft (see app/documents.py).
    documents_path: Path = DEFAULT_DOCUMENTS_PATH
    # Mark the session cookie Secure (HTTPS only). Off by default: the app is served on http://localhost.
    cookie_secure: bool = False


def get_settings() -> Settings:
    return Settings(
        db_path=Path(os.environ.get("PRELEGAL_DB_PATH", BACKEND_DIR / "data" / "prelegal.db")),
        static_dir=Path(os.environ.get("PRELEGAL_STATIC_DIR", REPO_DIR / "frontend" / "out")),
        openrouter_api_key=_env("OPENROUTER_API_KEY"),
        openai_api_key=_env("OPENAI_API_KEY"),
        openai_model=_env("OPENAI_MODEL"),
        documents_path=Path(os.environ.get("PRELEGAL_DOCUMENTS_PATH", DEFAULT_DOCUMENTS_PATH)),
        cookie_secure=(_env("PRELEGAL_COOKIE_SECURE") or "").lower() in {"1", "true", "yes"},
    )


def _env(name: str) -> str | None:
    """The variable's value, or None when it is missing or blank."""
    return os.environ.get(name, "").strip() or None
