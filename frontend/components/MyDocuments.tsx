"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DRAFT_PATH, savedDraftPath } from "@/lib/routes";
import { deleteSavedDocument, listSavedDocuments, type SavedDocumentSummary } from "@/lib/savedDocuments";
import { ErrorAlert, submitButtonClass } from "./FormField";

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; documents: SavedDocumentSummary[] };

/** A saved time in the browser's locale and time zone, e.g. "Dec 10, 2026, 9:30 AM". */
export function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const linkButtonClass = `inline-block text-center ${submitButtonClass}`;

/** The signed-in user's saved drafts: open one to continue it, or delete it. */
export function MyDocuments({ documentNames }: { documentNames: Record<string, string> }) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSavedDocuments().then(
      (documents) => !cancelled && setState({ status: "loaded", documents }),
      (err: unknown) =>
        !cancelled && setState({ status: "error", message: err instanceof Error ? err.message : "Could not load your documents." }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  async function remove(doc: SavedDocumentSummary) {
    if (!window.confirm(`Delete “${doc.title}”? This can’t be undone.`)) return;
    setDeleteError(null);
    try {
      await deleteSavedDocument(doc.id);
      setState((s) => (s.status === "loaded" ? { ...s, documents: s.documents.filter((d) => d.id !== doc.id) } : s));
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the document.");
    }
  }

  if (state.status === "loading") {
    return (
      <p role="status" className="text-sm text-muted">
        Loading your documents…
      </p>
    );
  }
  if (state.status === "error") {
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
  if (state.documents.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border-2 border-dashed border-gray-300 bg-white px-6 py-16 text-center">
        <h2 className="text-lg font-semibold text-navy">No documents yet</h2>
        <p className="max-w-md text-sm text-muted">
          Start a conversation with the assistant. Your draft is saved here automatically as it takes shape.
        </p>
        <Link href={DRAFT_PATH} className={linkButtonClass}>
          Draft your first agreement
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {deleteError && <ErrorAlert>{deleteError}</ErrorAlert>}
      <ul aria-label="Saved documents" className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {state.documents.map((doc) => (
          <li key={doc.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
            <div className="min-w-0 flex-1 space-y-1">
              <Link
                href={savedDraftPath(doc.id)}
                className="block truncate font-semibold text-navy hover:text-primary-dark hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {doc.title}
              </Link>
              <p className="text-xs text-muted">
                {documentNames[doc.documentType] ?? doc.documentType} · Updated {formatSavedAt(doc.updatedAt)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  doc.complete ? "bg-green-50 text-green-800 ring-1 ring-green-200" : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                }`}
              >
                {doc.complete ? "Complete" : "In progress"}
              </span>
              <Link
                href={savedDraftPath(doc.id)}
                aria-label={`Open ${doc.title}`}
                className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-navy hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Open
              </Link>
              <button
                type="button"
                onClick={() => void remove(doc)}
                aria-label={`Delete ${doc.title}`}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
