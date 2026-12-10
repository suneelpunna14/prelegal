import { beforeAll, describe, expect, it } from "vitest";
import { loadTemplate } from "@/test/templates";
import { NO_UPDATES } from "@/test/turns";
import type { DocumentTemplate } from "./documents";
import { applyUpdates, coverPageOf, missingOf, pdfFileName, startDraft, textsOf, withTodaysDate } from "./drafts";
import { defaultNdaValues } from "./nda";

let nda: DocumentTemplate;
let pilot: DocumentTemplate;

beforeAll(async () => {
  nda = await loadTemplate("mutual-nda");
  pilot = await loadTemplate("pilot-agreement");
});

describe("drafts of the Mutual NDA", () => {
  it("start from the NDA defaults and use its cover page template", () => {
    const draft = withTodaysDate(startDraft(nda), "2026-12-08");
    expect(draft).toMatchObject({ kind: "nda", values: { ...defaultNdaValues, effectiveDate: "2026-12-08" } });
    expect(coverPageOf(draft)).toMatch(/^# Mutual Non-Disclosure Agreement/);
    expect(coverPageOf(draft)).toContain("December 8, 2026");
    expect(pdfFileName(draft)).toBe("Mutual-Non-Disclosure-Agreement.pdf");
  });

  it("apply NDA updates and report what is missing with NDA labels", () => {
    const draft = applyUpdates(startDraft(nda), {
      ...NO_UPDATES,
      governingLaw: "Delaware",
      party1: { company: "Acme Inc", name: null, title: null, noticeAddress: null },
    });
    expect(draft.values).toMatchObject({ governingLaw: "Delaware", party1: { company: "Acme Inc" } });
    expect(missingOf(withTodaysDate(draft, "2026-12-08"))).toEqual([
      "jurisdiction",
      "Party 1 signer's name",
      "Party 1 notice address",
      "Party 2 company",
      "Party 2 signer's name",
      "Party 2 notice address",
    ]);
    expect(textsOf(draft)).toContain("Acme Inc");
  });

  it("keep a date the assistant set", () => {
    const draft = applyUpdates(startDraft(nda), { ...NO_UPDATES, effectiveDate: "2027-03-01" });
    expect(withTodaysDate(draft, "2026-12-08").values).toMatchObject({ effectiveDate: "2027-03-01" });
  });
});

describe("drafts of a field-list document", () => {
  it("start blank and use a generated cover page", () => {
    const draft = withTodaysDate(startDraft(pilot), "2026-12-08");
    expect(draft.kind).toBe("fields");
    expect(draft.values).toMatchObject({ effectiveDate: "2026-12-08", "customer.company": "" });
    expect(coverPageOf(draft)).toMatch(/^# Pilot Agreement\n\n## Cover Page/);
    expect(coverPageOf(draft)).toContain("December 8, 2026");
    expect(pdfFileName(draft)).toBe("Pilot-Agreement.pdf");
  });

  it("apply field updates and report what is missing", () => {
    const draft = applyUpdates(startDraft(pilot), { "customer.company": "Acme Inc", pilotPeriod: "90 days" });
    expect(draft.values).toMatchObject({ "customer.company": "Acme Inc", pilotPeriod: "90 days" });
    const missing = missingOf(withTodaysDate(draft, "2026-12-08"));
    expect(missing).toContain("Customer signer's name");
    expect(missing).not.toContain("Pilot Period");
    expect(missing).not.toContain("Effective Date");
    expect(textsOf(draft)).toContain("90 days");
  });

  it("ignore null updates", () => {
    const draft = startDraft(pilot);
    expect(applyUpdates(draft, null)).toBe(draft);
  });
});
