// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NdaUpdates } from "@/lib/ndaChat";
import { loadMutualNdaTemplates } from "@/lib/templates";
import { ndaTurn } from "@/test/ndaUpdates";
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
let fetchMock: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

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
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderCreator() {
  render(<NdaCreator coverPageTemplate={coverPage} standardTerms={standardTerms} />);
  return { preview: () => document.querySelector("article.nda-document") as HTMLElement };
}

const party = (company: string, name: string, noticeAddress: string) => ({ company, name, noticeAddress, title: null });

/** Every required field (Purpose already has a default and the date follows today). */
const allRequired: Partial<NdaUpdates> = {
  governingLaw: "Delaware",
  jurisdiction: "New Castle, DE",
  party1: party("Acme Inc", "Jane Doe", "jane@acme.test"),
  party2: party("Globex LLC", "John Roe", "john@globex.test"),
};

/** Queues the assistant's next answer. */
function assistantReplies(updates: Partial<NdaUpdates>, reply = "Noted.") {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(ndaTurn(updates, reply)), { status: 200 }));
}

/** Types a message, sends it and waits for the assistant's reply to appear. */
async function say(user: ReturnType<typeof userEvent.setup>, text: string) {
  const replies = () => within(screen.getByRole("log")).queryAllByText("Assistant:", { selector: "span" }).length;
  const before = replies();
  await user.type(screen.getByRole("textbox", { name: "Message" }), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(replies()).toBeGreaterThan(before));
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  assistantReplies(allRequired, "All set. Review the preview and click Download PDF.");
  await say(user, "Acme (Jane Doe, jane@acme.test) and Globex (John Roe, john@globex.test), Delaware law, New Castle courts");
}

const downloadButton = () => screen.getByRole("button", { name: "Download PDF" });
const lastRequestBody = () => JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);

/** Makes link clicks record instead of navigating, and returns the spy. */
const stubLinkClicks = () => vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

describe("NdaCreator: chat", () => {
  it("greets the user before anything is sent", () => {
    renderCreator();
    expect(screen.getByRole("log")).toHaveTextContent("I'll help you draft a Mutual NDA");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the conversation, the current values and today's date", async () => {
    const user = userEvent.setup();
    renderCreator();
    assistantReplies({ party1: party("Acme Inc", "", "") }, "Who signs for Acme?");
    await say(user, "Acme and Globex");

    const body = lastRequestBody();
    expect(body.today).toBe("2026-12-08");
    expect(body.values.effectiveDate).toBe("2026-12-08");
    expect(body.messages).toEqual([
      { role: "assistant", content: expect.stringContaining("Mutual NDA") },
      { role: "user", content: "Acme and Globex" },
    ]);

    assistantReplies({});
    await say(user, "Jane Doe");
    const second = lastRequestBody();
    expect(second.messages).toHaveLength(4);
    expect(second.messages[2]).toEqual({ role: "assistant", content: "Who signs for Acme?" });
    expect(second.values.party1.company).toBe("Acme Inc");
  });

  it("fills the preview from the assistant's updates", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();

    assistantReplies({
      governingLaw: "Delaware",
      party1: party("Acme Inc", "", ""),
      confidentialityTerm: "perpetual",
      mndaTermYears: 3,
    });
    await say(user, "Acme, Delaware law, 3 year term, confidentiality forever");

    expect(preview()).toHaveTextContent("Governing Law: Delaware");
    expect(within(preview()).getByRole("cell", { name: "Acme Inc" })).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Expires 3 years from Effective Date.");
    const boxes = within(preview()).getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false, false, true]);
  });

  it("keeps the agreement unchanged when the assistant cannot answer", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    const before = preview().textContent;
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "The AI assistant is not configured." }), { status: 503 }));

    await user.type(screen.getByRole("textbox", { name: "Message" }), "Acme and Globex{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("The AI assistant is not configured.");
    expect(preview().textContent).toBe(before);
    expect(downloadButton()).toBeEnabled();
  });
});

describe("NdaCreator: effective date", () => {
  it("defaults to today's local date", () => {
    const { preview } = renderCreator();
    expect(preview()).toHaveTextContent("December 8, 2026");
  });

  it("uses the local date late in the evening, not the UTC date", () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    const { preview } = renderCreator();
    expect(preview()).toHaveTextContent("December 31, 2026");
  });

  it("rolls the default over to the new day after midnight", () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59));
    const { preview } = renderCreator();

    vi.setSystemTime(new Date(2026, 11, 9, 0, 1));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(preview()).toHaveTextContent("December 9, 2026");
  });

  it("keeps a date the assistant set when the day changes", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    assistantReplies({ effectiveDate: "2027-03-01" });
    await say(user, "Make it effective March 1, 2027");
    expect(preview()).toHaveTextContent("March 1, 2027");

    vi.setSystemTime(new Date(2026, 11, 9, 9, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(preview()).toHaveTextContent("March 1, 2027");
    expect(preview()).not.toHaveTextContent("December 9, 2026");
  });

  it("ignores an invalid date from the assistant", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    assistantReplies({ effectiveDate: "2027-02-30" });
    await say(user, "February 30th please");
    expect(preview()).toHaveTextContent("December 8, 2026");
    expect(preview()).not.toHaveTextContent("Invalid Date");
  });
});

describe("NdaCreator: validation", () => {
  it("shows no errors before the first download attempt", () => {
    renderCreator();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blocks the download of an incomplete agreement, says what is missing and returns to the chat", async () => {
    const user = userEvent.setup();
    const click = stubLinkClicks();
    renderCreator();

    await user.click(downloadButton());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Complete 8 required fields before downloading the PDF. Tell the assistant the governing law, jurisdiction, " +
        "Party 1 company, Party 1 signer's name, Party 1 notice address, Party 2 company, Party 2 signer's name, Party 2 notice address.",
    );
    expect(pdf).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
  });

  it("updates the warning as the assistant fills fields, then allows the download", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"]));
    const click = stubLinkClicks();
    renderCreator();

    await user.click(downloadButton());
    assistantReplies({ governingLaw: "Delaware" });
    await say(user, "Delaware");
    expect(screen.getByRole("alert")).toHaveTextContent("Complete 7 required fields");
    expect(screen.getByRole("alert")).not.toHaveTextContent("governing law");

    await fillRequired(user);
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(downloadButton());
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  });

  it("requires a purpose if the assistant clears it", async () => {
    const user = userEvent.setup();
    renderCreator();
    await fillRequired(user);
    assistantReplies({ purpose: "" });
    await say(user, "Remove the purpose");

    await user.click(downloadButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Complete 1 required field before downloading the PDF. Tell the assistant the purpose.");
    expect(pdf).not.toHaveBeenCalled();
  });
});

describe("NdaCreator: unsupported characters", () => {
  it("warns about characters the PDF font cannot draw", async () => {
    const user = userEvent.setup();
    renderCreator();
    expect(screen.queryByRole("status")).toBeNull();

    assistantReplies({ party2: party("株式会社 Test", "", "") });
    await say(user, "The other side is 株式会社 Test");
    expect(screen.getByRole("status")).toHaveTextContent("they will print as empty boxes: 株 式 会 社");
  });

  it("does not warn for Polish, Cyrillic or Greek text", async () => {
    const user = userEvent.setup();
    renderCreator();
    assistantReplies({ party1: party("", "Łukasz Żółć", ""), party2: party("", "Иван Петров", ""), jurisdiction: "Αθήνα" });
    await say(user, "Łukasz Żółć and Иван Петров, courts in Αθήνα");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("NdaCreator: download", () => {
  it("downloads Mutual-NDA.pdf with the current values and the embedded font", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
    renderCreator();
    await fillRequired(user);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Mutual-NDA.pdf");
      expect(this.href).toBe("blob:nda");
    });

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
    await fillRequired(user);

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
    await fillRequired(user);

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
    await fillRequired(user);

    await user.click(downloadButton());
    await screen.findByRole("alert");
    await user.click(downloadButton());

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
