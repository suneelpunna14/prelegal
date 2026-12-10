# Prelegal backend

FastAPI app that serves the JSON API under `/api` and the frontend's static export for every other path.

- `app/main.py`: `create_app()`, the API routes (`GET /api/health`, plus the routers below) and the static file mount.
- `app/chat.py`: `POST /api/chat`, the drafting assistant. Stateless: the browser sends the conversation, the document chosen so far (`null` at first), its current values and its local date; the response is the assistant's reply, the document and the fields to change. While no document is chosen, the model works out which one the user needs (or explains that a request is unsupported and offers the closest document); once it picks one, the same request goes on to draft it. If the user asks for another supported document, the request is drafted again as that one, from fresh values. A reply that leaves required fields missing always ends with a question: the server adds one if the model didn't.
- `app/documents.py`: the document types, read from [`../documents.json`](../documents.json) (shared with the frontend): each one's id, name, template, two parties and fields.
- `app/nda_chat.py`: drafting the Mutual NDA, which keeps its own fields (`null` = unchanged, `""` = clear), prompt and clean-up (1–10 year terms).
- `app/document_chat.py`: drafting every other document from its field list; the model returns a list of `{field, value}` changes, and unknown fields, bad dates and over-long text are dropped.
- `app/drafting.py`: what they share: limits, date checks, the common prompt rules (including always ending with a question while required fields are missing).
- `app/llm.py`: structured-output calls through [LiteLLM](https://docs.litellm.ai). `choose_provider` picks OpenRouter's `openai/gpt-oss-120b` on Cerebras when `OPENROUTER_API_KEY` is set, otherwise OpenAI (`OPENAI_MODEL`, default `gpt-5.4-mini`) when `OPENAI_API_KEY` is set. Knows nothing about documents. `get_llm` is a FastAPI dependency, so tests swap in a fake.
- `app/db.py`: the SQLite database. It is deleted and recreated, with an empty `users` table, every time the app starts.
- `app/config.py`: settings from the environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PRELEGAL_DB_PATH` | `backend/data/prelegal.db` | SQLite database file |
| `PRELEGAL_STATIC_DIR` | `frontend/out` | Frontend static export to serve. If it does not exist, only the API is served |
| `OPENROUTER_API_KEY` | none | OpenRouter key for the AI assistant (used first if set) |
| `OPENAI_API_KEY` | none | OpenAI key, used when there is no OpenRouter key. With neither (or blank), `POST /api/chat` answers 503 |
| `OPENAI_MODEL` | `gpt-5.4-mini` | OpenAI model, when the OpenAI key is used |
| `PRELEGAL_DOCUMENTS_PATH` | `documents.json` at the repository root | The document types the assistant can draft |

Errors keep FastAPI's `{"detail": "..."}` shape: 503 when the key is missing, 502 when the model call fails or its reply is unusable, 422 for invalid requests.

```bash
uv run pytest                                                         # tests (the LLM is always faked)
uv run --env-file ../.env uvicorn app.main:app --reload --port 8000   # local server
```
