# Prelegal backend

FastAPI app that serves the JSON API under `/api` and the frontend's static export for every other path.

- `app/main.py`: `create_app()`, the API routes (`GET /api/health`, plus the routers below) and the static file mount. Validation errors (422) list each error's type, location and message, but never echo the input, which may hold a password.
- `app/auth.py`: accounts and sessions. `POST /api/auth/signup` (name, email, password of 8–128 characters; 409 if the email is taken, ignoring case), `POST /api/auth/signin` (401 "Incorrect email or password." for a wrong password or an unknown email, which take the same time), `POST /api/auth/signout`, and `GET /api/auth/me` (`{"user": {...}}`, or `{"user": null}` when signed out). Passwords are hashed with scrypt. Signing in stores a session (only the SHA-256 of its random token) and sets it in an HttpOnly, SameSite=Lax cookie lasting 14 days. `current_user` is the dependency that answers 401 for signed-out requests.
- `app/saved_documents.py`: `/api/documents`, each user's saved drafts: list (newest change first), create, get, replace (`PUT`, which may change the document type) and delete. A draft is its type, a title, its values (checked as the chat checks them), the conversation (up to 200 messages) and whether it is complete. Every query is scoped to the signed-in user, so another user's document is a 404.
- `app/chat.py`: `POST /api/chat`, the drafting assistant (signed-in users only). Stateless: the browser sends the conversation, the document chosen so far (`null` at first), its current values and its local date; the response is the assistant's reply, the document and the fields to change. While no document is chosen, the model works out which one the user needs (or explains that a request is unsupported and offers the closest document); once it picks one, the same request goes on to draft it. If the user asks for another supported document, the request is drafted again as that one, from fresh values. A reply that leaves required fields missing always ends with a question: the server adds one if the model didn't.
- `app/documents.py`: the document types, read from [`../documents.json`](../documents.json) (shared with the frontend): each one's id, name, template, two parties and fields.
- `app/nda_chat.py`: drafting the Mutual NDA, which keeps its own fields (`null` = unchanged, `""` = clear), prompt and clean-up (1–10 year terms).
- `app/document_chat.py`: drafting every other document from its field list; the model returns a list of `{field, value}` changes, and unknown fields, bad dates and over-long text are dropped.
- `app/drafting.py`: what they share: limits, date checks, the common prompt rules (including always ending with a question while required fields are missing).
- `app/llm.py`: structured-output calls through [LiteLLM](https://docs.litellm.ai). `choose_provider` picks OpenRouter's `openai/gpt-oss-120b` on Cerebras when `OPENROUTER_API_KEY` is set, otherwise OpenAI (`OPENAI_MODEL`, default `gpt-5.4-mini`) when `OPENAI_API_KEY` is set. Knows nothing about documents. `get_llm` is a FastAPI dependency, so tests swap in a fake.
- `app/db.py`: the SQLite database: `users`, `sessions` and `saved_documents`. It is deleted and recreated empty every time the app starts, so accounts, sessions and documents last until a restart.
- `app/config.py`: settings from the environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PRELEGAL_DB_PATH` | `backend/data/prelegal.db` | SQLite database file |
| `PRELEGAL_STATIC_DIR` | `frontend/out` | Frontend static export to serve. If it does not exist, only the API is served |
| `OPENROUTER_API_KEY` | none | OpenRouter key for the AI assistant (used first if set) |
| `OPENAI_API_KEY` | none | OpenAI key, used when there is no OpenRouter key. With neither (or blank), `POST /api/chat` answers 503 |
| `OPENAI_MODEL` | `gpt-5.4-mini` | OpenAI model, when the OpenAI key is used |
| `PRELEGAL_DOCUMENTS_PATH` | `documents.json` at the repository root | The document types the assistant can draft |
| `PRELEGAL_COOKIE_SECURE` | off | `1`, `true` or `yes` marks the session cookie Secure (HTTPS only). Leave it off for http://localhost |

Errors keep FastAPI's `{"detail": "..."}` shape: 401 when signed out (or a wrong password), 404 for a document that is not the user's, 409 for an email already registered, 503 when the key is missing, 502 when the model call fails or its reply is unusable, 422 for invalid requests.

```bash
uv run pytest                                                         # tests (the LLM is always faked)
uv run --env-file ../.env uvicorn app.main:app --reload --port 8000   # local server
```
