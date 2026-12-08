import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { defaultNdaValues, fillCoverPage } from "@/lib/nda";
import { loadMutualNdaTemplates } from "@/lib/templates";
import { NdaPdf } from "./NdaPdf";

describe("NdaPdf", () => {
  it("renders the filled-in templates to a PDF", async () => {
    const { coverPage, standardTerms } = await loadMutualNdaTemplates();
    const filled = fillCoverPage(coverPage, {
      ...defaultNdaValues,
      effectiveDate: "2026-12-08",
      governingLaw: "Delaware <& Co>",
      party1: { name: "Jane Doe", title: "CEO", company: "Acme", noticeAddress: "jane@acme.test" },
    });

    const buffer = await renderToBuffer(<NdaPdf coverPage={filled} standardTerms={standardTerms} />);

    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(5_000);
  }, 30_000);
});
