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

Updated 2026-12-10 after PL-6.

**Done**
- PL-2: Common Paper templates in `templates/` and `catalog.json`.
- PL-4: Mutual NDA creator: form, live preview, client-side PDF download (`frontend/components/Nda*`, `frontend/lib/nda.ts`).
- PL-5: V1 foundation:
  - `backend/`: FastAPI app (`app/main.py`) with `GET /api/health`, JSON 404s under `/api`, and the static frontend for all other paths. Settings via `PRELEGAL_DB_PATH` and `PRELEGAL_STATIC_DIR` (`app/config.py`).
  - SQLite (`app/db.py`, stdlib `sqlite3`): recreated on every start; `users` table with `id`, `email` (unique, case-insensitive), `name`, nullable `password_hash`, `created_at`. Nothing writes to it yet.
  - Frontend routes: `/` redirects; `/login/` is a temporary sign-in (name and email, no password, stored in localStorage by `frontend/lib/session.ts`; not a security boundary); `/nda/` is inside `AppShell` (`frontend/app/(app)/`), which sends signed-out users to `/login/`.
  - Multi-stage `Dockerfile` (Node build, Python 3.12 runtime, port 8000) and the start/stop scripts.
- PL-6: AI chat for the Mutual NDA (replaced the form):
  - `backend/app/llm.py`: generic structured-output client (LiteLLM; OpenRouter/Cerebras, or OpenAI as the fallback provider); `get_llm` dependency, faked in tests. Keys in `app/config.py`; with neither key the chat answers 503.
  - `backend/app/nda_chat.py`: stateless `POST /api/nda/chat` (conversation + current values + browser's date in; reply + field updates out, `null` = unchanged), system prompt, and clean-up of the model's output.
  - `frontend/components/ChatPanel.tsx` (generic chat UI) and `frontend/lib/ndaChat.ts` (request, greeting, `applyNdaUpdates`). Another document type needs its own schema/prompt module and glue like these.

**Not built yet**
- The other document types in `catalog.json`.
- Real sign up and sign in against the `users` table, and saving documents.

**Testing**
- Frontend: `npm test` (Vitest); `npm run test:e2e` builds and runs Playwright against the FastAPI-served build on port 8000 (`E2E_DEV=1` for the dev server).
- Backend: `cd backend && uv run pytest`.
