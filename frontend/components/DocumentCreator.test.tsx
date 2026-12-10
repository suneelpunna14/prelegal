// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatTurn } from "@/lib/documentChat";
import type { DocumentTemplate } from "@/lib/documents";
import type { NdaUpdates } from "@/lib/ndaChat";
import { loadDocumentTemplates } from "@/lib/templates";
import { fieldsTurn, ndaTurn, selectionTurn } from "@/test/turns";
import { restoreDraft } from "@/lib/drafts";
import { DocumentCreator } from "./DocumentCreator";

// The real PDF renderer is covered by DocumentPdf.test.tsx; here we only check how the
// creator drives it, so both on-demand imports are replaced with spies.
const toBlob = vi.fn<() => Promise<Blob>>();
const pdf = vi.fn<(element: unknown) => { toBlob: typeof toBlob }>(() => ({ toBlob }));
vi.mock("@react-pdf/renderer", () => ({ pdf: (element: unknown) => pdf(element) }));
const registerPdfFonts = vi.fn();
vi.mock("./DocumentPdf", () => ({
  DocumentPdf: (props: object) => props,
  registerPdfFonts: (dir: string) => registerPdfFonts(dir),
}));

const CSA = "cloud-service-agreement";

let templates: DocumentTemplate[];
let fetchMock: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;
/** The chat's queued answers; saves (/api/documents) are answered separately. */
let chatResponses: Response[];
const SAVED_ID = 7;

beforeAll(async () => {
  templates = await loadDocumentTemplates();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 8, 10, 30)); // December 8, 2026, local time
  toBlob.mockReset();
  pdf.mockClear();
  registerPdfFonts.mockClear();
  URL.createObjectURL = vi.fn(() => "blob:doc");
  URL.revokeObjectURL = vi.fn();
  chatResponses = [];
  fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith("/api/documents")) return new Response(JSON.stringify({ id: SAVED_ID }), { status: 200 });
    const response = chatResponses.shift();
    if (!response) throw new Error("No queued assistant answer");
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderCreator() {
  render(<DocumentCreator templates={templates} />);
  return { preview: () => document.querySelector("article.legal-document") as HTMLElement };
}

type User = ReturnType<typeof userEvent.setup>;
const messageBox = () => screen.getByRole("textbox", { name: "Message" });
const downloadButton = () => screen.getByRole("button", { name: "Download PDF" });
const callsTo = (url: string) => fetchMock.mock.calls.filter(([calledUrl]) => calledUrl === url);
const requestBody = (i = -1) => JSON.parse(callsTo("/api/chat").at(i)![1].body as string);
const saves = () => fetchMock.mock.calls.filter(([url]) => url.startsWith("/api/documents"));
const saveBody = (i = -1) => JSON.parse(saves().at(i)![1].body as string);

/** Queues the assistant's next answer. */
function assistantReplies(turn: ChatTurn) {
  chatResponses.push(new Response(JSON.stringify(turn), { status: 200 }));
}

/** Types a message, sends it and waits for the assistant's reply to appear. */
async function say(user: User, text: string) {
  const replies = () => within(screen.getByRole("log")).queryAllByText("Assistant:", { selector: "span" }).length;
  const before = replies();
  await user.type(messageBox(), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(replies()).toBeGreaterThan(before));
}

/** Has the assistant choose the Mutual NDA (with the given first updates). */
async function chooseNda(user: User, updates: Partial<NdaUpdates> = {}) {
  assistantReplies(ndaTurn(updates, "Let's draft a Mutual NDA. Which two companies?"));
  await say(user, "We need an NDA");
}

const party = (company: string, name: string, noticeAddress: string) => ({ company, name, noticeAddress, title: null });

/** Every required NDA field (Purpose already has a default and the date follows today). */
const allNdaRequired: Partial<NdaUpdates> = {
  governingLaw: "Delaware",
  jurisdiction: "New Castle, DE",
  party1: party("Acme Inc", "Jane Doe", "jane@acme.test"),
  party2: party("Globex LLC", "John Roe", "john@globex.test"),
};

async function fillNda(user: User) {
  await chooseNda(user);
  assistantReplies(ndaTurn(allNdaRequired, "All set. Review the preview and click Download PDF."));
  await say(user, "Acme (Jane Doe, jane@acme.test) and Globex (John Roe, john@globex.test), Delaware law, New Castle courts");
}

/** Every required Cloud Service Agreement field (the effective date follows today). */
const allCsaRequired = {
  "customer.company": "Acme Inc",
  "customer.name": "Jane Doe",
  "customer.noticeAddress": "jane@acme.test",
  "provider.company": "Globex LLC",
  "provider.name": "John Roe",
  "provider.noticeAddress": "john@globex.test",
  cloudService: "Globex Analytics",
  subscriptionPeriod: "1 year",
  fees: "$12,000 per year",
  generalCapAmount: "Fees paid in the prior 12 months",
  governingLaw: "Delaware",
  chosenCourts: "New Castle County, Delaware",
};

/** Makes link clicks record instead of navigating, and returns the spy. */
const stubLinkClicks = () => vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

describe("DocumentCreator: choosing the document", () => {
  it("greets the user and lists the documents it can draft, with nothing to download yet", () => {
    const { preview } = renderCreator();
    expect(screen.getByRole("log")).toHaveTextContent("I'll help you draft a legal agreement");
    const list = screen.getByRole("region", { name: "Documents I can draft" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(11);
    expect(list).toHaveTextContent("Cloud Service Agreement");
    expect(list).toHaveTextContent("Business Associate Agreement");
    expect(preview()).toBeNull();
    expect(screen.queryByRole("button", { name: "Download PDF" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks without a document type until the assistant chooses one", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    assistantReplies(selectionTurn("I can't draft leases. Would a Pilot Agreement help?"));
    await say(user, "I need a lease");

    expect(requestBody()).toEqual({
      messages: [
        { role: "assistant", content: expect.stringContaining("legal agreement") },
        { role: "user", content: "I need a lease" },
      ],
      documentType: null,
      values: {},
      today: "2026-12-08",
    });
    expect(preview()).toBeNull();
    expect(screen.getByRole("region", { name: "Documents I can draft" })).toBeInTheDocument();
  });

  it("shows the Mutual NDA once chosen, and then sends its values", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    await chooseNda(user, { party1: party("Acme Inc", "", "") });

    expect(screen.getByRole("heading", { name: "Preview: Mutual Non-Disclosure Agreement" })).toBeInTheDocument();
    expect(within(preview()).getByRole("cell", { name: "Acme Inc" })).toBeInTheDocument();
    expect(downloadButton()).toBeEnabled();

    assistantReplies(ndaTurn({}));
    await say(user, "Jane Doe");
    const body = requestBody();
    expect(body.documentType).toBe("mutual-nda");
    expect(body.values.effectiveDate).toBe("2026-12-08");
    expect(body.values.party1.company).toBe("Acme Inc");
    expect(body.messages).toHaveLength(4);
  });

  it("shows another document with its generated cover page", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    assistantReplies(fieldsTurn(CSA, { "customer.company": "Acme Inc", fees: "$12,000 per year" }, "Who is the provider?"));
    await say(user, "Acme subscribes to Globex's SaaS for $12,000 a year");

    expect(screen.getByRole("heading", { name: "Preview: Cloud Service Agreement" })).toBeInTheDocument();
    expect(within(preview()).getByRole("heading", { level: 2, name: "Cover Page" })).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Fees $12,000 per year");
    expect(preview()).toHaveTextContent("Effective Date December 8, 2026");
    expect(within(preview()).getByRole("cell", { name: "Acme Inc" })).toBeInTheDocument();

    assistantReplies(fieldsTurn(CSA, {}));
    await say(user, "Globex LLC");
    expect(requestBody()).toMatchObject({
      documentType: CSA,
      values: { "customer.company": "Acme Inc", fees: "$12,000 per year", effectiveDate: "2026-12-08", governingLaw: "" },
    });
  });

  it("starts the new document afresh when the assistant switches, keeping the conversation", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    await chooseNda(user, { governingLaw: "Delaware" });
    await user.click(downloadButton());
    expect(screen.getByRole("alert")).toBeInTheDocument();

    assistantReplies(fieldsTurn("pilot-agreement", { pilotPeriod: "90 days" }, "Sure, a Pilot Agreement. Who is the customer?"));
    await say(user, "Actually we want a pilot instead");

    expect(screen.getByRole("heading", { name: "Preview: Pilot Agreement" })).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Pilot Period 90 days");
    expect(preview()).not.toHaveTextContent("Delaware");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("log")).toHaveTextContent("We need an NDA");
  });

  it("ignores a document type it does not know", async () => {
    const user = userEvent.setup();
    renderCreator();
    await chooseNda(user);
    assistantReplies(fieldsTurn("lease", { rent: "$1" }));
    await say(user, "A lease");
    expect(screen.getByRole("heading", { name: "Preview: Mutual Non-Disclosure Agreement" })).toBeInTheDocument();
  });

  it("keeps the agreement unchanged when the assistant cannot answer", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    await chooseNda(user);
    const before = preview().textContent;
    chatResponses.push(new Response(JSON.stringify({ detail: "The AI assistant is not configured." }), { status: 503 }));

    await user.type(messageBox(), "Acme and Globex{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("The AI assistant is not configured.");
    expect(preview().textContent).toBe(before);
    expect(downloadButton()).toBeEnabled();
  });

  it("puts the cursor back in the message box after the assistant answers", async () => {
    const user = userEvent.setup();
    renderCreator();
    await chooseNda(user);
    expect(messageBox()).toHaveFocus();
  });
});

describe("DocumentCreator: effective date", () => {
  it("defaults to today's local date", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    await chooseNda(user);
    expect(preview()).toHaveTextContent("December 8, 2026");
  });

  it("uses the local date late in the evening, not the UTC date", async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    const user = userEvent.setup();
    const { preview } = renderCreator();
    await chooseNda(user);
    expect(preview()).toHaveTextContent("December 31, 2026");
  });

  it("rolls the default over to the new day after midnight", async () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59));
    const user = userEvent.setup();
    const { preview } = renderCreator();
    assistantReplies(fieldsTurn(CSA));
    await say(user, "A cloud service agreement");

    vi.setSystemTime(new Date(2026, 11, 9, 0, 1));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(preview()).toHaveTextContent("December 9, 2026");
  });

  it("keeps a date the assistant set when the day changes", async () => {
    const user = userEvent.setup();
    const { preview } = renderCreator();
    await chooseNda(user, { effectiveDate: "2027-03-01" });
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
    await chooseNda(user, { effectiveDate: "2027-02-30" });
    expect(preview()).toHaveTextContent("December 8, 2026");
    expect(preview()).not.toHaveTextContent("Invalid Date");
  });
});

describe("DocumentCreator: validation", () => {
  it("shows no errors before the first download attempt", async () => {
    const user = userEvent.setup();
    renderCreator();
    await chooseNda(user);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blocks the download of an incomplete NDA, says what is missing and returns to the chat", async () => {
    const user = userEvent.setup();
    const click = stubLinkClicks();
    renderCreator();
    await chooseNda(user);

    await user.click(downloadButton());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Complete 8 required fields before downloading the PDF. Tell the assistant the governing law, jurisdiction, " +
        "Party 1 company, Party 1 signer's name, Party 1 notice address, Party 2 company, Party 2 signer's name, Party 2 notice address.",
    );
    expect(pdf).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    expect(messageBox()).toHaveFocus();
  });

  it("names a generated document's missing fields by their labels", async () => {
    const user = userEvent.setup();
    renderCreator();
    assistantReplies(fieldsTurn(CSA, { ...allCsaRequired, fees: "", chosenCourts: "" }));
    await say(user, "A CSA with all the details");

    await user.click(downloadButton());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Complete 2 required fields before downloading the PDF. Tell the assistant the Fees, Chosen Courts.",
    );
    expect(pdf).not.toHaveBeenCalled();
  });

  it("updates the warning as the assistant fills fields, then allows the download", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"]));
    const click = stubLinkClicks();
    renderCreator();
    await chooseNda(user);

    await user.click(downloadButton());
    assistantReplies(ndaTurn({ governingLaw: "Delaware" }));
    await say(user, "Delaware");
    expect(screen.getByRole("alert")).toHaveTextContent("Complete 7 required fields");
    expect(screen.getByRole("alert")).not.toHaveTextContent("governing law");

    assistantReplies(ndaTurn(allNdaRequired));
    await say(user, "Everything else");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(downloadButton());
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  });

  it("requires a purpose if the assistant clears it", async () => {
    const user = userEvent.setup();
    renderCreator();
    await fillNda(user);
    assistantReplies(ndaTurn({ purpose: "" }));
    await say(user, "Remove the purpose");

    await user.click(downloadButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Complete 1 required field before downloading the PDF. Tell the assistant the purpose.");
    expect(pdf).not.toHaveBeenCalled();
  });
});

describe("DocumentCreator: unsupported characters", () => {
  it("warns about characters the PDF font cannot draw", async () => {
    const user = userEvent.setup();
    renderCreator();
    expect(screen.queryByRole("status")).toBeNull();

    await chooseNda(user, { party2: party("株式会社 Test", "", "") });
    expect(screen.getByRole("status")).toHaveTextContent("they will print as empty boxes: 株 式 会 社");
  });

  it("warns for generated documents too", async () => {
    const user = userEvent.setup();
    renderCreator();
    assistantReplies(fieldsTurn(CSA, { "provider.company": "株式会社" }));
    await say(user, "A CSA with 株式会社");
    expect(screen.getByRole("status")).toHaveTextContent("株 式 会 社");
  });

  it("does not warn for Polish, Cyrillic or Greek text", async () => {
    const user = userEvent.setup();
    renderCreator();
    await chooseNda(user, { party1: party("", "Łukasz Żółć", ""), party2: party("", "Иван Петров", ""), jurisdiction: "Αθήνα" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("DocumentCreator: download", () => {
  it("downloads the NDA with the current values and the embedded font", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
    renderCreator();
    await fillNda(user);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Mutual-Non-Disclosure-Agreement.pdf");
      expect(this.href).toBe("blob:doc");
    });

    await user.click(downloadButton());

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(registerPdfFonts).toHaveBeenCalledWith("/fonts");
    const props = (pdf.mock.calls[0][0] as { props: { title: string; coverPage: string; standardTerms: string } }).props;
    expect(props.title).toBe("Mutual Non-Disclosure Agreement");
    expect(props.coverPage).toContain("Governing Law: Delaware");
    expect(props.coverPage).toContain("December 8, 2026");
    expect(props.coverPage).toContain("| Company | Acme Inc | Globex LLC |");
    expect(props.standardTerms).toBe(templates.find((t) => t.definition.id === "mutual-nda")!.standardTerms);
    expect(downloadButton()).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("downloads a generated document under its own name", async () => {
    const user = userEvent.setup();
    toBlob.mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
    renderCreator();
    assistantReplies(fieldsTurn(CSA, allCsaRequired));
    await say(user, "A CSA with all the details");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Cloud-Service-Agreement.pdf");
    });

    await user.click(downloadButton());

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const props = (pdf.mock.calls[0][0] as { props: { title: string; coverPage: string; standardTerms: string } }).props;
    expect(props.title).toBe("Cloud Service Agreement");
    expect(props.coverPage).toContain("### Fees\n\n$12,000 per year");
    expect(props.coverPage).toContain("| Company | Acme Inc | Globex LLC |");
    expect(props.standardTerms).toMatch(/^# Cloud Service Agreement/);
  });

  it("disables the button while the PDF is being generated", async () => {
    const user = userEvent.setup();
    let finish!: (blob: Blob) => void;
    toBlob.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    stubLinkClicks();
    renderCreator();
    await fillNda(user);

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
    await fillNda(user);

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
    await fillNda(user);

    await user.click(downloadButton());
    await screen.findByRole("alert");
    await user.click(downloadButton());

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("DocumentCreator: saving to My documents", () => {
  it("says the documents are drafts subject to legal review", () => {
    renderCreator();
    expect(screen.getByRole("note")).toHaveTextContent("drafts and are subject to legal review");
  });

  it("saves nothing until the assistant has chosen a document", async () => {
    const user = userEvent.setup();
    renderCreator();
    assistantReplies(selectionTurn("What is the agreement for?"));
    await say(user, "I need an agreement");
    expect(saves()).toHaveLength(0);
  });

  it("creates the document after the first reply that chooses one, then updates the same record", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    render(<DocumentCreator templates={templates} onCreated={onCreated} />);

    await chooseNda(user, { party1: party("Acme Inc", "", ""), party2: party("Globex LLC", "", "") });
    await waitFor(() => expect(screen.getByText("Saved to My documents")).toBeInTheDocument());
    const [url, init] = saves()[0];
    expect([url, init.method]).toEqual(["/api/documents", "POST"]);
    expect(saveBody()).toMatchObject({
      documentType: "mutual-nda",
      title: "Mutual Non-Disclosure Agreement: Acme Inc & Globex LLC",
      complete: false,
      // Saved with today's date filled in, as the preview shows it.
      values: { effectiveDate: "2026-12-08", party1: { company: "Acme Inc" } },
    });
    expect(saveBody().messages.map((m: { role: string }) => m.role)).toEqual(["assistant", "user", "assistant"]);
    expect(onCreated).toHaveBeenCalledWith(SAVED_ID);

    assistantReplies(ndaTurn(allNdaRequired, "All set."));
    await say(user, "Here are the rest of the details");
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect([saves()[1][0], saves()[1][1].method]).toEqual([`/api/documents/${SAVED_ID}`, "PUT"]);
    expect(saveBody()).toMatchObject({ complete: true });
    expect(saveBody().messages).toHaveLength(5);
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("does not report a first save that finishes after the page has moved on", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    let finishSave!: (r: Response) => void;
    const chat = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, init) =>
      url.startsWith("/api/documents") ? new Promise((resolve) => (finishSave = resolve)) : chat(url, init),
    );
    const { unmount } = render(<DocumentCreator templates={templates} onCreated={onCreated} />);
    await chooseNda(user);
    await waitFor(() => expect(saves()).toHaveLength(1));

    unmount();
    await act(async () => finishSave(new Response(JSON.stringify({ id: SAVED_ID }), { status: 201 })));
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("keeps chatting when a save fails and says it will try again", async () => {
    const user = userEvent.setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const chat = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url, init) =>
      url.startsWith("/api/documents") ? new Response(JSON.stringify({ detail: "Server error" }), { status: 500 }) : chat(url, init),
    );
    renderCreator();

    await chooseNda(user);
    expect(await screen.findByText("Couldn’t save. We’ll try again after the next reply.")).toBeInTheDocument();
    expect(screen.getByRole("log")).toHaveTextContent("Which two companies?");
    expect(messageBox()).toBeEnabled();
  });

  it("continues a saved draft: its conversation and agreement, saving to the same record", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const nda = templates.find((t) => t.definition.id === "mutual-nda")!;
    const saved = {
      id: 42,
      draft: restoreDraft(nda, { party1: { company: "Acme Inc" }, governingLaw: "Delaware" }),
      messages: [
        { role: "assistant" as const, content: "Hi! What do you need?" },
        { role: "user" as const, content: "An NDA with Globex" },
        { role: "assistant" as const, content: "Who signs for Acme?" },
      ],
    };
    render(<DocumentCreator templates={templates} initial={saved} onCreated={onCreated} />);

    expect(screen.getByRole("log")).toHaveTextContent("Who signs for Acme?");
    expect(screen.getByRole("log")).not.toHaveTextContent("I'll help you draft a legal agreement");
    expect(screen.getByRole("heading", { name: "Preview: Mutual Non-Disclosure Agreement" })).toBeInTheDocument();
    expect(document.querySelector("article.legal-document")).toHaveTextContent("Governing Law: Delaware");

    assistantReplies(ndaTurn({ party1: party("Acme Inc", "Jane Doe", "") }, "Thanks."));
    await say(user, "Jane Doe");
    expect(requestBody()).toMatchObject({ documentType: "mutual-nda", values: { governingLaw: "Delaware" } });
    expect(requestBody().messages).toHaveLength(4);
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect([saves()[0][0], saves()[0][1].method]).toEqual(["/api/documents/42", "PUT"]);
    expect(onCreated).not.toHaveBeenCalled();
  });
});
