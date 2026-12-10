import { beforeAll, describe, expect, it } from "vitest";
import { loadTemplate } from "@/test/templates";
import {
  allFields,
  applyFieldUpdates,
  emptyFieldValues,
  generateCoverPage,
  MAX_LONG_TEXT,
  MAX_TEXT,
  missingFields,
  withToday,
  type DocumentDefinition,
  type FieldValues,
} from "./documents";
import { markdown } from "./markdown";

let csa: DocumentDefinition;

beforeAll(async () => {
  csa = (await loadTemplate("cloud-service-agreement")).definition;
});

const complete = (): FieldValues => ({
  ...emptyFieldValues(csa),
  "customer.company": "Acme Inc",
  "customer.name": "Jane Doe",
  "customer.title": "CEO",
  "customer.noticeAddress": "jane@acme.test",
  "provider.company": "Globex LLC",
  "provider.name": "John Roe",
  "provider.noticeAddress": "1 Main St, Springfield",
  effectiveDate: "2027-01-15",
  cloudService: "Globex Analytics",
  subscriptionPeriod: "1 year",
  fees: "$12,000 per year\nInvoiced annually in advance",
  generalCapAmount: "Fees paid in the prior 12 months",
  governingLaw: "Delaware",
  chosenCourts: "New Castle County, Delaware",
});

describe("allFields", () => {
  it("lists both parties' details, then the document's own fields", () => {
    const fields = allFields(csa);
    expect(fields.slice(0, 5).map((f) => f.key)).toEqual([
      "customer.company",
      "customer.name",
      "customer.title",
      "customer.noticeAddress",
      "provider.company",
    ]);
    expect(fields[2]).toMatchObject({ label: "Customer signer's title", required: false });
    expect(fields[8].key).toBe("effectiveDate");
  });
});

describe("withToday and missingFields", () => {
  it("fills blank dates that follow today, and keeps one that is set", () => {
    expect(withToday(csa, emptyFieldValues(csa), "2026-12-08").effectiveDate).toBe("2026-12-08");
    expect(withToday(csa, { ...emptyFieldValues(csa), effectiveDate: "2027-01-15" }, "2026-12-08").effectiveDate).toBe("2027-01-15");
  });

  it("lists the blank required fields by label, in order", () => {
    const missing = missingFields(csa, withToday(csa, emptyFieldValues(csa), "2026-12-08"));
    expect(missing).toEqual([
      "Customer company name",
      "Customer signer's name",
      "Customer notice address",
      "Provider company name",
      "Provider signer's name",
      "Provider notice address",
      "Cloud Service",
      "Subscription Period",
      "Fees",
      "General Cap Amount",
      "Governing Law",
      "Chosen Courts",
    ]);
    expect(missingFields(csa, complete())).toEqual([]);
    expect(missingFields(csa, { ...complete(), fees: "   " })).toEqual(["Fees"]);
  });
});

describe("applyFieldUpdates", () => {
  const empty = () => emptyFieldValues(csa);

  it("sets and clears the given fields and leaves the rest", () => {
    const start = { ...empty(), governingLaw: "Delaware", fees: "$1" };
    const next = applyFieldUpdates(csa, start, { "customer.company": "Acme Inc", fees: "" });
    expect(next).toEqual({ ...start, "customer.company": "Acme Inc", fees: "" });
    expect(start.fees).toBe("$1"); // not mutated
  });

  it("ignores unknown keys, wrong types, over-long text and invalid dates", () => {
    const next = applyFieldUpdates(csa, empty(), {
      nope: "x",
      governingLaw: 5,
      "customer.name": null,
      chosenCourts: "x".repeat(MAX_TEXT + 1),
      fees: "y".repeat(MAX_LONG_TEXT),
      effectiveDate: "2027-02-30",
    });
    expect(next).toEqual({ ...empty(), fees: "y".repeat(MAX_LONG_TEXT) });
    expect("nope" in next).toBe(false);
  });

  it("accepts a valid date", () => {
    expect(applyFieldUpdates(csa, empty(), { effectiveDate: "2027-01-15" }).effectiveDate).toBe("2027-01-15");
  });

  it.each([null, "x", 3])("ignores updates that are not an object (%s)", (updates) => {
    expect(applyFieldUpdates(csa, empty(), updates)).toEqual(empty());
  });
});

describe("generateCoverPage", () => {
  it("lists the key terms and fills the signature table", () => {
    const page = generateCoverPage(csa, complete());
    expect(page).toMatch(/^# Cloud Service Agreement\n\n## Cover Page\n/);
    expect(page).toContain("### Effective Date\n\nJanuary 15, 2027");
    expect(page).toContain("### Fees\n\n$12,000 per year\n\nInvoiced annually in advance");
    expect(page).toContain("### Governing Law\n\nDelaware");
    expect(page).toContain("|| CUSTOMER | PROVIDER |");
    expect(page).toContain("| Print Name | Jane Doe | John Roe |");
    expect(page).toContain("| Company | Acme Inc | Globex LLC |");
    expect(page).toContain("| Signature |  |  |");
    expect(page).toContain("enter into this Cloud Service Agreement as of the Effective Date.");
    expect(page).toContain("[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)");
  });

  it("shows blank required fields as placeholders and blank optional ones as None", () => {
    const html = markdown.parse(generateCoverPage(csa, emptyFieldValues(csa)), { async: false });
    expect(html).toContain("<h3>Subscription Period</h3>\n<p>[Subscription Period]</p>");
    expect(html).toContain("<h3>Effective Date</h3>\n<p>[Effective Date]</p>");
    expect(html).toContain("<h3>Technical Support</h3>\n<p>None.</p>");
  });

  it("escapes user input so it shows as text", () => {
    const values = { ...complete(), fees: "<img src=x onerror=alert(1)>", "customer.company": "Pipe | Co" };
    const html = markdown.parse(generateCoverPage(csa, values), { async: false });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain('<td align="center">Pipe | Co</td>');
  });

  it("names the document's own start date in the signing line", async () => {
    const baa = (await loadTemplate("business-associate-agreement")).definition;
    expect(generateCoverPage(baa, emptyFieldValues(baa))).toContain("as of the BAA Effective Date.");
  });
});
