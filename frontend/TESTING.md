# Testing the Mutual NDA Creator

## Automated tests

| Command | What it runs |
|---|---|
| `npm test` | Vitest: unit, component and PDF tests (~10 s) |
| `npm run test:e2e` | Playwright: end-to-end tests in Chromium, desktop and mobile viewports |
| `npm run test:all` | Both of the above |
| `npm run lint` / `npx tsc --noEmit` / `npm run build` | Static checks and production build |

First-time setup for end-to-end tests: `npx playwright install chromium`. Playwright reuses a dev
server already running on port 3000, or starts one.

### What is covered

| File | Scope |
|---|---|
| `lib/nda.test.ts` | Cover page filling: every placeholder, 1–10 year terms and pluralisation, exactly one option checked per term group, both parties and blank parties, signature/date rows left blank, whitespace-only and multi-line input, Windows line endings, non-ASCII text, Markdown/HTML injection (links, headings, lists, code, emphasis, images, raw HTML), template-drift detection, date formatting |
| `lib/templates.test.ts` | Templates load from `../templates`, line endings normalised, every placeholder the form fills still exists |
| `components/NdaPdf.test.tsx` | Generated PDF text, extracted with pdfjs: every entered value present, term checkboxes, HTML entities decoded, template tags and Markdown escapes removed, standard terms complete and on a later page, defaults-only PDF |
| `components/NdaForm.test.tsx` | Typing into every field, clearing, date change, radio switching and disabled year selects, 1–10 year options stored as numbers, party fields kept separate, submit never navigates, every input has an accessible name |
| `components/NdaPreview.test.tsx` | Cover page + standard terms rendered, checked state of term boxes, user input shown as text (no `img`/`script`/`b` elements), Common Paper link |
| `components/NdaCreator.test.tsx` | Effective date defaults to the *local* date (including late evening), live preview updates, download filename and contents, busy state, error message and retry |
| `e2e/nda-creator.spec.ts` | Real browser: loads with no console errors, every field reflected in the preview, downloaded PDF contains the entered terms, hostile input stays inert, keyboard-only use, no horizontal scrolling on desktop and mobile |

`test/pdfText.ts` is a shared helper that extracts text from a PDF for assertions.

## Manual test plan

Run against `npm run dev` in a clean browser profile (no extensions). Results below are from the
run on 2026-12-08 (Chromium via Playwright, desktop 1440×900, Pixel 7, iPad), with generated
PDFs rendered and inspected visually.

| # | Scenario | Steps | Expected | Result |
|---|---|---|---|---|
| M1 | Happy path | Fill every field, choose 2-year MNDA term and perpetual confidentiality, download | Preview and PDF match the form; standard terms follow the cover page; ~1 s to generate | ✅ Pass. 4-page PDF, 15 KB, 0.8 s. Signature table moves to page 2 on its own (kept unsplit by design) |
| M2 | Blank fields | Clear Purpose, leave governing law, jurisdiction and parties blank, download | Either blocked with a message, or clearly incomplete | ⚠️ Downloads with literal `[Fill in state]` etc. and empty signature cells; no warning (issue 1) |
| M3 | Invalid dates | Type a 5–6 digit year into the date picker | Rejected or ignored | ❌ Preview and PDF show **"Invalid Date"** (issue 2) |
| M4 | Clear the date | Clear the effective date field | Field stays empty or shows a placeholder | ⚠️ Immediately refills with today (issue 4) |
| M5 | Non-Latin text | Polish, Cyrillic and Japanese names/addresses; `Québec — “curly” € ✓` | Rendered correctly in the PDF | ❌ Polish, Cyrillic and Japanese text is **garbled** in the PDF; `✓` silently dropped. Accented Latin, curly quotes and € are fine. Preview is correct (issue 3) |
| M6 | Long input | 60-sentence purpose, 25 modifications, long name/title/address | Wraps cleanly, nothing lost | ✅ Mostly. 5-page PDF, all text present. An unbroken 80-character string overflows its table cell and the page edge (issue 8). react-pdf auto-hyphenates words ("Unit-ed States") |
| M7 | Repeated clicks | Click Download three times quickly | One download | ⚠️ Unconfirmed. The button disables while busy (automated test), but a scripted triple click (forced, so it skips Playwright's checks) gave three downloads. Recheck by hand; low impact |
| M8 | Responsive layout | Pixel 7 and iPad viewports | Form and preview stack, no horizontal scroll | ✅ Pass, 0 px overflow |
| M9 | Reload | Enter data, reload | (No persistence is expected in the prototype) | ℹ️ Data is lost on reload |
| M10 | JavaScript disabled | Load with JS off | Usable or explains JS is needed | ℹ️ Form renders, preview is empty, no message |
| M11 | Hostile input | `<img onerror>`, `<script>`, `[x](javascript:)`, table pipes | Shown as text, nothing executes | ✅ Pass (also automated) |
| M12 | Keyboard only | Tab/Shift+Tab/arrow keys through the form | All controls reachable and operable | ✅ Pass (also automated) |
| M13 | Browser extensions | Load with ColorZilla (adds `cz-shortcut-listen` to `<body>`) | No hydration error | ✅ Fixed in 5410386 |

## Open issues (code review + manual testing)

Ranked most severe first. "Verified" means reproduced in the running app.

1. **Incomplete agreements download without warning** (verified, M2). No required fields or
   validation; placeholders such as `[Fill in state]` end up in the PDF. `lib/nda.ts:129`,
   `components/NdaForm.tsx`, `components/NdaCreator.tsx:77`.
2. **"Invalid Date" in the agreement** (verified, M3). `formatDate` (`lib/nda.ts:101`) doesn't
   validate; Chrome's date input accepts 5–6 digit years.
3. **Non-Latin text garbled in the PDF** (verified, M5). The built-in Times fonts
   (`components/NdaPdf.tsx:146`) only cover Latin-1; names like "Łukasz Żółć" or "Иван Петров"
   print as gibberish in a document meant to be signed. Fix: embed a Unicode font with
   `Font.register`.
4. **Effective date can't be cleared and silently becomes today** (verified, M4). Also never
   rolls over if the tab stays open past midnight. `components/NdaCreator.tsx:35`.
5. **Radio group accessibility.** The first radio's label wraps the year `<select>`, so its
   accessible name includes every option; legends are plain `<span>`s; hints are part of input
   names rather than `aria-describedby`. `components/NdaForm.tsx:126`.
6. **PDF silently drops unsupported Markdown blocks** (`components/NdaPdf.tsx:40`). No effect on
   the current templates, but a future template edit could lose text from the PDF only.
7. **Templates are read from `process.cwd()/../templates`** (`lib/templates.ts:5`), which breaks
   if the app is deployed without the repository's `templates/` folder alongside it.
8. **Unbroken long strings overflow PDF table cells** (verified, M6). Low impact: real emails
   wrap at hyphens and dots.
