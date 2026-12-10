import { readFile } from "node:fs/promises";
import path from "node:path";
import type { DocumentDefinition, DocumentTemplate } from "./documents";

/** The repository root (one level above the frontend app): documents.json and templates/. */
const REPO_DIR = path.join(process.cwd(), "..");

async function readText(...parts: string[]): Promise<string> {
  const text = await readFile(path.join(REPO_DIR, ...parts), "utf8");
  return text.replace(/\r\n/g, "\n");
}

/**
 * Reads every document type from documents.json, with its templates from the
 * shared templates directory. Called at build time, so the static export has the
 * definitions and template text baked in.
 */
export async function loadDocumentTemplates(): Promise<DocumentTemplate[]> {
  const { documents } = JSON.parse(await readText("documents.json")) as { documents: DocumentDefinition[] };
  return Promise.all(
    documents.map(async (definition) => ({
      definition,
      coverPage: definition.coverPage ? await readText("templates", definition.coverPage) : null,
      standardTerms: await readText("templates", definition.standardTerms),
    })),
  );
}
