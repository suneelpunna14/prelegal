"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import type { ChatMessage } from "@/lib/chat";
import { todayIso } from "@/lib/dates";
import { GREETING, requestTurn } from "@/lib/documentChat";
import type { DocumentTemplate } from "@/lib/documents";
import {
  applyUpdates,
  coverPageOf,
  draftTitle,
  missingOf,
  pdfFileName,
  startDraft,
  textsOf,
  withTodaysDate,
  type Draft,
} from "@/lib/drafts";
import { unsupportedPdfCharacters } from "@/lib/pdfFont";
import { useDocumentSaver } from "@/lib/savedDocuments";
import { ChatPanel } from "./ChatPanel";
import { DocumentPreview } from "./DocumentPreview";
import { ErrorAlert, submitButtonClass } from "./FormField";

/** Re-checks the date every minute and when the tab becomes visible, so "today" rolls over at midnight. */
function subscribeToDayChange(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/**
 * Today's date in the browser's local time zone. It is read only on the client
 * (the server snapshot is empty), so prerendering never touches the current time.
 */
function useToday(): string {
  return useSyncExternalStore(subscribeToDayChange, todayIso, () => "");
}

/** The draft after the assistant's turn: a new draft when it chose or switched documents, else the updated one. */
function nextDraft(draft: Draft | null, documentType: string | null, updates: unknown, templates: DocumentTemplate[]): Draft | null {
  if (documentType === null || documentType === draft?.template.definition.id) {
    return draft && applyUpdates(draft, updates);
  }
  const template = templates.find((t) => t.definition.id === documentType);
  return template ? applyUpdates(startDraft(template), updates) : draft;
}

/** A saved draft to continue: its record, the agreement and the conversation so far. */
export interface SavedDraft {
  id: number;
  draft: Draft;
  messages: ChatMessage[];
}

interface DocumentCreatorProps {
  templates: DocumentTemplate[];
  /** Continue this saved draft; without it, a new conversation starts. */
  initial?: SavedDraft;
  /** Called once a new draft has been saved for the first time, with its id. */
  onCreated?: (id: number) => void;
}

const SAVE_MESSAGES = {
  idle: "",
  saving: "Saving…",
  saved: "Saved to My documents",
  error: "Couldn’t save. We’ll try again after the next reply.",
} as const;

/**
 * The drafting page: the assistant's chat on one side, and on the other the
 * agreement as it stands (or, until the assistant knows which one the user
 * needs, the documents it can draft) with a PDF download. Once a document is
 * chosen, it is saved to the user's documents after every reply.
 */
export function DocumentCreator({ templates, initial, onCreated }: DocumentCreatorProps) {
  const today = useToday();
  const [draft, setDraft] = useState<Draft | null>(initial?.draft ?? null);
  const saver = useDocumentSaver(initial?.id ?? null, onCreated);
  const chatInput = useRef<HTMLTextAreaElement>(null);
  // Missing fields are shown only once the user has tried to download.
  const [showErrors, setShowErrors] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dates that follow today do so until the assistant sets one.
  const current = draft && withTodaysDate(draft, today);
  const coverPage = current ? coverPageOf(current) : "";
  const missing = current ? missingOf(current) : [];
  const unsupported = current ? unsupportedPdfCharacters(textsOf(current)) : [];

  /** Sends the conversation and the document as it stands; applies the document and fields the assistant chose. */
  async function respond(history: ChatMessage[]): Promise<string> {
    const turn = await requestTurn(history, draft?.template.definition.id ?? null, current?.values ?? {}, today);
    const next = nextDraft(draft, turn.documentType, turn.updates, templates);
    if (next?.template !== draft?.template) {
      // Another document: the previous one's warnings no longer apply.
      setShowErrors(false);
      setError(null);
    }
    setDraft(next);
    if (next) {
      // Saved with today's date filled in, so the stored agreement matches the preview.
      const filled = withTodaysDate(next, today);
      void saver.save({
        documentType: filled.template.definition.id,
        title: draftTitle(filled),
        values: filled.values,
        messages: [...history, { role: "assistant", content: turn.reply }],
        complete: missingOf(filled).length === 0,
      });
    }
    return turn.reply;
  }

  async function downloadPdf() {
    if (!current) return;
    setError(null);
    if (missing.length > 0) {
      setShowErrors(true);
      // The missing details are given to the assistant, so send the user back to the chat.
      chatInput.current?.focus();
      return;
    }
    setDownloading(true);
    try {
      // Loaded on demand: the PDF renderer is large and only needed for downloads.
      const [{ pdf }, { DocumentPdf, registerPdfFonts }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./DocumentPdf"),
      ]);
      registerPdfFonts("/fonts");
      const blob = await pdf(
        <DocumentPdf title={current.template.definition.name} coverPage={coverPage} standardTerms={current.template.standardTerms} />,
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = pdfFileName(current);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error(err);
      setError("Could not generate the PDF. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {/* On large screens both columns fit the viewport (leaving room for the app header, page title and
          main padding) and scroll on their own; the preview card takes whatever height the banners leave. */}
      <aside className="flex flex-col gap-3 lg:h-[calc(100dvh-var(--header-h)-var(--page-title-h)-3rem)]">
        {/* Same height as the Preview row, whose button sets it, so the two headings line up. */}
        <h2 className="flex min-h-9 items-center text-sm font-semibold uppercase tracking-wide text-navy">Assistant</h2>
        {/* Sending waits for hydration: the assistant needs today's date from the browser. */}
        <ChatPanel
          greeting={GREETING}
          respond={respond}
          ready={today !== ""}
          inputRef={chatInput}
          initialMessages={initial?.messages}
        />
      </aside>

      <section className="flex min-h-0 flex-col gap-3 lg:max-h-[calc(100dvh-var(--header-h)-var(--page-title-h)-3rem)]">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-navy">
            {current ? `Preview: ${current.template.definition.name}` : "Documents I can draft"}
          </h2>
          <div className="ml-auto flex items-center gap-3">
            {/* Announced politely; not role="status", which the warnings below use. */}
            <p aria-live="polite" className={`text-xs ${saver.status === "error" ? "text-red-700" : "text-muted"}`}>
              {SAVE_MESSAGES[saver.status]}
            </p>
            {current && (
              <button type="button" onClick={downloadPdf} disabled={downloading} className={submitButtonClass}>
                {downloading ? "Preparing PDF…" : "Download PDF"}
              </button>
            )}
          </div>
        </div>
        <p role="note" className="rounded-md border border-accent/60 bg-accent/10 px-3 py-2 text-sm text-navy">
          <span className="font-semibold">Draft for review.</span> Documents created with Prelegal are drafts and are
          subject to legal review. Have a qualified lawyer review them before you sign; Prelegal does not give legal advice.
        </p>
        {showErrors && missing.length > 0 && (
          <ErrorAlert>
            Complete {missing.length === 1 ? "1 required field" : `${missing.length} required fields`} before downloading the PDF.
            {" "}Tell the assistant the {missing.join(", ")}.
          </ErrorAlert>
        )}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {unsupported.length > 0 && (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            The PDF can’t display these characters yet, so they will print as empty boxes:{" "}
            <span className="font-medium">{unsupported.join(" ")}</span>. Latin, Greek and Cyrillic text is supported.
          </p>
        )}
        {/* Focusable so keyboard users can scroll the pane. */}
        <div
          role="region"
          aria-label={current ? "Agreement preview" : "Documents I can draft"}
          tabIndex={0}
          className="rounded-lg border border-gray-200 border-t-4 border-t-primary bg-white p-8 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:min-h-0 lg:flex-1 lg:overflow-y-auto sm:p-12"
        >
          {current ? (
            <DocumentPreview coverPage={coverPage} standardTerms={current.template.standardTerms} />
          ) : (
            <DocumentList templates={templates} />
          )}
        </div>
      </section>
    </div>
  );
}

/** What the assistant can draft, shown until it knows which document the user needs. */
function DocumentList({ templates }: { templates: DocumentTemplate[] }) {
  return (
    <div>
      <p className="mb-4 text-sm text-muted">
        Tell the assistant what you need. It will pick the right agreement (or suggest the closest one) and fill it in with you.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {templates.map(({ definition }) => (
          <li key={definition.id} className="rounded-md border border-gray-200 p-3">
            <p className="font-semibold text-navy">{definition.name}</p>
            <p className="text-sm text-muted">{definition.summary}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
