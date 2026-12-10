import type { Metadata } from "next";
import Link from "next/link";
import { submitButtonClass } from "@/components/FormField";
import { MyDocuments } from "@/components/MyDocuments";
import { DRAFT_PATH } from "@/lib/routes";
import { loadDocumentTemplates } from "@/lib/templates";

export const metadata: Metadata = {
  title: "My documents",
  description: "Your saved Prelegal drafts: continue one or start a new agreement.",
};

export default async function DocumentsPage() {
  const templates = await loadDocumentTemplates();
  const documentNames = Object.fromEntries(templates.map(({ definition }) => [definition.id, definition.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">My documents</h1>
          <p className="text-sm text-muted">Every draft is saved as you chat. Open one to keep working on it or download it.</p>
        </div>
        <Link href={DRAFT_PATH} className={`inline-block ${submitButtonClass}`}>
          Draft a new agreement
        </Link>
      </div>
      <MyDocuments documentNames={documentNames} />
    </div>
  );
}
