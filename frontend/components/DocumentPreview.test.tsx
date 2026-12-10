// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultNdaValues, fillCoverPage } from "@/lib/nda";
import { loadMutualNdaTemplates } from "@/lib/templates";
import { NdaPreview } from "./NdaPreview";

let coverPage: string;
let standardTerms: string;

beforeAll(async () => {
  ({ coverPage, standardTerms } = await loadMutualNdaTemplates());
});

describe("NdaPreview", () => {
  it("renders the cover page and the standard terms", () => {
    render(<NdaPreview coverPage={fillCoverPage(coverPage, defaultNdaValues)} standardTerms={standardTerms} />);

    expect(screen.getByRole("heading", { level: 1, name: "Mutual Non-Disclosure Agreement" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Purpose" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(document.querySelector("hr.nda-page-break")).not.toBeNull();
    expect(document.body.textContent).toContain("Standard Terms");
  });

  it("shows the checked term options as checked checkboxes", () => {
    render(<NdaPreview coverPage={fillCoverPage(coverPage, { ...defaultNdaValues, mndaTerm: "until-terminated" })} standardTerms="" />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([false, true, true, false]);
  });

  it("shows user input as text, never as HTML", () => {
    const filled = fillCoverPage(coverPage, {
      ...defaultNdaValues,
      purpose: '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>',
      party1: { name: "<b>Jane</b>", title: "", company: "", noticeAddress: "" },
    });
    render(<NdaPreview coverPage={filled} standardTerms="" />);

    expect(document.querySelector("article img, article script, article b")).toBeNull();
    expect(document.body.textContent).toContain('<img src=x onerror="window.__xss=1">');
    expect(screen.getByRole("cell", { name: "<b>Jane</b>" })).toBeInTheDocument();
  });

  it("links to the Common Paper standard terms", () => {
    render(<NdaPreview coverPage={fillCoverPage(coverPage, defaultNdaValues)} standardTerms="" />);
    expect(screen.getByRole("link", { name: "commonpaper.com/standards/mutual-nda/1.0" })).toHaveAttribute(
      "href",
      "https://commonpaper.com/standards/mutual-nda/1.0",
    );
  });
});
