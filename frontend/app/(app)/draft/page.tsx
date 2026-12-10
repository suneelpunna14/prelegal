import type { Metadata } from "next";
import { NdaCreator } from "@/components/NdaCreator";
import { loadMutualNdaTemplates } from "@/lib/templates";

export const metadata: Metadata = {
  title: "Mutual NDA Creator",
  description: "Create a Common Paper Mutual Non-Disclosure Agreement and download it as a PDF.",
};

export default async function NdaPage() {
  const { coverPage, standardTerms } = await loadMutualNdaTemplates();

  return (
    <>
      <div className="mb-4 lg:mb-0 lg:h-(--page-title-h)">
        <h1 className="text-xl font-semibold text-navy">Mutual NDA Creator</h1>
        <p className="text-sm text-muted">Chat with the assistant to fill in the key terms, review the agreement and download it as a PDF.</p>
      </div>
      <NdaCreator coverPageTemplate={coverPage} standardTerms={standardTerms} />
    </>
  );
}
