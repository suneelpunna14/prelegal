# Prelegal Project

## Overview

This is a SaaS product to allow users to draft legal agreements based on templates in the templates directory.
The user can carry out AI chat in order to establish what document they want and how to fill in the fields.
The available documents are covered in the catalog.json file in the project root, included here:

@catalog.json

See "Implementation status" at the end of this file for what is built so far.

## Development process

When instructed to build a feature:
1. Use your Atlassian tools to read the feature instructions from Jira
2. Develop the feature - do not skip any step from the feature-dev 7 step process
3. Thoroughly test the feature with unit tests and integration tests and fix any issues
4. Submit a PR using your github tools

## AI design

When writing code to make calls to LLMs, use your Cerebras skill to use LiteLLM via OpenRouter to the `openrouter/openai/gpt-oss-120b` model with Cerebras as the inference provider. You should use Structured Outputs so that you can interpret the results and populate fields in the legal document.

The OPENROUTER_API_KEY goes in the .env file in the project root (gitignored, plain `KEY=value` lines). The start scripts pass it to the container with `--env-file`; it is never baked into the image.

The user also chose to support OpenAI directly: when there is no OPENROUTER_API_KEY, `OPENAI_API_KEY` (and optional `OPENAI_MODEL`, default `gpt-5.4-mini`) is used instead, still through LiteLLM with Structured Outputs (`choose_provider` in `backend/app/llm.py`). The user's local `.env` currently uses OpenAI.

## Technical design

The entire project should be packaged into a Docker container.  
The backend should be in backend/ and be a uv project, using FastAPI.  
The frontend should be in frontend/  
The database should use SQLite and be created from scratch each time the Docker container is brought up, allowing for a users table with sign up and sign in.  
The frontend is statically built (Next.js `output: "export"`, `trailingSlash: true`) and served by FastAPI.  
There should be scripts in scripts/ for:  
```bash
# Mac
scripts/start-mac.sh    # Start
scripts/stop-mac.sh     # Stop

# Linux
scripts/start-linux.sh
scripts/stop-linux.sh

# Windows
scripts/start-windows.ps1
scripts/stop-windows.ps1
```
(The mac and linux scripts are thin wrappers around shared `scripts/start-unix.sh` and `scripts/stop-unix.sh`.)  
Backend available at http://localhost:8000

## Color Scheme
- Accent Yellow: `#ecad0a`
- Blue Primary: `#209dd7`
- Purple Secondary: `#753991` (submit buttons)
- Dark Navy: `#032147` (headings)
- Gray Text: `#888888` (decorative lines only: too low-contrast for text on white; use the darker `muted` token for secondary text)

These are Tailwind theme tokens in `frontend/app/globals.css`: `accent`, `primary`, `secondary`, `navy`, `gray-text`, plus `primary-dark` (readable link blue) and `muted` (readable gray).

## Implementation status

Updated 2026-12-10 after PL-8.

**Done**
- PL-2: Common Paper templates in `templates/` and `catalog.json`.
- PL-4: Mutual NDA creator: live preview, client-side PDF download, cover page filling and validation (`frontend/lib/nda.ts`). Its form was replaced by the AI chat in PL-6; its page became the generic drafting page in PL-7.
- PL-5: V1 foundation:
  - `backend/`: FastAPI app (`app/main.py`) with `GET /api/health`, JSON 404s under `/api`, and the static frontend for all other paths. Settings via `PRELEGAL_DB_PATH` and `PRELEGAL_STATIC_DIR` (`app/config.py`).
  - SQLite (`app/db.py`, stdlib `sqlite3`): recreated on every start (tables: see PL-8).
  - App pages are inside `AppShell` (`frontend/app/(app)/`), which sends signed-out users to `/login/`. (The temporary localStorage sign-in was replaced in PL-8.)
  - Multi-stage `Dockerfile` (Node build, Python 3.12 runtime, port 8000) and the start/stop scripts.
- PL-6: AI chat for the Mutual NDA (replaced the form):
  - `backend/app/llm.py`: generic structured-output client (LiteLLM; OpenRouter/Cerebras, or OpenAI as the fallback provider); `get_llm` dependency, faked in tests. Keys in `app/config.py`; with neither key the chat answers 503.
  - `frontend/components/ChatPanel.tsx` (generic chat UI; focus returns to the message box after each answer) and `frontend/lib/chat.ts` (`ChatMessage` type, message length limit).
  - Keys go in `.env` (template: `.env.example`). The chat only works where FastAPI serves `/api` (port 8000: Docker or the built `out/`); the Next dev server on port 3000 has no `/api`.
- PL-7: every document type, in one chat at `/draft/` (`/nda/` redirects there):
  - `documents.json` (repo root, read by the backend and the frontend build): each type's id, name, summary, template files, two parties and fields (`text`/`longtext`/`date`, required or not, `"default": "today"`). The Mutual NDA entry has no fields: it keeps its own schema and cover page template. Adding a document type = a template plus an entry here.
  - `backend/app/chat.py`: stateless `POST /api/chat` (conversation + `documentType` (null at first) + its values + browser's date in; reply + `documentType` + updates out). With no type, a selection call picks one (or explains it is unsupported and offers the closest) and the same request then drafts it from fresh values; a drafting turn can `switchTo` another supported type (fresh values). While required fields are missing, a reply always ends with a question (prompt rule, plus a server-added "Next, could you tell me the …?").
  - `app/nda_chat.py` (NDA schema/prompt/clean-up), `app/document_chat.py` (any field-list document: the model returns `[{field, value}]`), `app/documents.py` (loads `documents.json`; party details become fields `<party>.company|name|title|noticeAddress`), `app/drafting.py` (shared limits, dates, prompt rules).
  - Frontend: `lib/documentChat.ts` (request, greeting), `lib/documents.ts` (field-list documents: merge updates, missing fields, `generateCoverPage`), `lib/drafts.ts` (NDA or field-list draft behind one API), `lib/markdown.ts` (shared `marked` with indented code off: the DPA indents sub-clauses), `lib/dates.ts`, `lib/pdfFont.ts`, `components/DocumentCreator.tsx` (chat + preview or the list of documents), `DocumentPreview.tsx`, `DocumentPdf.tsx`.

- PL-8: accounts, saved documents and polish:
  - `backend/app/auth.py`: `/api/auth/signup|signin|signout` and `GET /api/auth/me` (`{"user": null}` when signed out, never a 401). scrypt password hashes; server-side `sessions` (SHA-256 of a random token) in an HttpOnly SameSite=Lax cookie, 14 days; `PRELEGAL_COOKIE_SECURE` adds Secure. `current_user` dependency (401) protects `/api/chat` and the documents API.
  - `backend/app/saved_documents.py`: `/api/documents` list/create/get/replace/delete, scoped to the user (another user's id is a 404); values checked with the chat's `drafter_for`. Tables `users` (password required), `sessions`, `saved_documents`.
  - `app/main.py`: 422s never echo the input (it may hold a password).
  - Frontend routes: public `app/(public)/` (`/` landing page, `/login/`, `/signup/`; `AuthForm`, `AuthCard`, `PublicHeader`, `SiteFooter`) and signed-in `app/(app)/` (`/documents/` My documents, `/draft/`, `/draft/?id=N` via `DraftWorkspace` in `<Suspense>`). `AppShell` has New document / My documents navigation and `UserMenu`.
  - `lib/session.ts` (store over `/api/auth/me`, `authedRequest` signs out on 401), `lib/http.ts` (`requestJson`, `ApiError`, `errorMessage`), `lib/savedDocuments.ts` (API, `DocumentSaver`: one request at a time, newest snapshot wins), `lib/useLoad.ts`. `DocumentCreator` auto-saves after every reply once a document is chosen; after the first save the address becomes `/draft/?id=N` without remounting. Disclaimer on the drafting page: drafts are subject to legal review.
  - Shared UI classes in `components/FormField.tsx` (`submitButtonClass`, `accentButtonClass` for navy backgrounds, focus rings, `RetryError`).
  - `frontend/scripts/flatten-export-segments.mjs` runs after `next build`: Next.js 16.5 on Windows writes prefetch segment files into nested folders (404s); no-op on Linux/Docker.

**Not built yet**
- Nothing tracked here beyond the done items; accounts and documents still reset on every restart by design.

**Testing**
- Frontend: `npm test` (Vitest); `npm run test:e2e` builds and runs Playwright against the FastAPI-served build on port 8000 (`E2E_DEV=1` for the dev server).
- Backend: `cd backend && uv run pytest`.
- No test calls the real LLM: pytest overrides `get_llm` with a fake, Vitest stubs `fetch` (`frontend/test/api.ts` routes by method and path), and Playwright mocks `POST /api/chat` with `page.route` (its backend runs with both keys blank). Playwright signs up a fresh user per test through the real API (`signInAs` in `e2e/helpers.ts`); auth and saving run against the real backend. Shared assistant-turn fixtures are in `frontend/test/turns.ts` and `backend/tests/fakes.py`. Details: `frontend/TESTING.md`.
