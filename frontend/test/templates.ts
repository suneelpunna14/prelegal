import type { DocumentTemplate } from "@/lib/documents";
import { loadDocumentTemplates } from "@/lib/templates";

/** One document type with its template text, as the build loads it. */
export async function loadTemplate(id: string): Promise<DocumentTemplate> {
  const template = (await loadDocumentTemplates()).find((t) => t.definition.id === id);
  if (!template) throw new Error(`No document type "${id}" in documents.json`);
  return template;
}

/** The Mutual NDA's cover page template and standard terms. */
export async function loadNdaTemplates(): Promise<{ coverPage: string; standardTerms: string }> {
  const { coverPage, standardTerms } = await loadTemplate("mutual-nda");
  return { coverPage: coverPage!, standardTerms };
}
