"use client";

import { useState, useSyncExternalStore } from "react";
import { defaultNdaValues, fillCoverPage, unsupportedPdfCharacters, validateNda, type NdaValues } from "@/lib/nda";
import { NdaForm } from "./NdaForm";
import { NdaPreview } from "./NdaPreview";

const todayIso = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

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

interface NdaCreatorProps {
  coverPageTemplate: string;
  standardTerms: string;
}

export function NdaCreator({ coverPageTemplate, standardTerms }: NdaCreatorProps) {
  const today = useToday();
  const [values, setValues] = useState<NdaValues>(defaultNdaValues);
  // The effective date follows today until the user edits it (clearing it included).
  const [dateEdited, setDateEdited] = useState(false);
  // Errors are shown only once the user has tried to download.
  const [showErrors, setShowErrors] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveValues = dateEdited ? values : { ...values, effectiveDate: today };
  const coverPage = fillCoverPage(coverPageTemplate, effectiveValues);
  const errors = validateNda(effectiveValues);
  const errorCount = Object.keys(errors).length;
  const unsupported = unsupportedPdfCharacters(effectiveValues);

  function handleChange(patch: Partial<NdaValues>) {
    if ("effectiveDate" in patch) setDateEdited(true);
    setValues((current) => ({ ...current, ...patch }));
  }

  async function downloadPdf() {
    setError(null);
    if (errorCount > 0) {
      setShowErrors(true);
      // Once the errors have rendered, focus the first invalid field on the page
      // (read from the DOM so it follows the visual order and the latest render).
      requestAnimationFrame(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus());
      return;
    }
    setDownloading(true);
    try {
      // Loaded on demand: the PDF renderer is large and only needed for downloads.
      const [{ pdf }, { NdaPdf, registerNdaFonts }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./NdaPdf"),
      ]);
      registerNdaFonts("/fonts");
      const blob = await pdf(<NdaPdf coverPage={coverPage} standardTerms={standardTerms} />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "Mutual-NDA.pdf";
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
      <aside className="lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-2">
        <NdaForm values={effectiveValues} onChange={handleChange} errors={showErrors ? errors : undefined} />
      </aside>

      <section className="flex min-h-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Preview</h2>
          <button
            type="button"
            onClick={downloadPdf}
            disabled={downloading}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-wait disabled:opacity-60"
          >
            {downloading ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
        {showErrors && errorCount > 0 && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            Complete {errorCount === 1 ? "1 required field" : `${errorCount} required fields`} before downloading the PDF.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {unsupported.length > 0 && (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            The PDF can’t display these characters yet, so they will print as empty boxes:{" "}
            <span className="font-medium">{unsupported.join(" ")}</span>. Latin, Greek and Cyrillic text is supported.
          </p>
        )}
        <div className="rounded-lg border border-zinc-200 bg-white p-8 shadow-sm lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto sm:p-12">
          <NdaPreview coverPage={coverPage} standardTerms={standardTerms} />
        </div>
      </section>
    </div>
  );
}
