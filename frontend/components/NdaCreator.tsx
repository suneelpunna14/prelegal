"use client";

import { useState, useSyncExternalStore } from "react";
import { defaultNdaValues, fillCoverPage, unsupportedPdfCharacters, validateNda, type NdaValues } from "@/lib/nda";
import { ErrorAlert, focusFirstInvalid, submitButtonClass } from "./FormField";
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
      // Read from the DOM so focus follows the visual order and the latest render.
      focusFirstInvalid(() => document.querySelector("form"));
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
      {/* On large screens both columns fit the viewport (leaving room for the app header, page title and
          main padding) and scroll on their own; the preview card takes whatever height the banners leave. */}
      <aside className="lg:max-h-[calc(100dvh-var(--header-h)-var(--page-title-h)-3rem)] lg:overflow-y-auto lg:pr-2">
        <NdaForm values={effectiveValues} onChange={handleChange} errors={showErrors ? errors : undefined} />
      </aside>

      <section className="flex min-h-0 flex-col gap-3 lg:max-h-[calc(100dvh-var(--header-h)-var(--page-title-h)-3rem)]">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-navy">Preview</h2>
          <button
            type="button"
            onClick={downloadPdf}
            disabled={downloading}
            className={submitButtonClass}
          >
            {downloading ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
        {showErrors && errorCount > 0 && (
          <ErrorAlert>
            Complete {errorCount === 1 ? "1 required field" : `${errorCount} required fields`} before downloading the PDF.
          </ErrorAlert>
        )}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {unsupported.length > 0 && (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            The PDF can’t display these characters yet, so they will print as empty boxes:{" "}
            <span className="font-medium">{unsupported.join(" ")}</span>. Latin, Greek and Cyrillic text is supported.
          </p>
        )}
        {/* Focusable so keyboard users can scroll the preview pane. */}
        <div
          role="region"
          aria-label="Agreement preview"
          tabIndex={0}
          className="rounded-lg border border-gray-200 border-t-4 border-t-primary bg-white p-8 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:min-h-0 lg:flex-1 lg:overflow-y-auto sm:p-12"
        >
          <NdaPreview coverPage={coverPage} standardTerms={standardTerms} />
        </div>
      </section>
    </div>
  );
}
