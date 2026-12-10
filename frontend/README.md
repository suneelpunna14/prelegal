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
| `npm run build` | Static export into `out/`        |
| `npm test`      | Run the Vitest unit tests        |
| `npm run test:e2e` | Build, then run the Playwright tests against the backend |
| `npm run lint`  | Run ESLint                       |

## How it works

- **Routes.** `/` redirects to `/login/` or `/draft/` (the drafting page; the old `/nda/` address redirects there too). `/login/` is a temporary sign-in (name and email, no password) kept in this browser's localStorage by `lib/session.ts`; it is not a security boundary and will be replaced by real authentication. Pages under `app/(app)/` are wrapped in `AppShell`, which sends signed-out visitors to `/login/`.
- **Static export.** `next.config.ts` sets `output: "export"` and `trailingSlash: true`, so each route is written to `out/<route>/index.html`. Nothing runs on a Node server at runtime.

- **Documents** (`lib/templates.ts`, `lib/documents.ts`). At build time `loadDocumentTemplates` reads the document types from [`../documents.json`](../documents.json) (shared with the backend) and their text from [`../templates`](../templates). Run every script from `frontend/`, with both present. The Mutual NDA has its own cover page template; every other document has two parties and a list of fields, and `generateCoverPage` builds its cover page (key terms and a signature table) in front of the unchanged standard terms.
- **Chat** (`components/ChatPanel.tsx`, `lib/documentChat.ts`). `ChatPanel` is a generic chat (conversation, "thinking" state, errors, Enter to send, focus back in the message box after each answer) that calls a `respond(history)` function. `requestTurn` posts the latest messages, the document chosen so far (null at first), its values and today's date to `POST /api/chat`; the answer names the document and the fields to change.
- **Drafts** (`lib/drafts.ts`, `components/DocumentCreator.tsx`). A draft is the chosen document plus its values: the NDA's (`lib/nda.ts`, merged by `applyNdaUpdates` in `lib/ndaChat.ts`) or a field map (`applyFieldUpdates` in `lib/documents.ts`). Updates are type-checked and anything malformed is ignored. When the assistant chooses or switches documents, a fresh draft starts. Effective dates follow today until the assistant sets one.
- **Filling** (`lib/nda.ts`). `fillCoverPage` replaces the cover page's bracketed placeholders and term checkboxes with the agreement's values. User input is escaped. If the template no longer contains an expected placeholder, the function throws, and the tests catch it.
- **Preview** (`components/DocumentPreview.tsx`). The filled Markdown is rendered to HTML with [`marked`](https://marked.js.org), with indented code blocks turned off (`lib/markdown.ts`): some templates indent sub-clauses deeply.
- **PDF** (`components/DocumentPdf.tsx`). The same Markdown tokens are rendered with [`@react-pdf/renderer`](https://react-pdf.org). The renderer is loaded only when the user clicks **Download PDF**.
