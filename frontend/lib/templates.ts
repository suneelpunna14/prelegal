import { readFile } from "node:fs/promises";
import path from "node:path";

/** The repository's shared templates directory (one level above the frontend app). */
const TEMPLATES_DIR = path.join(process.cwd(), "..", "templates");

async function readTemplate(filename: string): Promise<string> {
  const markdown = await readFile(path.join(TEMPLATES_DIR, filename), "utf8");
  return markdown.replace(/\r\n/g, "\n");
}

/**
 * Reads the Mutual NDA cover page and standard terms from the shared templates
 * directory. Cached so the page is prerendered with the template text baked in.
 */
export async function loadMutualNdaTemplates() {
  "use cache";
  const [coverPage, standardTerms] = await Promise.all([
    readTemplate("Mutual-NDA-coverpage.md"),
    readTemplate("Mutual-NDA.md"),
  ]);
  return { coverPage, standardTerms };
}
