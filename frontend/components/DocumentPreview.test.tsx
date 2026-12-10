// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultNdaValues, fillCoverPage } from "@/lib/nda";
import { emptyFieldValues, generateCoverPage } from "@/lib/documents";
import { loadNdaTemplates, loadTemplate } from "@/test/templates";
import { DocumentPreview } from "./DocumentPreview";

let coverPage: string;
let standardTerms: string;

beforeAll(async () => {
  ({ coverPage, standardTerms } = await loadNdaTemplates());
});

describe("DocumentPreview", () => {
  it("renders the cover page and the standard terms", () => {
    render(<DocumentPreview coverPage={fillCoverPage(coverPage, defaultNdaValues)} standardTerms={standardTerms} />);

    expect(screen.getByRole("heading", { level: 1, name: "Mutual Non-Disclosure Agreement" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Purpose" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(document.querySelector("hr.document-page-break")).not.toBeNull();
    expect(document.body.textContent).toContain("Standard Terms");
  });

  it("shows the checked term options as checked checkboxes", () => {
    render(<DocumentPreview coverPage={fillCoverPage(coverPage, { ...defaultNdaValues, mndaTerm: "until-terminated" })} standardTerms="" />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([false, true, true, false]);
  });

  it("shows user input as text, never as HTML", () => {
    const filled = fillCoverPage(coverPage, {
      ...defaultNdaValues,
      purpose: '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>',
      party1: { name: "<b>Jane</b>", title: "", company: "", noticeAddress: "" },
    });
    render(<DocumentPreview coverPage={filled} standardTerms="" />);

    expect(document.querySelector("article img, article script, article b")).toBeNull();
    expect(document.body.textContent).toContain('<img src=x onerror="window.__xss=1">');
    expect(screen.getByRole("cell", { name: "<b>Jane</b>" })).toBeInTheDocument();
  });

  it("links to the Common Paper standard terms", () => {
    render(<DocumentPreview coverPage={fillCoverPage(coverPage, defaultNdaValues)} standardTerms="" />);
    expect(screen.getByRole("link", { name: "commonpaper.com/standards/mutual-nda/1.0" })).toHaveAttribute(
      "href",
      "https://commonpaper.com/standards/mutual-nda/1.0",
    );
  });

  it("renders a generated cover page and the template's numbered sections without code blocks", async () => {
    const dpa = await loadTemplate("data-processing-agreement");
    render(<DocumentPreview coverPage={generateCoverPage(dpa.definition, emptyFieldValues(dpa.definition))} standardTerms={dpa.standardTerms} />);

    expect(screen.getAllByRole("heading", { level: 1, name: "Data Processing Agreement" })).toHaveLength(2);
    expect(screen.getByRole("heading", { level: 2, name: "Cover Page" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Governing Member State" })).toBeInTheDocument();
    expect(document.querySelector("article pre, article code")).toBeNull();
    expect(document.querySelector("article .keyterms_link")).not.toBeNull();
  });
});
