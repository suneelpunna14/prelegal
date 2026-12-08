# Prelegal frontend

A Next.js app for drafting legal documents. It currently has one tool: the **Mutual NDA Creator**. You fill in the key terms of a [Common Paper Mutual NDA](https://commonpaper.com/standards/mutual-nda/1.0), check the agreement in a live preview, and download it as a PDF.

## Getting started

Requires Node.js 20 or later.

```bash
cd frontend
npm install
npm run dev     # http://localhost:3000
```

| Script          | Purpose                          |
| --------------- | -------------------------------- |
| `npm run dev`   | Start the dev server             |
| `npm run build` | Production build (prerenders `/`) |
| `npm start`     | Serve the production build       |
| `npm test`      | Run the Vitest unit tests        |
| `npm run lint`  | Run ESLint                       |

## How it works

- **Templates.** The NDA text is read at build time from the repository's shared [`../templates`](../templates) directory (`Mutual-NDA-coverpage.md` and `Mutual-NDA.md`). Run every script from `frontend/`, with `../templates` present.
- **Filling** (`lib/nda.ts`). `fillCoverPage` replaces the cover page's bracketed placeholders and term checkboxes with the form values. User input is escaped. If the template no longer contains an expected placeholder, the function throws, and the tests catch it.
- **Preview** (`components/NdaPreview.tsx`). The filled Markdown is rendered to HTML with [`marked`](https://marked.js.org).
- **PDF** (`components/NdaPdf.tsx`). The same Markdown tokens are rendered with [`@react-pdf/renderer`](https://react-pdf.org). The renderer is loaded only when the user clicks **Download PDF**.
