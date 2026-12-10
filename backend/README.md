# Prelegal backend

FastAPI app that serves the JSON API under `/api` and the frontend's static export for every other path.

- `app/main.py`: `create_app()`, the API routes (`GET /api/health`, plus the routers below) and the static file mount.
- `app/nda_chat.py`: `POST /api/nda/chat`, the Mutual NDA assistant. Stateless: the browser sends the conversation, the current field values and its local date; the response is the assistant's reply and the fields to change (`null` = unchanged, `""` = clear). Holds the request and response models, the system prompt, and the clean-up of the model's output (text lengths, 1–10 year terms, real dates in 1900–2199).
- `app/llm.py`: structured-output calls through [LiteLLM](https://docs.litellm.ai). `choose_provider` picks OpenRouter's `openai/gpt-oss-120b` on Cerebras when `OPENROUTER_API_KEY` is set, otherwise OpenAI (`OPENAI_MODEL`, default `gpt-5.4-mini`) when `OPENAI_API_KEY` is set. Knows nothing about documents. `get_llm` is a FastAPI dependency, so tests swap in a fake.
- `app/db.py`: the SQLite database. It is deleted and recreated, with an empty `users` table, every time the app starts.
- `app/config.py`: settings from the environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PRELEGAL_DB_PATH` | `backend/data/prelegal.db` | SQLite database file |
| `PRELEGAL_STATIC_DIR` | `frontend/out` | Frontend static export to serve. If it does not exist, only the API is served |
| `OPENROUTER_API_KEY` | none | OpenRouter key for the AI assistant (used first if set) |
| `OPENAI_API_KEY` | none | OpenAI key, used when there is no OpenRouter key. With neither (or blank), `POST /api/nda/chat` answers 503 |
| `OPENAI_MODEL` | `gpt-5.4-mini` | OpenAI model, when the OpenAI key is used |

Errors keep FastAPI's `{"detail": "..."}` shape: 503 when the key is missing, 502 when the model call fails or its reply is unusable, 422 for invalid requests.

```bash
uv run pytest                                                         # tests (the LLM is always faked)
uv run --env-file ../.env uvicorn app.main:app --reload --port 8000   # local server
```
