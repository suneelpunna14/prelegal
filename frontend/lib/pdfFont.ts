/**
 * Characters the PDF's embedded font (Noto Serif) can draw: Latin with all its
 * extensions and diacritics, Greek, Cyrillic, Vietnamese, and common punctuation,
 * currency and legal symbols. Anything else (e.g. Chinese, Japanese, Korean,
 * Arabic, Hebrew, Devanagari, emoji) would print as an empty box.
 */
const PDF_SUPPORTED = /[\t\n\r -~ -ͯͰ-ϿЀ-ԯḀ-ỿ -⁤₠-⃀№™]/u;

/** The distinct characters in the user's input that the PDF font cannot draw, in order of appearance. */
export function unsupportedPdfCharacters(texts: string[]): string[] {
  return [...new Set([...texts.join("")].filter((char) => !PDF_SUPPORTED.test(char)))];
}
