"use client";

import { useState, useSyncExternalStore } from "react";
import { defaultNdaValues, fillCoverPage, type NdaValues } from "@/lib/nda";
import { NdaForm } from "./NdaForm";
import { NdaPreview } from "./NdaPreview";

const noopSubscribe = () => () => {};
const todayIso = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * Today's date in the browser's local time zone. It is read only on the client
 * (the server snapshot is empty), so prerendering never touches the current time.
 */
function useToday(): string {
  return useSyncExternalStore(noopSubscribe, todayIso, () => "");
}

interface NdaCreatorProps {
  coverPageTemplate: string;
  standardTerms: string;
}

export function NdaCreator({ coverPageTemplate, standardTerms }: NdaCreatorProps) {
  const today = useToday();
  const [values, setValues] = useState<NdaValues>(defaultNdaValues);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The effective date defaults to today until the user picks one.
  const effectiveValues = { ...values, effectiveDate: values.effectiveDate || today };
  const coverPage = fillCoverPage(coverPageTemplate, effectiveValues);

  async function downloadPdf() {
    setDownloading(true);
    setError(null);
    try {
      // Loaded on demand: the PDF renderer is large and only needed for downloads.
      const [{ pdf }, { NdaPdf }] = await Promise.all([import("@react-pdf/renderer"), import("./NdaPdf")]);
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
        <NdaForm
          values={effectiveValues}
          onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
        />
      </aside>

      <section className="flex min-h-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Preview</h2>
          <div className="flex items-center gap-3">
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={downloadPdf}
              disabled={downloading}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-wait disabled:opacity-60"
            >
              {downloading ? "Preparing PDF…" : "Download PDF"}
            </button>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-8 shadow-sm lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto sm:p-12">
          <NdaPreview coverPage={coverPage} standardTerms={standardTerms} />
        </div>
      </section>
    </div>
  );
}
