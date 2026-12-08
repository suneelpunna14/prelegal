import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * Extracts the text of each page of a PDF, with runs on the same line joined by
 * spaces and lines joined by newlines. Whitespace is collapsed so assertions can
 * match phrases regardless of how the renderer split them into runs.
 */
export async function pdfPages(data: Uint8Array): Promise<string[]> {
  const task = getDocument({ data: new Uint8Array(data), useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
      .join("");
    pages.push(text.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim());
  }
  await task.destroy();
  return pages;
}

/** All pages' text as one string with whitespace (including newlines) collapsed to single spaces. */
export async function pdfText(data: Uint8Array): Promise<string> {
  return (await pdfPages(data)).join("\n").replace(/\s+/g, " ");
}
