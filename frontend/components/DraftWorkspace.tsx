"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { DocumentTemplate } from "@/lib/documents";
import { restoreDraft } from "@/lib/drafts";
import { ApiError } from "@/lib/http";
import { DOCUMENTS_PATH, savedDraftPath } from "@/lib/routes";
import { getSavedDocument } from "@/lib/savedDocuments";
import { DocumentCreator, type SavedDraft } from "./DocumentCreator";
import { ErrorAlert, submitButtonClass } from "./FormField";

/** The saved document's id from "?id=N": null when absent, NaN when it is not a valid id. */
function idFrom(param: string | null): number | null {
  if (param === null) return null;
  return /^[1-9]\d{0,15}$/.test(param) ? Number(param) : NaN;
}

/**
 * The drafting page's content: a new draft at /draft/, or a saved one at
 * /draft/?id=N. When a new draft is saved for the first time, the address
 * becomes its /draft/?id=N (so a reload or a bookmark reopens it) without
 * starting the page again. Any other change of address (New document, or
 * another saved document) starts afresh.
 */
export function DraftWorkspace({ templates }: { templates: DocumentTemplate[] }) {
  const id = idFrom(useSearchParams().get("id"));
  // `created` is the id the open new draft was saved as; `generation` restarts the new draft.
  const [view, setView] = useState({ id, created: null as number | null, generation: 0 });

  // Adjusting state while rendering (React's pattern for reacting to a changed prop).
  if (!Object.is(view.id, id)) {
    setView(id !== null && id === view.created ? { ...view, id } : { id, created: null, generation: view.generation + 1 });
  }

  function handleCreated(newId: number) {
    setView((v) => ({ ...v, created: newId }));
    window.history.replaceState(null, "", savedDraftPath(newId));
  }

  if (id === null || id === view.created) {
    return <DocumentCreator key={`new-${view.generation}`} templates={templates} onCreated={handleCreated} />;
  }
  return <SavedDraftLoader key={id} id={id} templates={templates} />;
}

type LoadState =
  | { status: "loading" }
  | { status: "notFound" }
  | { status: "error"; message: string }
  | { status: "loaded"; saved: SavedDraft };

/** Loads saved document `id` and continues it. */
function SavedDraftLoader({ id, templates }: { id: number; templates: DocumentTemplate[] }) {
  const [state, setState] = useState<LoadState>(Number.isNaN(id) ? { status: "notFound" } : { status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (Number.isNaN(id)) return;
    let cancelled = false;
    getSavedDocument(id).then(
      (doc) => {
        if (cancelled) return;
        const template = templates.find((t) => t.definition.id === doc.documentType);
        setState(
          template
            ? { status: "loaded", saved: { id: doc.id, draft: restoreDraft(template, doc.values), messages: doc.messages } }
            : { status: "error", message: "This document type is no longer available." },
        );
      },
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setState({ status: "notFound" });
        else setState({ status: "error", message: err instanceof Error ? err.message : "Could not open the document." });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, templates, attempt]);

  switch (state.status) {
    case "loaded":
      return <DocumentCreator templates={templates} initial={state.saved} />;
    case "loading":
      return (
        <p role="status" className="text-sm text-muted">
          Opening your document…
        </p>
      );
    case "notFound":
      return (
        <div className="max-w-lg space-y-3 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="font-semibold text-navy">We couldn’t find that document</h2>
          <p className="text-sm text-muted">It may have been deleted, or it belongs to another account.</p>
          <Link href={DOCUMENTS_PATH} className="inline-block font-semibold text-primary-dark underline-offset-2 hover:underline">
            Go to My documents
          </Link>
        </div>
      );
    case "error":
      return (
        <div className="max-w-lg space-y-3">
          <ErrorAlert>{state.message}</ErrorAlert>
          <button
            type="button"
            className={submitButtonClass}
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((a) => a + 1);
            }}
          >
            Try again
          </button>
        </div>
      );
  }
}
