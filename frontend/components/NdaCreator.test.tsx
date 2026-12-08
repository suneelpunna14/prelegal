// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMutualNdaTemplates } from "@/lib/templates";
import { NdaCreator } from "./NdaCreator";

// The real PDF renderer is covered by NdaPdf.test.tsx; here we only check how the
// creator drives it, so both on-demand imports are replaced with spies.
const toBlob = vi.fn<() => Promise<Blob>>();
const pdf = vi.fn<(element: unknown) => { toBlob: typeof toBlob }>(() => ({ toBlob }));
vi.mock("@react-pdf/renderer", () => ({ pdf: (element: unknown) => pdf(element) }));
vi.mock("./NdaPdf", () => ({ NdaPdf: (props: object) => props }));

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
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderCreator() {
  render(<NdaCreator coverPageTemplate={coverPage} standardTerms={standardTerms} />);
  return { preview: () => document.querySelector("article.nda-document") as HTMLElement };
}

describe("NdaCreator", () => {
  it("defaults the effective date to today's local date", () => {
    const { preview } = renderCreator();
    expect(screen.getByLabelText(/effective date/i)).toHaveValue("2026-12-08");
    expect(preview()).toHaveTextContent("December 8, 2026");
  });

  it("uses the local date late in the evening, not the UTC date", () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    renderCreator();
    expect(screen.getByLabelText(/effective date/i)).toHaveValue("2026-12-31");
  });

  it("updates the preview live as the form changes", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();

    await user.type(screen.getByRole("textbox", { name: /governing law/i }), "Delaware");
    await user.type(within(screen.getByRole("group", { name: "Party 1" })).getByRole("textbox", { name: "Company" }), "Acme Inc");
    await user.click(screen.getByRole("radio", { name: /in perpetuity/i }));
    await user.selectOptions(screen.getByRole("combobox", { name: "MNDA term in years" }), "3");

    expect(preview()).toHaveTextContent("Governing Law: Delaware");
    expect(within(preview()).getByRole("cell", { name: "Acme Inc" })).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Expires 3 years from Effective Date.");
    const boxes = within(preview()).getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false, false, true]);
  });

  it("downloads the PDF as Mutual-NDA.pdf with the current values", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
    const createObjectURL = vi.fn(() => "blob:nda");
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Mutual-NDA.pdf");
      expect(this.href).toBe("blob:nda");
    });
    renderCreator();

    await user.type(screen.getByRole("textbox", { name: /governing law/i }), "Delaware");
    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const props = (pdf.mock.calls[0][0] as { props: { coverPage: string; standardTerms: string } }).props;
    expect(props.coverPage).toContain("Governing Law: Delaware");
    expect(props.coverPage).toContain("December 8, 2026");
    expect(props.standardTerms).toBe(standardTerms);
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("disables the button while the PDF is being generated", async () => {
    const user = userEvent.setup();
    let finish!: (blob: Blob) => void;
    toBlob.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    URL.createObjectURL = vi.fn(() => "blob:nda");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderCreator();

    await user.click(screen.getByRole("button", { name: "Download PDF" }));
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

    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not generate the PDF. Please try again.");
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("clears a previous error when the download is retried successfully", async () => {
    const user = userEvent.setup();
    toBlob.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(new Blob(["%PDF-"]));
    vi.spyOn(console, "error").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:nda");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderCreator();

    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
