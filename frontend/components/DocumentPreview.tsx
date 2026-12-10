import { useMemo } from "react";
import { markdown } from "@/lib/markdown";

function toHtml(text: string): string {
  return markdown.parse(text, { async: false });
}

/**
 * Shows the agreement as it will appear in the PDF. The HTML comes from the
 * repository's own templates plus user values that the cover page builders
 * (`fillCoverPage`, `generateCoverPage`) have already escaped.
 */
export function DocumentPreview({ coverPage, standardTerms }: { coverPage: string; standardTerms: string }) {
  const coverHtml = useMemo(() => toHtml(coverPage), [coverPage]);
  const termsHtml = useMemo(() => toHtml(standardTerms), [standardTerms]);

  return (
    <article className="legal-document">
      <section dangerouslySetInnerHTML={{ __html: coverHtml }} />
      <hr className="document-page-break" />
      <section dangerouslySetInnerHTML={{ __html: termsHtml }} />
    </article>
  );
}
