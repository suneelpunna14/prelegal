// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMutualNdaTemplates } from "@/lib/templates";
import { NdaCreator } from "./NdaCreator";

// The real PDF renderer is covered by NdaPdf.test.tsx; here we only check how the
// creator drives it, so both on-demand imports are replaced with spies.
const toBlob = vi.fn<() => Promise<Blob>>();
const pdf = vi.fn<(element: unknown) => { toBlob: typeof toBlob }>(() => ({ toBlob }));
vi.mock("@react-pdf/renderer", () => ({ pdf: (element: unknown) => pdf(element) }));
const registerNdaFonts = vi.fn();
vi.mock("./NdaPdf", () => ({ NdaPdf: (props: object) => props, registerNdaFonts: (dir: string) => registerNdaFonts(dir) }));

let coverPage: string;
let standardTerms: string;

beforeAll(async () => {
  ({ coverPage, standardTerms } = await loadMutualNdaTemplates());
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 8, 10, 30)); // December 8, 2026, local time
  toBlob.mockReset();
  pdf.mockClear();
  registerNdaFonts.mockClear();
  URL.createObjectURL = vi.fn(() => "blob:nda");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderCreator() {
  render(<NdaCreator coverPageTemplate={coverPage} standardTerms={standardTerms} />);
  return { preview: () => document.querySelector("article.nda-document") as HTMLElement };
}

const party = (title: string) => within(screen.getByRole("group", { name: title }));
const effectiveDate = () => screen.getByLabelText(/effective date/i);
const downloadButton = () => screen.getByRole("button", { name: "Download PDF" });
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

/** Fills every required field (Purpose already has a default). */
function fillRequired() {
  change(screen.getByRole("textbox", { name: /governing law/i }), "Delaware");
  change(screen.getByRole("textbox", { name: /jurisdiction/i }), "New Castle, DE");
  for (const [title, company, name, address] of [
    ["Party 1", "Acme Inc", "Jane Doe", "jane@acme.test"],
    ["Party 2", "Globex LLC", "John Roe", "john@globex.test"],
  ]) {
    change(party(title).getByRole("textbox", { name: "Company" }), company);
    change(party(title).getByRole("textbox", { name: "Print name" }), name);
    change(party(title).getByRole("textbox", { name: "Notice address" }), address);
  }
}

/** Makes link clicks record instead of navigating, and returns the spy. */
const stubLinkClicks = () => vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

describe("NdaCreator: effective date", () => {
  it("defaults to today's local date", () => {
    const { preview } = renderCreator();
    expect(effectiveDate()).toHaveValue("2026-12-08");
    expect(preview()).toHaveTextContent("December 8, 2026");
  });

  it("uses the local date late in the evening, not the UTC date", () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    renderCreator();
    expect(effectiveDate()).toHaveValue("2026-12-31");
  });

  it("rolls the default over to the new day after midnight", () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59));
    const { preview } = renderCreator();
    expect(effectiveDate()).toHaveValue("2026-12-08");

    vi.setSystemTime(new Date(2026, 11, 9, 0, 1));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(effectiveDate()).toHaveValue("2026-12-09");
    expect(preview()).toHaveTextContent("December 9, 2026");
  });

  it("keeps a date the user picked when the day changes", () => {
    renderCreator();
    change(effectiveDate(), "2027-03-01");
    vi.setSystemTime(new Date(2026, 11, 9, 9, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(effectiveDate()).toHaveValue("2027-03-01");
  });

  it("can be cleared, showing the placeholder instead of refilling today", () => {
    const { preview } = renderCreator();
    change(effectiveDate(), "");

    expect(effectiveDate()).toHaveValue("");
    expect(preview()).toHaveTextContent("Effective Date [Today’s date]");
    expect(preview()).not.toHaveTextContent("December 8, 2026");
  });

  it("never shows 'Invalid Date' for a malformed date", () => {
    const { preview } = renderCreator();
    // Chrome's date input yields this when a 6-digit year is typed.
    fireEvent.change(effectiveDate(), { target: { value: "202612-05-05" } });
    expect(preview()).not.toHaveTextContent("Invalid Date");
  });
});

describe("NdaCreator: live preview", () => {
  it("updates as the form changes", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();

    change(screen.getByRole("textbox", { name: /governing law/i }), "Delaware");
    change(party("Party 1").getByRole("textbox", { name: "Company" }), "Acme Inc");
    await user.click(screen.getByRole("radio", { name: /in perpetuity/i }));
    await user.selectOptions(screen.getByRole("combobox", { name: "MNDA term in years" }), "3");

    expect(preview()).toHaveTextContent("Governing Law: Delaware");
    expect(within(preview()).getByRole("cell", { name: "Acme Inc" })).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Expires 3 years from Effective Date.");
    const boxes = within(preview()).getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false, false, true]);
  });
});

describe("NdaCreator: validation", () => {
  it("shows no errors before the first download attempt", () => {
    renderCreator();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
  });

  it("blocks the download of an incomplete agreement and explains why", async () => {
    const user = userEvent.setup();
    const click = stubLinkClicks();
    renderCreator();

    await user.click(downloadButton());

    expect(screen.getByRole("alert")).toHaveTextContent("Complete 8 required fields before downloading the PDF.");
    expect(pdf).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    const law = screen.getByRole("textbox", { name: /governing law/i });
    expect(law).toHaveAttribute("aria-invalid", "true");
    expect(law).toHaveAccessibleDescription("Enter the state whose laws govern the MNDA.");
    expect(party("Party 2").getByRole("textbox", { name: "Notice address" })).toHaveAccessibleDescription(
      "Enter Party 2's notice address.",
    );
    // Optional fields are never flagged.
    expect(party("Party 1").getByRole("textbox", { name: "Title" })).not.toHaveAttribute("aria-invalid");
  });

  it("moves focus to the first invalid field", async () => {
    const user = userEvent.setup();
    renderCreator();
    change(screen.getByRole("textbox", { name: /purpose/i }), "");

    await user.click(downloadButton());
    await waitFor(() => expect(screen.getByRole("textbox", { name: /purpose/i })).toHaveFocus());
  });

  it("updates the errors live as fields are fixed, then allows the download", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"]));
    const click = stubLinkClicks();
    renderCreator();

    await user.click(downloadButton());
    change(screen.getByRole("textbox", { name: /governing law/i }), "Delaware");
    expect(screen.getByRole("alert")).toHaveTextContent("Complete 7 required fields");
    expect(screen.getByRole("textbox", { name: /governing law/i })).not.toHaveAttribute("aria-invalid");

    fillRequired();
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(downloadButton());
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  });

  it("requires an effective date once the user clears it", async () => {
    const user = userEvent.setup();
    renderCreator();
    fillRequired();
    change(effectiveDate(), "");

    await user.click(downloadButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Complete 1 required field before downloading the PDF.");
    expect(effectiveDate()).toHaveAccessibleDescription("Enter the effective date.");
    expect(pdf).not.toHaveBeenCalled();
  });

  it("rejects an invalid effective date", async () => {
    const user = userEvent.setup();
    renderCreator();
    fillRequired();
    fireEvent.change(effectiveDate(), { target: { value: "202612-05-05" } });

    await user.click(downloadButton());
    expect(effectiveDate()).toHaveAccessibleDescription("Enter a valid date between 1900 and 2199.");
    expect(pdf).not.toHaveBeenCalled();
  });
});

describe("NdaCreator: unsupported characters", () => {
  it("warns about characters the PDF font cannot draw", () => {
    renderCreator();
    expect(screen.queryByRole("status")).toBeNull();

    change(party("Party 2").getByRole("textbox", { name: "Company" }), "株式会社 Test");
    expect(screen.getByRole("status")).toHaveTextContent("they will print as empty boxes: 株 式 会 社");
  });

  it("does not warn for Polish, Cyrillic or Greek text", () => {
    renderCreator();
    change(party("Party 1").getByRole("textbox", { name: "Print name" }), "Łukasz Żółć");
    change(party("Party 2").getByRole("textbox", { name: "Print name" }), "Иван Петров");
    change(screen.getByRole("textbox", { name: /jurisdiction/i }), "Αθήνα");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("NdaCreator: download", () => {
  it("downloads Mutual-NDA.pdf with the current values and the embedded font", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Mutual-NDA.pdf");
      expect(this.href).toBe("blob:nda");
    });
    renderCreator();
    fillRequired();

    await user.click(downloadButton());

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(registerNdaFonts).toHaveBeenCalledWith("/fonts");
    const props = (pdf.mock.calls[0][0] as { props: { coverPage: string; standardTerms: string } }).props;
    expect(props.coverPage).toContain("Governing Law: Delaware");
    expect(props.coverPage).toContain("December 8, 2026");
    expect(props.coverPage).toContain("| Company | Acme Inc | Globex LLC |");
    expect(props.standardTerms).toBe(standardTerms);
    expect(downloadButton()).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("disables the button while the PDF is being generated", async () => {
    const user = userEvent.setup();
    let finish!: (blob: Blob) => void;
    toBlob.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    stubLinkClicks();
    renderCreator();
    fillRequired();

    await user.click(downloadButton());
    const busy = await screen.findByRole("button", { name: "Preparing PDF…" });
    expect(busy).toBeDisabled();

    await act(async () => finish(new Blob(["%PDF-"])));
    expect(await screen.findByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("shows an error and re-enables the button when generation fails", async () => {
    const user = userEvent.setup();
    toBlob.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderCreator();
    fillRequired();

    await user.click(downloadButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not generate the PDF. Please try again.");
    expect(downloadButton()).toBeEnabled();
  });

  it("clears a previous error when the download is retried successfully", async () => {
    const user = userEvent.setup();
    toBlob.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(new Blob(["%PDF-"]));
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubLinkClicks();
    renderCreator();
    fillRequired();

    await user.click(downloadButton());
    await screen.findByRole("alert");
    await user.click(downloadButton());

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
