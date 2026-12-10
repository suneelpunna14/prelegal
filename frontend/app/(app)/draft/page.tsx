import { Suspense } from "react";
import type { Metadata } from "next";
import { DraftWorkspace } from "@/components/DraftWorkspace";
import { loadDocumentTemplates } from "@/lib/templates";

export const metadata: Metadata = {
  title: "Draft an Agreement",
  description: "Chat with an AI assistant to draft a Common Paper legal agreement and download it as a PDF.",
};

export default async function DraftPage() {
  const templates = await loadDocumentTemplates();

  return (
    <>
      <div className="mb-4 lg:mb-0 lg:h-(--page-title-h)">
        <h1 className="text-xl font-semibold text-navy">Draft an Agreement</h1>
        <p className="text-sm text-muted">
          Tell the assistant what you need. It fills in the agreement as you chat and saves it to My documents.
        </p>
      </div>
      {/* The saved document's id is read from the address, which only the browser knows. */}
      <Suspense>
        <DraftWorkspace templates={templates} />
      </Suspense>
    </>
  );
}
