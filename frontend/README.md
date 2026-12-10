# Prelegal frontend

A Next.js app for drafting legal documents, built as static files that the FastAPI backend in [`../backend`](../backend) serves. It currently has one tool: the **Mutual NDA Creator**. You chat with an AI assistant, which asks about the deal and fills in the key terms of a [Common Paper Mutual NDA](https://commonpaper.com/standards/mutual-nda/1.0); you check the agreement in a live preview and download it as a PDF.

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

- **Routes.** `/` redirects to `/login/` or `/nda/`. `/login/` is a temporary sign-in (name and email, no password) kept in this browser's localStorage by `lib/session.ts`; it is not a security boundary and will be replaced by real authentication. Pages under `app/(app)/` are wrapped in `AppShell`, which sends signed-out visitors to `/login/`.
- **Static export.** `next.config.ts` sets `output: "export"` and `trailingSlash: true`, so each route is written to `out/<route>/index.html`. Nothing runs on a Node server at runtime.

- **Templates.** The NDA text is read at build time from the repository's shared [`../templates`](../templates) directory (`Mutual-NDA-coverpage.md` and `Mutual-NDA.md`). Run every script from `frontend/`, with `../templates` present.
- **Chat** (`components/ChatPanel.tsx`, `lib/ndaChat.ts`). `ChatPanel` is a generic chat (conversation, "thinking" state, errors, Enter to send) that calls a `respond(history)` function. For the NDA, `requestNdaTurn` posts the latest messages, the current values and today's date to `POST /api/nda/chat`, and `applyNdaUpdates` merges the fields the assistant returns, ignoring anything malformed. The effective date follows today until the assistant sets one.
- **Filling** (`lib/nda.ts`). `fillCoverPage` replaces the cover page's bracketed placeholders and term checkboxes with the agreement's values. User input is escaped. If the template no longer contains an expected placeholder, the function throws, and the tests catch it.
- **Preview** (`components/NdaPreview.tsx`). The filled Markdown is rendered to HTML with [`marked`](https://marked.js.org).
- **PDF** (`components/NdaPdf.tsx`). The same Markdown tokens are rendered with [`@react-pdf/renderer`](https://react-pdf.org). The renderer is loaded only when the user clicks **Download PDF**.
