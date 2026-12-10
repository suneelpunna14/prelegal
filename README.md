# prelegal
A platform for drafting common legal documents

> **Status: work in progress.** This project is under active development. The first version is expected to be finished within one week, by **December 15, 2026**. Until then, features and documentation may be incomplete or change without notice.

## Running Prelegal

Requires [Docker](https://docs.docker.com/get-docker/). The scripts build one image (the Next.js frontend as static files, served by the FastAPI backend) and run it at **http://localhost:8000**.

```bash
scripts/start-mac.sh      # or scripts/start-linux.sh
scripts/stop-mac.sh       # or scripts/stop-linux.sh
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-windows.ps1
powershell -ExecutionPolicy Bypass -File scripts\stop-windows.ps1
```

If a `.env` file exists in the project root it is passed to the container (use plain `KEY=value` lines). The SQLite database is created from scratch every time the container starts.

The AI assistant needs an API key. Copy `.env.example` to `.env` and set either `OPENROUTER_API_KEY` ([OpenRouter](https://openrouter.ai), the default) or `OPENAI_API_KEY` (OpenAI directly; optionally `OPENAI_MODEL`, default `gpt-5.4-mini`). Without a key the app still runs, but the assistant answers that it is not configured.

Create an account at **/signup/** (name, email and a password of at least 8 characters) and sign in at **/login/**. Every draft is saved to your account as you chat: **My documents** (/documents/) lists them, and opening one continues it at /draft/?id=N. Accounts and documents last until the container restarts, because the database is recreated each time. When serving over HTTPS, set `PRELEGAL_COOKIE_SECURE=1` in `.env` so the session cookie is only sent over HTTPS.

Prelegal produces drafts that need legal review: it is not a law firm and does not give legal advice.

## Project layout

| Folder | Contents |
| --- | --- |
| `frontend/` | Next.js app, exported as static files. See [frontend/README.md](frontend/README.md) |
| `backend/` | FastAPI app (a [uv](https://docs.astral.sh/uv/) project): the `/api` routes, the static frontend, and the SQLite database |
| `templates/` | Common Paper legal templates, listed in `catalog.json` |
| `documents.json` | The document types the assistant can draft (parties and fields of each), read by the frontend build and the backend |
| `scripts/` | Start and stop scripts for macOS, Linux and Windows |

## Development

```bash
# Backend: tests, and a local server for an existing frontend build
cd backend
uv run pytest
uv run --env-file ../.env uvicorn app.main:app --reload --port 8000   # serves ../frontend/out

# Frontend
cd frontend
npm install
npm run dev        # http://localhost:3000 (no /api here: the assistant needs the build served on port 8000)
npm test           # unit tests
npm run test:e2e   # build, then end-to-end tests against the backend
```
