import { describe, expect, it } from "vitest";
import { MUTUAL_NDA } from "./documents";
import { loadDocumentTemplates } from "./templates";

describe("loadDocumentTemplates", () => {
  it("loads every document type with its templates", async () => {
    const templates = await loadDocumentTemplates();

    expect(templates).toHaveLength(11);
    for (const { definition, standardTerms } of templates) {
      expect(standardTerms.length, definition.id).toBeGreaterThan(1_000);
      expect(standardTerms, definition.id).toMatch(/^# /);
    }
    const ids = templates.map((t) => t.definition.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives only the Mutual NDA a cover page template", async () => {
    const templates = await loadDocumentTemplates();
    for (const { definition, coverPage } of templates) {
      if (definition.id === MUTUAL_NDA) expect(coverPage).toMatch(/^# Mutual Non-Disclosure Agreement/);
      else expect(coverPage, definition.id).toBeNull();
    }
  });

  it("gives every other document two parties and its fields", async () => {
    for (const { definition } of await loadDocumentTemplates()) {
      if (definition.id === MUTUAL_NDA) continue;
      expect(definition.parties, definition.id).toHaveLength(2);
      expect(definition.fields?.some((f) => f.required), definition.id).toBe(true);
    }
  });

  it("normalises line endings to \\n", async () => {
    for (const { coverPage, standardTerms } of await loadDocumentTemplates()) {
      expect(standardTerms).not.toContain("\r");
      expect(coverPage ?? "").not.toContain("\r");
    }
  });

  it("still contains the placeholders the NDA cover page fills", async () => {
    const nda = (await loadDocumentTemplates()).find((t) => t.definition.id === MUTUAL_NDA)!;
    for (const placeholder of [
      "[Evaluating whether to enter into a business relationship with the other party.]",
      "[Today’s date]",
      "[Fill in state]",
      "List any modifications to the MNDA",
      "- [x]     Expires [1 year(s)] from Effective Date.",
      "| Print Name | |",
    ]) {
      expect(nda.coverPage).toContain(placeholder);
    }
  });
});
