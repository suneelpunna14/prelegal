# Testing the Prelegal frontend

## Automated tests

| Command | What it runs |
|---|---|
| `npm test` | Vitest: unit, component and PDF tests (~15–20 s) |
| `npm run test:e2e` | Builds the static export, then runs Playwright end-to-end tests in Chromium (desktop and mobile viewports) against it, served by the FastAPI backend |
| `npm run test:all` | Both of the above |
| `cd ../backend && uv run pytest` | Backend unit and integration tests: accounts and sessions (`tests/test_auth.py`), saved documents (`tests/test_saved_documents.py`), the schema (`tests/test_db.py`), settings, and the chat endpoint with the LLM faked (`tests/test_chat.py`, `tests/test_nda_chat.py`, `tests/test_document_chat.py`, `tests/test_documents.py`, `tests/test_llm.py`) |
| `npm run lint` / `npx tsc --noEmit` / `npm run build` | Static checks and production build |

First-time setup for end-to-end tests: `npx playwright install chromium`, and [uv](https://docs.astral.sh/uv/) for the backend.
Playwright reuses a server already answering on port 8000 (for example the Docker container from
`scripts/start-*`), or starts the backend with `uv run uvicorn` serving `out/`. To test the Next dev
server on port 3000 instead, run `E2E_DEV=1 npx playwright test`: there is no backend there, so the account and saved-document specs skip themselves and `signInAs` answers the session check in the browser.

No automated test calls the real LLM. Vitest stubs `fetch`, and the end-to-end tests answer
`POST /api/chat` with `page.route`; the backend they start runs with `OPENROUTER_API_KEY=""`,
so one test checks the real "not configured" answer (it skips itself if a reused server has a key).

Node v23.4.0 has a bug where `TextDecoder("ascii").decode()` returns a Buffer, which stops
fontkit recognising the embedded PDF font in Node. `test/setup.ts` works around it only when the
bug is detected; browsers are unaffected. Prefer a current LTS release of Node.

### What is covered

| File | Scope |
|---|---|
| `lib/nda.test.ts` | Cover page filling: every placeholder, 1–10 year terms and pluralisation, exactly one option checked per term group, both parties and blank parties, signature/date rows left blank, whitespace-only and multi-line input, Windows line endings, non-ASCII text, Markdown/HTML injection (links, headings, lists, code, emphasis, images, raw HTML), template-drift detection. Required-field validation |
| `lib/dates.test.ts` | Date validation (malformed, impossible, out-of-range years), formatting without "Invalid Date", today in local time |
| `lib/documents.test.ts` | Field-list documents: party details become fields, dates follow today until set, missing required fields named by label, the assistant's updates merged with unknown keys, wrong types, over-long text and invalid dates ignored. Generated cover page: key terms, signature table, placeholders for blank required fields and "None." for optional ones, user input escaped |
| `lib/drafts.test.ts` | A draft of the NDA or of a field-list document: starting values, updates, today's date, cover page, missing fields, PDF file name |
| `lib/markdown.test.ts` | Indented text never becomes a code block; escaping user input |
| `lib/pdfFont.test.ts` | Detection of characters the PDF font can't draw |
| `lib/session.test.ts` | Sign-in and sign-up validation; `useSession` is loading until `/api/auth/me` answers, then signed in or out (also when the server is unreachable), asks once for any number of components, checks again when the tab becomes visible, ignores a check that started before a sign-in, prerenders as loading; sign in/up (trimmed details, server errors passed on), sign out (even offline), a 401 from `authedRequest` signs the user out |
| `components/AuthForm.test.tsx` | Sign in: email and password only, errors and focus on submit, success goes to `/documents/`, the server's error shown with the details kept, signed-in users sent on. Sign up: name and an 8+ character password, success goes to `/draft/`, "already exists" and unreachable-server messages |
| `components/AppShell.test.tsx` | Signed-out visitors are redirected without seeing the page; header with navigation (`aria-current` on the current page), the user's menu (email, Escape and outside click close it, Sign out), the footer; leaves when the session ends; prerendered HTML holds no page content |
| `lib/http.test.ts` | JSON requests: body and credentials, empty replies, the server's `detail` as the error, generic text for validation errors and non-JSON replies, unreachable server |
| `lib/savedDocuments.test.ts` | The documents API calls; `DocumentSaver` creates once then updates, updates a given record, sends one request at a time with only the newest waiting save, recovers after a failure, keeps the latest 200 messages |
| `components/MyDocuments.test.tsx` | Saved documents listed with type, last change, Complete / In progress and links to `/draft/?id=N`; empty state; delete after confirming (and an error if it fails); a failed load retried |
| `components/DraftWorkspace.test.tsx` | New draft at `/draft/`; after the first save the address becomes `?id=N` without restarting the draft, and New document starts afresh; a saved document opened by id; not found (another user's or malformed id); retry after a failed load; switching to another saved document |
| `components/RedirectTo.test.tsx` | The old `/nda/` page's redirect |
| `components/FormField.test.tsx` | Shared labelled field: hint, required mark, error with its id |
| `lib/templates.test.ts` | All 11 document types load from `../documents.json` with their templates from `../templates`, only the NDA has a cover page template, the others have two parties and required fields, line endings normalised, every placeholder the NDA cover page fills still exists |
| `components/DocumentPdf.test.tsx` | Generated PDF text, extracted with pdfjs: every entered value present, term checkboxes, HTML entities decoded, template tags and Markdown escapes removed, standard terms complete and on a later page, defaults-only PDF. Embedded font draws Polish, Cyrillic, Greek, Vietnamese text and common symbols (and not CJK, which the form warns about). A generated cover page with the standard terms on a later page and no template markup |
| `lib/ndaChat.test.ts` | Merging the assistant's updates: null leaves a field alone, "" clears it, party fields merge one by one, wrong types, unknown options, years outside 1–10 and invalid dates are ignored, inputs never mutated |
| `lib/documentChat.test.ts` | The request: body (messages, document type, values, today), turns with and without a document, only the latest 40 messages sent, server error text shown, generic text for list-shaped errors, network failure, malformed or empty replies rejected |
| `components/ChatPanel.test.tsx` | Greeting shown, sends the whole conversation and shows the reply, Enter sends and Shift+Enter adds a line, empty messages not sent, "thinking" state and one message at a time, on failure the error is shown and the message is given back to retry, waits until ready, messages shown as text (no HTML), focus back in the message box after a reply or an error (also through the caller's ref) |
| `components/DocumentPreview.test.tsx` | Cover page + standard terms rendered, checked state of term boxes, user input shown as text (no `img`/`script`/`b` elements), Common Paper link, a generated cover page with the template's sections and no code blocks |
| `components/DocumentCreator.test.tsx` | Chat (fetch stubbed): greeting and the list of documents without a request; requests carry no document until the assistant chooses one, then its type and values; the NDA and a generated document fill the preview; switching documents starts afresh and keeps the conversation; unknown types ignored; a failed answer leaves the agreement unchanged; focus returns to the chat. Effective date defaults to the *local* date (including late evening), rolls over at midnight, keeps a date the assistant set, ignores an invalid one. Download blocked until required fields are complete, naming the missing fields (NDA labels and field labels) and returning focus to the chat; the warning updates as the assistant fills fields. Unsupported-character warning. Download file name, title, contents and font registration (NDA and a generated document), busy state, error message and retry. Saving: the disclaimer, nothing saved before a document is chosen, created after the first reply that chooses one (title with the companies, today's date filled in, the conversation) then updated in place, a late first save after leaving is not reported, a failed save does not stop the chat, a saved draft continues with its conversation and agreement |
| `e2e/auth.spec.ts` | Real browser and backend: landing page and its links to sign up and sign in, signed-in users sent from `/` to My documents, signed-out visitors kept out of `/draft/`, `/documents/` and `/draft/?id=N`, sign up, stay signed in across reloads, sign out from the user menu, sign back in (email in any case), validation, wrong password and an email already registered, keyboard-only sign-up, no horizontal scrolling on the public pages, `/api/health`, 404 page, pages without a trailing slash redirect |
| `e2e/document-creator.spec.ts` | Real browser (signed up through the API), with the assistant's answers mocked: greeting, the documents it can draft and user in the header with no console errors, `/nda/` redirects to `/draft/`, an unsupported request answered with the closest document, a conversation fills every NDA field in the preview (and each request carries the growing history and the chosen document), downloaded NDA PDF contains the agreed terms, a Cloud Service Agreement drafted and downloaded with its generated cover page, incomplete agreement blocked with the missing fields named, "not configured" message from the real backend with the message kept, Polish/Cyrillic/Greek names in the downloaded PDF (font served from `/fonts`), CJK warning, hostile input in messages and fields stays inert (NDA and generated cover page), focus back in the message box after clicking Send, keyboard-only chat, no horizontal scrolling on desktop and mobile |
| `e2e/documents.spec.ts` | Real browser and backend, the assistant mocked: disclaimer and empty My documents for a new account, a draft saved as the user chats (the address becomes `?id=N`), listed once however many replies, reopened from the list with its conversation and preview, continued and reloaded; marked Complete once filled; New document starts afresh; delete; another user cannot see or open it; no horizontal scrolling |

Shared helpers: `test/pdfText.ts` extracts text from a PDF for assertions; `test/turns.ts`
builds assistant turns (`ndaTurn`, `fieldsTurn`, `selectionTurn`, `NO_UPDATES`) for the unit and
end-to-end tests; `test/templates.ts` loads one document type's templates; `test/api.ts` stubs `fetch` by method and path. In `e2e/helpers.ts`, `signInAs` signs a fresh user up through the API (emails are unique, since the e2e database lasts as long as the server), and `mockAssistant` / `say` drive the chat.

## Manual test plan

Run against `npm run dev` in a clean browser profile (no extensions). Results below are from the
run on 2026-12-08 (Chromium via Playwright, desktop 1440×900, Pixel 7, iPad), with generated
PDFs rendered and inspected visually.

> **This run predates PL-6**, which replaced the form with the AI chat. Steps that type into
> form fields (M1–M4, M12) now go through the assistant, and the date can no longer be cleared;
> rerun them by chatting, with `OPENROUTER_API_KEY` set. The preview, PDF and font results
> (M5, M6, M11) are unaffected.

| # | Scenario | Steps | Expected | Result |
|---|---|---|---|---|
| M1 | Happy path | Fill every field, choose 2-year MNDA term and perpetual confidentiality, download | Preview and PDF match the form; standard terms follow the cover page; ~1 s to generate | ✅ Pass. 4-page PDF, 15 KB, 0.8 s. Signature table moves to page 2 on its own (kept unsplit by design) |
| M2 | Blank fields | Clear Purpose, leave governing law, jurisdiction and parties blank, download | Blocked with a message | ✅ Fixed. Download is blocked; a summary ("Complete 8 required fields…"), red per-field messages, and focus on the first missing field. Errors clear live as fields are filled |
| M3 | Invalid dates | Type a 5–6 digit year into the date picker | Rejected or ignored | ✅ Fixed. The preview keeps the placeholder; download is blocked with "Enter a valid date between 1900 and 2199." |
| M4 | Clear the date | Clear the effective date field | Field stays empty or shows a placeholder | ✅ Fixed. Stays empty, preview shows `[Today’s date]`, download asks for a date. The default also rolls over at midnight |
| M5 | Non-Latin text | Polish, Cyrillic, Greek and Japanese names/addresses; `Québec — “curly” € ✓` | Rendered correctly in the PDF | ✅ Fixed for Latin, Polish, Cyrillic, Greek and Vietnamese (embedded Noto Serif, checked visually). Chinese, Japanese, Korean, Hebrew, emoji and `✓` aren't covered: the app shows a warning listing those characters (issue 9) |
| M6 | Long input | 60-sentence purpose, 25 modifications, long name/title/address | Wraps cleanly, nothing lost | ✅ Mostly. 5-page PDF, all text present. An unbroken 80-character string overflows its table cell and the page edge (issue 8). react-pdf auto-hyphenates words ("Unit-ed States") |
| M7 | Repeated clicks | Click Download three times quickly | One download | ⚠️ Unconfirmed. The button disables while busy (automated test), but a scripted triple click (forced, so it skips Playwright's checks) gave three downloads. Recheck by hand; low impact |
| M8 | Responsive layout | Pixel 7 and iPad viewports | Form and preview stack, no horizontal scroll | ✅ Pass, 0 px overflow |
| M9 | Reload | Enter data, reload | (No persistence is expected in the prototype) | ℹ️ Data is lost on reload |
| M10 | JavaScript disabled | Load with JS off | Usable or explains JS is needed | ℹ️ Form renders, preview is empty, no message |
| M11 | Hostile input | `<img onerror>`, `<script>`, `[x](javascript:)`, table pipes | Shown as text, nothing executes | ✅ Pass (also automated) |
| M12 | Keyboard only | Tab/Shift+Tab/arrow keys through the form | All controls reachable and operable | ✅ Pass (also automated) |
| M13 | Browser extensions | Load with ColorZilla (adds `cz-shortcut-listen` to `<body>`) | No hydration error | ✅ Fixed in 5410386 |

## Issues (code review + manual testing)

"Verified" means reproduced in the running app.

### Fixed

1. **Incomplete agreements downloaded without warning** (M2). `validateNda` in `lib/nda.ts`
   now requires purpose, effective date, governing law, jurisdiction, and each party's company,
   print name and notice address (Title and modifications stay optional).
2. **"Invalid Date" in the agreement** (M3). `isValidIsoDate` rejects malformed, impossible and
   out-of-range dates; `formatDate` returns "" for them so the placeholder shows instead.
3. **Non-Latin text garbled in the PDF** (M5). The PDF embeds Noto Serif
   (`public/fonts`, SIL Open Font License) instead of the built-in Times fonts.
4. **Effective date couldn't be cleared and never rolled over** (M4).
5. **Radio group accessibility.** No longer applies: the form (`components/NdaForm.tsx`) was
   replaced by the AI chat in PL-6.

### Open

6. **PDF silently drops unsupported Markdown blocks** (`components/DocumentPdf.tsx`, `Block`). No effect on
   the current templates, but a future template edit could lose text from the PDF only.
7. **Templates are read from `process.cwd()/..` at build time** (`lib/templates.ts`).
   The Dockerfile copies `templates/` and `documents.json` next to `frontend/` for the build;
   running `next build` anywhere else needs the same layout.
8. **Unbroken long strings overflow PDF table cells** (verified, M6). Low impact: real emails
   wrap at hyphens and dots.
9. **No PDF font for Chinese, Japanese, Korean, Hebrew, Arabic, Indic scripts or emoji.** These
   print as empty boxes; the app warns and lists the characters but still allows the download.
   Supporting CJK means embedding a font of roughly 15–20 MB, ideally loaded only when needed.
