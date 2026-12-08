import { marked } from "marked";
import { useMemo } from "react";

function toHtml(markdown: string): string {
  return marked.parse(markdown, { async: false });
}

/**
 * Shows the NDA as it will appear in the PDF. The HTML comes from the repository's
 * own templates plus user values that `fillCoverPage` has already escaped.
 */
export function NdaPreview({ coverPage, standardTerms }: { coverPage: string; standardTerms: string }) {
  const coverHtml = useMemo(() => toHtml(coverPage), [coverPage]);
  const termsHtml = useMemo(() => toHtml(standardTerms), [standardTerms]);

  return (
    <article className="nda-document">
      <section dangerouslySetInnerHTML={{ __html: coverHtml }} />
      <hr className="nda-page-break" />
      <section dangerouslySetInnerHTML={{ __html: termsHtml }} />
    </article>
  );
}
