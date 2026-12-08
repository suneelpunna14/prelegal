import { marked } from "marked";
import { beforeAll, describe, expect, it } from "vitest";
import {
  defaultNdaValues,
  fillCoverPage,
  formatDate,
  isValidIsoDate,
  unsupportedPdfCharacters,
  validateNda,
  type NdaValues,
} from "./nda";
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

describe("fillCoverPage: terms", () => {
  const YEARS = Array.from({ length: 10 }, (_, i) => i + 1);

  it.each(YEARS)("writes an MNDA term of %i year(s) with correct pluralisation", (n) => {
    const filled = fillCoverPage(template, { ...filledValues, mndaTermYears: n });
    expect(filled).toContain(`- [x] Expires ${n} ${n === 1 ? "year" : "years"} from Effective Date.`);
  });

  it.each(YEARS)("writes a confidentiality term of %i year(s) with correct pluralisation", (n) => {
    const filled = fillCoverPage(template, { ...filledValues, confidentialityYears: n });
    expect(filled).toContain(`- [x] ${n} ${n === 1 ? "year" : "years"} from Effective Date, but in the case of trade secrets`);
  });

  it("keeps the chosen year counts in the text of unchecked options", () => {
    const filled = fillCoverPage(template, {
      ...filledValues,
      mndaTerm: "until-terminated",
      mndaTermYears: 5,
      confidentialityTerm: "perpetual",
      confidentialityYears: 7,
    });
    expect(filled).toContain("- [ ] Expires 5 years from Effective Date.");
    expect(filled).toContain("- [ ] 7 years from Effective Date");
  });

  it("checks exactly one option in each term group", () => {
    for (const mndaTerm of ["expires", "until-terminated"] as const) {
      for (const confidentialityTerm of ["years", "perpetual"] as const) {
        const filled = fillCoverPage(template, { ...filledValues, mndaTerm, confidentialityTerm });
        expect(filled.match(/^- \[x\]/gm)).toHaveLength(2);
        expect(filled.match(/^- \[ \]/gm)).toHaveLength(2);
      }
    }
  });
});

describe("fillCoverPage: parties and signature block", () => {
  it("fills every party row for both parties", () => {
    const filled = fillCoverPage(template, filledValues);
    expect(filled).toContain("| Title | CEO | CTO |");
    expect(filled).toContain(
      "| Notice Address <label>Use either email or postal address</label> | jane@acme\\.test | 1 Main St, Springfield |",
    );
  });

  it("leaves the Signature and Date rows blank for wet or e-signature", () => {
    const filled = fillCoverPage(template, filledValues);
    expect(filled).toContain("| Signature | | |");
    expect(filled).toContain("| Date | | |");
  });

  it("renders a three-column signature table even when a party is blank", () => {
    const filled = fillCoverPage(template, { ...filledValues, party2: { name: "", title: "", company: "", noticeAddress: "" } });
    const html = marked.parse(filled, { async: false });
    const rows = html.match(/<tr>[\s\S]*?<\/tr>/g) ?? [];

    expect(rows).toHaveLength(7); // header + Signature, Print Name, Title, Company, Notice Address, Date
    for (const row of rows) expect(row.match(/<t[hd]/g)).toHaveLength(3);
    expect(filled).toContain("| Print Name | Jane Doe |  |");
  });

  it("keeps non-ASCII names and addresses intact", () => {
    const filled = fillCoverPage(template, {
      ...filledValues,
      party1: { name: "Łukasz Żółć", title: "Prezes", company: "Spółka z o.o.", noticeAddress: "ul. Długa 1, Kraków" },
      party2: { name: "山田太郎", title: "代表取締役", company: "株式会社テスト", noticeAddress: "東京都千代田区" },
    });
    expect(filled).toContain("| Print Name | Łukasz Żółć | 山田太郎 |");
    expect(filled).toContain("| Company | Spółka z o\\.o\\. | 株式会社テスト |");
  });
});

describe("fillCoverPage: blank and whitespace input", () => {
  it("treats whitespace-only fields as blank", () => {
    const filled = fillCoverPage(template, {
      ...filledValues,
      purpose: "   \n\t ",
      governingLaw: "  ",
      jurisdiction: "\n",
      modifications: " \n \r\n ",
    });
    expect(filled).toContain("[Evaluating whether to enter into a business relationship with the other party.]");
    expect(filled).toContain("Governing Law: [Fill in state]");
    expect(filled).toContain("Jurisdiction: [Fill in city or county and state");
    expect(filled).toContain("### MNDA Modifications\nNone.");
  });

  it("collapses line breaks in single-line fields", () => {
    const filled = fillCoverPage(template, { ...filledValues, governingLaw: "New\r\nYork" });
    expect(filled).toContain("Governing Law: New York");
  });

  it("splits Windows line endings in modifications into paragraphs", () => {
    const filled = fillCoverPage(template, { ...filledValues, modifications: "Section 3 is deleted.\r\nSection 5 is amended." });
    expect(filled).toContain("### MNDA Modifications\nSection 3 is deleted\\.\n\nSection 5 is amended\\.");
  });

  it("does not modify the template it is given", () => {
    const copy = String(template);
    fillCoverPage(template, filledValues);
    expect(template).toBe(copy);
  });
});

describe("fillCoverPage: Markdown injection", () => {
  const render = (values: Partial<NdaValues>) =>
    marked.parse(fillCoverPage(template, { ...filledValues, ...values }), { async: false });

  it("does not let user input create links", () => {
    const html = render({ purpose: "[click me](javascript:alert(1)) <https://evil.test> https://evil.test" });
    expect(html).not.toMatch(/href="javascript:/);
    expect(html).not.toContain('href="https://evil.test"');
  });

  it("does not let user input create headings, lists, quotes or code", () => {
    const html = render({
      governingLaw: "# Heading",
      jurisdiction: "> quoted",
      modifications: "1. first\n- bullet\n```\ncode\n```\n---",
    });
    expect(html).not.toMatch(/<h1>Heading/);
    expect(html).not.toContain("<blockquote>");
    expect(html).not.toContain("<code>");
    expect(html).not.toMatch(/<hr>/);
    expect(html).not.toContain("<li>first");
    expect(html).not.toContain("<li>bullet");
    expect(html).toContain("# Heading");
    expect(html).toContain("1. first");
  });

  it("does not let user input add emphasis, images or HTML", () => {
    const html = render({
      party1: { ...filledValues.party1, name: "*Jane* _Doe_ ~~x~~ ![img](x.png) <b>bold</b> &amp;" },
    });
    const cell = html.match(/<td[^>]*>Print Name<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/)![1];
    expect(cell).toBe("*Jane* _Doe_ ~~x~~ ![img](x.png) &lt;b&gt;bold&lt;/b&gt; &amp;amp;");
  });
});

describe("formatDate", () => {
  it("formats ISO dates without time zone drift", () => {
    expect(formatDate("2026-01-01")).toBe("January 1, 2026");
    expect(formatDate("2026-12-31")).toBe("December 31, 2026");
  });

  it("handles leap days and single-digit days", () => {
    expect(formatDate("2028-02-29")).toBe("February 29, 2028");
    expect(formatDate("2026-03-05")).toBe("March 5, 2026");
  });

  it("returns an empty string instead of 'Invalid Date' for bad input", () => {
    for (const bad of ["", "202612-05-05", "10001-12-08", "2026-02-30", "2026-13-01", "not a date"]) {
      expect(formatDate(bad)).toBe("");
    }
  });
});

describe("isValidIsoDate", () => {
  it("accepts real dates within the supported years", () => {
    for (const ok of ["1900-01-01", "2026-12-08", "2028-02-29", "2199-12-31"]) expect(isValidIsoDate(ok)).toBe(true);
  });

  it("rejects malformed, impossible and out-of-range dates", () => {
    for (const bad of [
      "",
      "2026-1-1",
      "202612-05-05", // what Chrome's date input produces when a long year is typed
      "10001-12-08",
      "0001-01-01",
      "1899-12-31",
      "2200-01-01",
      "2026-02-29", // not a leap year
      "2026-02-30",
      "2026-04-31",
      "2026-00-10",
      "2026-12-08T00:00",
    ]) {
      expect(isValidIsoDate(bad), bad).toBe(false);
    }
  });
});

describe("fillCoverPage: invalid effective date", () => {
  it("keeps the placeholder rather than printing 'Invalid Date'", () => {
    const filled = fillCoverPage(template, { ...filledValues, effectiveDate: "202612-05-05" });
    expect(filled).not.toContain("Invalid Date");
    expect(filled).toContain("### Effective Date\n[Today’s date]");
  });
});

describe("validateNda", () => {
  it("accepts a complete agreement", () => {
    expect(validateNda(filledValues)).toEqual({});
  });

  it("allows the optional fields to be blank", () => {
    const values = {
      ...filledValues,
      modifications: "",
      party1: { ...filledValues.party1, title: "" },
      party2: { ...filledValues.party2, title: "" },
    };
    expect(validateNda(values)).toEqual({});
  });

  it("reports every missing required field of the default form", () => {
    expect(Object.keys(validateNda(defaultNdaValues)).sort()).toEqual(
      [
        "effectiveDate",
        "governingLaw",
        "jurisdiction",
        "party1.company",
        "party1.name",
        "party1.noticeAddress",
        "party2.company",
        "party2.name",
        "party2.noticeAddress",
      ].sort(),
    );
  });

  it("treats whitespace-only values as missing", () => {
    const errors = validateNda({ ...filledValues, purpose: "  \n ", governingLaw: "\t", party2: { ...filledValues.party2, company: " " } });
    expect(errors).toEqual({
      purpose: "Enter the purpose of the MNDA.",
      governingLaw: "Enter the state whose laws govern the MNDA.",
      "party2.company": "Enter Party 2's company.",
    });
  });

  it("distinguishes a missing date from an invalid one", () => {
    expect(validateNda({ ...filledValues, effectiveDate: "" }).effectiveDate).toBe("Enter the effective date.");
    expect(validateNda({ ...filledValues, effectiveDate: "202612-05-05" }).effectiveDate).toBe(
      "Enter a valid date between 1900 and 2199.",
    );
  });
});

describe("unsupportedPdfCharacters", () => {
  it("accepts Latin, accented, Polish, Vietnamese, Greek and Cyrillic text and common symbols", () => {
    expect(
      unsupportedPdfCharacters({
        ...filledValues,
        purpose: "Québec — “curly” ‘quotes’ € £ ¥ § © ® ™ № … • ½ ±\nnew line\ttab",
        governingLaw: "Łukasz Żółć Nguyễn Văn Đức",
        jurisdiction: "Ελληνική Иван Петров Київ",
      }),
    ).toEqual([]);
  });

  it("lists each unsupported character once, in order of appearance", () => {
    expect(
      unsupportedPdfCharacters({
        ...filledValues,
        party1: { ...filledValues.party1, company: "株式会社テスト ✓" },
        party2: { ...filledValues.party2, name: "שלום 株" },
      }),
    ).toEqual(["株", "式", "会", "社", "テ", "ス", "ト", "✓", "ש", "ל", "ו", "ם"]);
  });

  it("checks emoji as whole characters", () => {
    expect(unsupportedPdfCharacters({ ...filledValues, purpose: "Deal 🤝" })).toEqual(["🤝"]);
  });
});
