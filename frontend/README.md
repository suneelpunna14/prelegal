# Prelegal frontend

A Next.js app for drafting legal documents, built as static files that the FastAPI backend in [`../backend`](../backend) serves. You tell an AI assistant what you need; it picks the right [Common Paper](https://commonpaper.com) agreement (or explains that one isn't supported and offers the closest), asks about the deal and fills in the key terms. You check the agreement in a live preview and download it as a PDF. The 11 supported documents are listed in [`../documents.json`](../documents.json).

## Getting started

Requires Node.js 20 or later.

```bash
cd frontend
npm install
npm run dev     # http://localhost:3000
```

The dev server has no `/api`, so the assistant only answers in the build served by the backend on port 8000 (`npm run build`, then run the backend, or use Docker).

To run the whole product (backend, database and this frontend) in Docker, use the scripts in [`../scripts`](../scripts); see the [root README](../README.md).

| Script          | Purpose                          |
| --------------- | -------------------------------- |
| `npm run dev`   | Start the dev server             |
| `npm run build` | Static export into `out/` (then `scripts/flatten-export-segments.mjs`) |
| `npm test`      | Run the Vitest unit tests        |
| `npm run test:e2e` | Build, then run the Playwright tests against the backend |
| `npm run lint`  | Run ESLint                       |

## How it works

- **Routes.** Public pages (`app/(public)/`, with `PublicHeader` and `SiteFooter`): `/` is the landing page (signed-in users go on to `/documents/`), `/login/` and `/signup/` (`AuthForm` inside `AuthCard`). Signed-in pages (`app/(app)/`) are wrapped in `AppShell` (navigation, the user's menu with Sign out, the footer), which sends signed-out visitors to `/login/`: `/documents/` (My documents) and `/draft/` (the drafting page; `/draft/?id=N` continues a saved draft, and the old `/nda/` address redirects to `/draft/`).
- **Session** (`lib/session.ts`, `lib/http.ts`). The session is an HttpOnly cookie set by the backend, so `useSession` asks `GET /api/auth/me` and reports `loading`, `signedOut` or `signedIn` (pages only redirect once it is known; prerendered HTML is always `loading`). It checks again when the tab becomes visible. `signIn`, `signUp` and `signOut` update it; `authedRequest` signs the user out here when an API call answers 401 (e.g. after a server restart).
- **Saving** (`lib/savedDocuments.ts`, `components/DraftWorkspace.tsx`, `components/MyDocuments.tsx`). Once the assistant has chosen a document, `DocumentCreator` saves it after every reply: type, title (the document and the companies), values with today's date filled in, the conversation and whether it is complete. `DocumentSaver` sends one request at a time (the first creates the record, later ones replace it) and the page shows whether it saved. After the first save the address becomes `/draft/?id=N` without restarting the page. `DraftWorkspace` reads `?id=` (inside `<Suspense>`, as the static export requires) and reopens that draft with its conversation.
- **Static export.** `next.config.ts` sets `output: "export"` and `trailingSlash: true`, so each route is written to `out/<route>/index.html`. Nothing runs on a Node server at runtime. On Windows, Next.js 16.5 writes the routes' prefetch files into nested folders instead of the flat `__next.<segments>.txt` names the browser requests, so `npm run build` runs `scripts/flatten-export-segments.mjs` to move them (nothing to do on Linux, including Docker).

- **Documents** (`lib/templates.ts`, `lib/documents.ts`). At build time `loadDocumentTemplates` reads the document types from [`../documents.json`](../documents.json) (shared with the backend) and their text from [`../templates`](../templates). Run every script from `frontend/`, with both present. The Mutual NDA has its own cover page template; every other document has two parties and a list of fields, and `generateCoverPage` builds its cover page (key terms and a signature table) in front of the unchanged standard terms.
- **Chat** (`components/ChatPanel.tsx`, `lib/documentChat.ts`). `ChatPanel` is a generic chat (conversation, "thinking" state, errors, Enter to send, focus back in the message box after each answer) that calls a `respond(history)` function. `requestTurn` posts the latest messages, the document chosen so far (null at first), its values and today's date to `POST /api/chat`; the answer names the document and the fields to change.
- **Disclaimer.** The drafting page always shows that documents are drafts subject to legal review.
- **Drafts** (`lib/drafts.ts`, `components/DocumentCreator.tsx`). A draft is the chosen document plus its values: the NDA's (`lib/nda.ts`, merged by `applyNdaUpdates` in `lib/ndaChat.ts`) or a field map (`applyFieldUpdates` in `lib/documents.ts`). Updates are type-checked and anything malformed is ignored. When the assistant chooses or switches documents, a fresh draft starts. Effective dates follow today until the assistant sets one.
- **Filling** (`lib/nda.ts`). `fillCoverPage` replaces the cover page's bracketed placeholders and term checkboxes with the agreement's values. User input is escaped. If the template no longer contains an expected placeholder, the function throws, and the tests catch it.
- **Preview** (`components/DocumentPreview.tsx`). The filled Markdown is rendered to HTML with [`marked`](https://marked.js.org), with indented code blocks turned off (`lib/markdown.ts`): some templates indent sub-clauses deeply.
- **PDF** (`components/DocumentPdf.tsx`). The same Markdown tokens are rendered with [`@react-pdf/renderer`](https://react-pdf.org). The renderer is loaded only when the user clicks **Download PDF**.
