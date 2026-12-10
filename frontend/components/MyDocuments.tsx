"use client";

import { useState } from "react";
import Link from "next/link";
import { errorMessage } from "@/lib/http";
import { DRAFT_PATH, savedDraftPath } from "@/lib/routes";
import { deleteSavedDocument, listSavedDocuments, type SavedDocumentSummary } from "@/lib/savedDocuments";
import { useLoad } from "@/lib/useLoad";
import { ErrorAlert, focusRingClass, RetryError, submitButtonClass } from "./FormField";

/** A saved time in the browser's locale and time zone, e.g. "Dec 10, 2026, 9:30 AM". */
export function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The signed-in user's saved drafts: open one to continue it, or delete it. */
export function MyDocuments({ documentNames }: { documentNames: Record<string, string> }) {
  const { state, retry, update } = useLoad(listSavedDocuments);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function remove(doc: SavedDocumentSummary) {
    if (!window.confirm(`Delete “${doc.title}”? This can’t be undone.`)) return;
    setDeleteError(null);
    try {
      await deleteSavedDocument(doc.id);
      update((documents) => documents.filter((d) => d.id !== doc.id));
    } catch (err) {
      setDeleteError(errorMessage(err, "Could not delete the document."));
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
    return <RetryError message={errorMessage(state.error, "Could not load your documents.")} onRetry={retry} />;
  }
  if (state.data.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border-2 border-dashed border-gray-300 bg-white px-6 py-16 text-center">
        <h2 className="text-lg font-semibold text-navy">No documents yet</h2>
        <p className="max-w-md text-sm text-muted">
          Start a conversation with the assistant. Your draft is saved here automatically as it takes shape.
        </p>
        <Link href={DRAFT_PATH} className={`inline-block ${submitButtonClass}`}>
          Draft your first agreement
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {deleteError && <ErrorAlert>{deleteError}</ErrorAlert>}
      <ul aria-label="Saved documents" className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {state.data.map((doc) => (
          <li key={doc.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
            <div className="min-w-0 flex-1 space-y-1">
              <Link
                href={savedDraftPath(doc.id)}
                className={`block truncate font-semibold text-navy hover:text-primary-dark hover:underline ${focusRingClass}`}
              >
                {doc.title}
              </Link>
              <p className="text-xs text-muted">
                {documentNames[doc.documentType] ?? doc.documentType} · Updated {formatSavedAt(doc.updatedAt)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                  doc.complete ? "bg-green-50 text-green-800 ring-green-200" : "bg-amber-50 text-amber-800 ring-amber-200"
                }`}
              >
                {doc.complete ? "Complete" : "In progress"}
              </span>
              <Link
                href={savedDraftPath(doc.id)}
                aria-label={`Open ${doc.title}`}
                className={`rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-navy hover:bg-gray-50 ${focusRingClass}`}
              >
                Open
              </Link>
              <button
                type="button"
                onClick={() => void remove(doc)}
                aria-label={`Delete ${doc.title}`}
                className={`rounded-md px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 ${focusRingClass}`}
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
