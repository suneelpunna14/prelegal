import { marked } from "marked";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultNdaValues, fillCoverPage, formatDate, type NdaValues } from "./nda";
import { loadMutualNdaTemplates } from "./templates";

let template: string;

beforeAll(async () => {
  template = (await loadMutualNdaTemplates()).coverPage;
});

const filledValues: NdaValues = {
  purpose: "Exploring a joint go-to-market partnership.",
  effectiveDate: "2026-12-08",
  mndaTerm: "expires",
  mndaTermYears: 2,
  confidentialityTerm: "years",
  confidentialityYears: 3,
  governingLaw: "Delaware",
  jurisdiction: "New Castle, DE",
  modifications: "",
  party1: { name: "Jane Doe", title: "CEO", company: "Acme Inc", noticeAddress: "jane@acme.test" },
  party2: { name: "John Roe", title: "CTO", company: "Globex LLC", noticeAddress: "1 Main St, Springfield" },
};

describe("fillCoverPage", () => {
  it("fills every placeholder in the real template", () => {
    const filled = fillCoverPage(template, filledValues);

    expect(filled).toContain("Exploring a joint go\\-to\\-market partnership\\.");
    expect(filled).toContain("December 8, 2026");
    expect(filled).toContain("- [x] Expires 2 years from Effective Date.");
    expect(filled).toContain("- [ ] Continues until terminated");
    expect(filled).toContain("- [x] 3 years from Effective Date, but in the case of trade secrets");
    expect(filled).toContain("- [ ] In perpetuity.");
    expect(filled).toContain("Governing Law: Delaware");
    expect(filled).toContain("Jurisdiction: New Castle, DE");
    expect(filled).toContain("| Print Name | Jane Doe | John Roe |");
    expect(filled).toContain("| Company | Acme Inc | Globex LLC |");
    expect(filled).not.toMatch(/\[(Today|Fill in|Evaluating|1 year)/);
  });

  it("checks the alternative term options", () => {
    const filled = fillCoverPage(template, {
      ...filledValues,
      mndaTerm: "until-terminated",
      confidentialityTerm: "perpetual",
    });

    expect(filled).toContain("- [ ] Expires 2 years from Effective Date.");
    expect(filled).toContain("- [x] Continues until terminated");
    expect(filled).toContain("- [ ] 3 years from Effective Date");
    expect(filled).toContain("- [x] In perpetuity.");
  });

  it("uses singular 'year' for a one-year term", () => {
    const filled = fillCoverPage(template, { ...filledValues, mndaTermYears: 1 });
    expect(filled).toContain("Expires 1 year from Effective Date.");
  });

  it("keeps the template placeholders for fields left blank", () => {
    const filled = fillCoverPage(template, defaultNdaValues);

    expect(filled).toContain("[Today’s date]");
    expect(filled).toContain("Governing Law: [Fill in state]");
    expect(filled).toContain("[Fill in city or county and state");
    expect(filled).toContain("### MNDA Modifications\nNone.");
  });

  it("lists each modification as its own paragraph", () => {
    const filled = fillCoverPage(template, { ...filledValues, modifications: "First change\n\n Second change " });
    expect(filled).toContain("First change\n\nSecond change");
  });

  it("escapes user input so it cannot inject HTML or break the table", () => {
    const filled = fillCoverPage(template, {
      ...filledValues,
      purpose: '<img src=x onerror="alert(1)"> **bold**',
      party1: { ...filledValues.party1, company: "Pipe | Co\nLtd" },
    });
    const html = marked.parse(filled, { async: false });

    expect(html).not.toContain("<img");
    expect(html).not.toContain("<strong>bold</strong>");
    expect(html).toContain("&lt;img");
    expect(html).toContain(">Pipe | Co Ltd</td>");
  });

  it("does not re-scan user input that contains template text", () => {
    const filled = fillCoverPage(template, {
      ...filledValues,
      purpose: "List any modifications to the MNDA",
      governingLaw: "Expires [1 year(s)] from Effective Date.",
    });

    expect(filled).toContain("List any modifications to the MNDA\n\n### Effective Date");
    expect(filled).toContain("### MNDA Modifications\nNone.");
  });

  it("throws when the template no longer contains an expected placeholder", () => {
    expect(() => fillCoverPage("# An unrelated document", filledValues)).toThrow(/template changed/);
  });
});

describe("formatDate", () => {
  it("formats ISO dates without time zone drift", () => {
    expect(formatDate("2026-01-01")).toBe("January 1, 2026");
    expect(formatDate("2026-12-31")).toBe("December 31, 2026");
  });
});
