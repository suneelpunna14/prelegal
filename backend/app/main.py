"""FastAPI app: JSON API under /api, and the static frontend for everything else."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.auth import create_auth_router
from app.chat import create_chat_router
from app.config import Settings, get_settings
from app.db import reset_db
from app.documents import load_catalog
from app.saved_documents import create_saved_documents_router

logger = logging.getLogger(__name__)


def create_api_router() -> APIRouter:
    router = APIRouter(prefix="/api")

    @router.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    router.include_router(create_auth_router())
    router.include_router(create_chat_router())
    router.include_router(create_saved_documents_router())

    # Registered last. Unknown API paths get a JSON 404 rather than the frontend's 404 page.
    @router.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
    def not_found(path: str) -> None:
        raise HTTPException(status_code=404, detail="Not found")

    return router


async def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    """422 like FastAPI's own, but without echoing the input: it may hold a password
    (and text JSON allows but UTF-8 cannot encode, such as a lone surrogate, would break the reply)."""
    errors = [{"type": e["type"], "loc": list(e["loc"]), "msg": e["msg"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        reset_db(settings.db_path)
        logger.info("Created a fresh database at %s", settings.db_path)
        yield

    app = FastAPI(title="Prelegal", lifespan=lifespan)
    app.add_exception_handler(RequestValidationError, validation_error)  # type: ignore[arg-type]
    app.state.settings = settings
    app.state.catalog = load_catalog(settings.documents_path)
    app.include_router(create_api_router())

    # Mounted last so /api routes take precedence. html=True serves index.html for
    # directories (/draft/ -> draft/index.html) and 404.html for unknown paths.
    if settings.static_dir.is_dir():
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="frontend")
    else:
        logger.warning("Frontend build not found at %s; serving the API only", settings.static_dir)

    return app


app = create_app()
