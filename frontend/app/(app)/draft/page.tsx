import type { Metadata } from "next";
import { DocumentCreator } from "@/components/DocumentCreator";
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
        <p className="text-sm text-muted">Tell the assistant what you need. It fills in the agreement as you chat; review it and download it as a PDF.</p>
      </div>
      <DocumentCreator templates={templates} />
    </>
  );
}
