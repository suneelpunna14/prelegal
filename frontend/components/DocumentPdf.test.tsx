import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultNdaValues, fillCoverPage, type NdaValues } from "@/lib/nda";
import { emptyFieldValues, generateCoverPage } from "@/lib/documents";
import { pdfPages, pdfText } from "@/test/pdfText";
import { loadNdaTemplates, loadTemplate } from "@/test/templates";
import { DocumentPdf, registerPdfFonts } from "./DocumentPdf";

let coverPage: string;
let standardTerms: string;

beforeAll(async () => {
  registerPdfFonts(path.resolve(import.meta.dirname, "../public/fonts"));
  ({ coverPage, standardTerms } = await loadNdaTemplates());
});

const values: NdaValues = {
  ...defaultNdaValues,
  purpose: "Exploring a joint go-to-market partnership.",
  effectiveDate: "2026-12-08",
  mndaTerm: "until-terminated",
  mndaTermYears: 2,
  confidentialityTerm: "years",
  confidentialityYears: 3,
  governingLaw: "Delaware <& Co>",
  jurisdiction: "New Castle, DE",
  modifications: "Section 3 is deleted.\nSection 5 is amended.",
  party1: { name: "Jane Doe", title: "CEO", company: "Acme Inc", noticeAddress: "jane@acme.test" },
  party2: { name: "John Roe", title: "CTO", company: "Globex LLC", noticeAddress: "1 Main St, Springfield" },
};

async function render(v: NdaValues) {
  const buffer = await renderToBuffer(
    <DocumentPdf title="Mutual Non-Disclosure Agreement" coverPage={fillCoverPage(coverPage, v)} standardTerms={standardTerms} />,
  );
  return new Uint8Array(buffer);
}

describe("DocumentPdf: Mutual NDA", () => {
  let pdf: Uint8Array;
  let text: string;

  beforeAll(async () => {
    pdf = await render(values);
    text = await pdfText(pdf);
  }, 30_000);

  it("produces a valid PDF", () => {
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5_000);
  });

  it("starts the standard terms on a new page after the cover page", async () => {
    const pages = await pdfPages(pdf);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages[0]).toMatch(/^Mutual Non-Disclosure Agreement/);
    const termsStart = pages.findIndex((p) => p.includes("Standard Terms") && p.includes("1. Introduction"));
    expect(termsStart).toBeGreaterThan(0);
  });

  it("contains every value entered in the form", () => {
    for (const expected of [
      "Exploring a joint go-to-market partnership.",
      "December 8, 2026",
      "Governing Law: Delaware <& Co>", // entities decoded, not printed as &lt;&amp;
      "Jurisdiction: New Castle, DE",
      "Section 3 is deleted.",
      "Section 5 is amended.",
      "Jane Doe",
      "John Roe",
      "Acme Inc",
      "Globex LLC",
      "jane@acme.test",
      "1 Main St, Springfield",
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain("&lt;");
    expect(text).not.toContain("&amp;");
  });

  it("marks the chosen term options", () => {
    expect(text).toContain("[ ] Expires 2 years from Effective Date.");
    expect(text).toContain("[X] Continues until terminated");
    expect(text).toContain("[X] 3 years from Effective Date");
    expect(text).toContain("[ ] In perpetuity.");
  });

  it("drops the template's HTML tags and Markdown escapes", () => {
    expect(text).not.toMatch(/<\/?label>/);
    expect(text).not.toContain("<span");
    expect(text).not.toContain("\\.");
    expect(text).toContain("How Confidential Information may be used");
  });

  it("includes the full standard terms", () => {
    const termsText = standardTerms
      .replace(/<[^>]+>/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_#]/g, "");
    // Spot-check the first and last sentences of the standard terms.
    const sentences = termsText.split(/(?<=\.)\s+/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length > 40);
    expect(text).toContain(sentences[0].slice(0, 60));
    expect(text).toContain(sentences.at(-1)!.slice(0, 60));
  });

  it("embeds a font that draws Polish, Cyrillic, Greek and Vietnamese text", async () => {
    const intl = await pdfText(
      await render({
        ...values,
        governingLaw: "Québec — “curly” ‘quotes’ € § © ™ № …",
        party1: { name: "Łukasz Żółć", title: "Prezes", company: "Spółka z o.o.", noticeAddress: "ul. Długa 1, Kraków" },
        party2: { name: "Иван Петров", title: "Директор", company: "Ελληνική Εταιρεία", noticeAddress: "Nguyễn Văn Đức, Hà Nội" },
      }),
    );
    for (const s of [
      "Québec — “curly” ‘quotes’ € § © ™ № …",
      "Łukasz Żółć",
      "Spółka z o.o.",
      "ul. Długa 1, Kraków",
      "Иван Петров",
      "Директор",
      "Ελληνική Εταιρεία",
      "Nguyễn Văn Đức, Hà Nội",
    ]) {
      expect(intl).toContain(s);
    }
  }, 30_000);

  it("draws the symbols the form treats as supported, and not CJK", async () => {
    // (µ is left out: the font shares one glyph with Greek μ, so it extracts as μ.)
    const sample = "£ ¥ ® ½ ± ° ¶ † ‡ ‰ ′ ″ ‹ › ₹ ₽ ₩ ₪ Київ Ǆ ȷ ˚";
    const text = await pdfText(await render({ ...values, purpose: `${sample} 株` }));
    expect(text).toContain(sample);
    expect(text).not.toContain("株"); // the limitation the form warns about
  }, 30_000);

  it("renders a PDF with only the defaults", async () => {
    const defaultsText = await pdfText(await render(defaultNdaValues));
    expect(defaultsText).toContain("[Today’s date]");
    expect(defaultsText).toContain("[X] Expires 1 year from Effective Date.");
  }, 30_000);
});

describe("DocumentPdf: a generated cover page", () => {
  it("renders the key terms, the signature table and the standard terms, with no template markup", async () => {
    const csa = await loadTemplate("cloud-service-agreement");
    const values = {
      ...emptyFieldValues(csa.definition),
      "customer.company": "Acme Inc",
      "provider.company": "Globex LLC",
      effectiveDate: "2027-01-15",
      fees: "$12,000 per year",
    };
    const buffer = await renderToBuffer(
      <DocumentPdf title={csa.definition.name} coverPage={generateCoverPage(csa.definition, values)} standardTerms={csa.standardTerms} />,
    );
    const pages = await pdfPages(new Uint8Array(buffer));
    const text = pages.join("\n");

    expect(pages[0]).toMatch(/^Cloud Service Agreement/);
    for (const expected of ["Cover Page", "January 15, 2027", "$12,000 per year", "Acme Inc", "Globex LLC", "[Subscription Period]", "Access and Use."]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain("<span");
    expect(text).not.toContain("\\[");
    expect(pages.findIndex((page) => page.includes("Access and Use."))).toBeGreaterThan(0);
  }, 30_000);
});
