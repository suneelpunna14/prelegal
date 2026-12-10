import type { Metadata } from "next";
import { Landing } from "@/components/Landing";
import { RedirectIfSignedIn } from "@/components/RedirectIfSignedIn";
import { DOCUMENTS_PATH } from "@/lib/routes";
import { loadDocumentTemplates } from "@/lib/templates";

export const metadata: Metadata = {
  title: { absolute: "Prelegal: AI-assisted legal agreements" },
  description: "Chat with an AI assistant to draft Common Paper legal agreements, save your drafts and download them as PDFs.",
};

export default async function HomePage() {
  const templates = await loadDocumentTemplates();
  return (
    <>
      <RedirectIfSignedIn path={DOCUMENTS_PATH} />
      <Landing templates={templates} />
    </>
  );
}
