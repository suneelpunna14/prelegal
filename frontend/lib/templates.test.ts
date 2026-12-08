import { describe, expect, it } from "vitest";
import { loadMutualNdaTemplates } from "./templates";

describe("loadMutualNdaTemplates", () => {
  it("loads both Mutual NDA templates from the shared templates directory", async () => {
    const { coverPage, standardTerms } = await loadMutualNdaTemplates();

    expect(coverPage).toMatch(/^# Mutual Non-Disclosure Agreement/);
    expect(standardTerms.length).toBeGreaterThan(5_000);
    expect(standardTerms).toContain("Confidential Information");
  });

  it("normalises line endings to \\n", async () => {
    const { coverPage, standardTerms } = await loadMutualNdaTemplates();
    expect(coverPage).not.toContain("\r");
    expect(standardTerms).not.toContain("\r");
  });

  it("still contains the placeholders the form fills", async () => {
    const { coverPage } = await loadMutualNdaTemplates();
    for (const placeholder of [
      "[Evaluating whether to enter into a business relationship with the other party.]",
      "[Today’s date]",
      "[Fill in state]",
      "List any modifications to the MNDA",
      "- [x]     Expires [1 year(s)] from Effective Date.",
      "| Print Name | |",
    ]) {
      expect(coverPage).toContain(placeholder);
    }
  });
});
