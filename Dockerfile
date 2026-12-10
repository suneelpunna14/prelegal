# syntax=docker/dockerfile:1

# --- Frontend: build the Next.js app as static files ---------------------------
FROM node:22-slim AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The build reads the legal templates from ../templates and the document types from ../documents.json.
COPY templates/ /build/templates/
COPY documents.json /build/documents.json
RUN npm run build

# --- Runtime: FastAPI serves the API and the static frontend -----------------
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1 \
    PATH="/app/backend/.venv/bin:$PATH" \
    PRELEGAL_DB_PATH=/app/data/prelegal.db \
    PRELEGAL_STATIC_DIR=/app/static
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev
COPY backend/app ./app
# The document types the assistant can draft (PRELEGAL_DOCUMENTS_PATH defaults to the repository root).
COPY documents.json /app/documents.json
COPY --from=frontend /build/frontend/out /app/static
EXPOSE 8000
# The SQLite database is created from scratch every time the container starts.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
