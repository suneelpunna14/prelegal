# Prelegal backend

FastAPI app that serves the JSON API under `/api` and the frontend's static export for every other path.

- `app/main.py`: `create_app()`, the API routes (`GET /api/health`) and the static file mount.
- `app/db.py`: the SQLite database. It is deleted and recreated, with an empty `users` table, every time the app starts.
- `app/config.py`: settings from the environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PRELEGAL_DB_PATH` | `backend/data/prelegal.db` | SQLite database file |
| `PRELEGAL_STATIC_DIR` | `frontend/out` | Frontend static export to serve. If it does not exist, only the API is served |

```bash
uv run pytest                                      # tests
uv run uvicorn app.main:app --reload --port 8000   # local server
```
