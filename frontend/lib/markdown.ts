import { Marked } from "marked";

/**
 * The Markdown parser behind both the preview and the PDF. Indented code blocks
 * are turned off: the templates never contain code, but some of their sub-clauses
 * are indented deeply enough (e.g. the DPA's "i.", "ii." items) that Markdown
 * would otherwise show them as code.
 */
export const markdown = new Marked({
  tokenizer: {
    code() {
      return undefined;
    },
  },
});

/** Backslash-escapes characters that Markdown or inline HTML would interpret. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|~<>&]/g, "\\$&");
}

/** Escapes a single-line value, collapsing any line breaks into spaces. */
export function inline(text: string): string {
  return escapeMarkdown(text.replace(/\s+/g, " ").trim());
}

/** Escapes a multi-line value, turning each non-empty line into its own paragraph. */
export function paragraphs(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(escapeMarkdown)
    .join("\n\n");
}
