// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentTemplate } from "@/lib/documents";
import { loadDocumentTemplates } from "@/lib/templates";
import { jsonResponse, stubApi } from "@/test/api";
import type { SavedDraft } from "./DocumentCreator";
import { DraftWorkspace } from "./DraftWorkspace";

let params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));

// The creator is covered by DocumentCreator.test.tsx; this stand-in shows what it was given.
let mounts = 0;
vi.mock("./DocumentCreator", async () => {
  const { useState } = await import("react");
  return {
    DocumentCreator: ({ initial, onCreated }: { initial?: SavedDraft; onCreated?: (id: number) => void }) => {
      const [instance] = useState(() => ++mounts);
      return (
        <div>
          <p>Creator #{instance}</p>
          <p>{initial ? `Continuing ${initial.id}: ${initial.draft.template.definition.id} (${initial.messages.length} messages)` : "New draft"}</p>
          {onCreated && <button onClick={() => onCreated(77)}>Save as 77</button>}
        </div>
      );
    },
  };
});

let templates: DocumentTemplate[];
beforeAll(async () => {
  templates = await loadDocumentTemplates();
});

beforeEach(() => {
  params = new URLSearchParams();
  mounts = 0;
});

afterEach(() => vi.unstubAllGlobals());

const SAVED = {
  id: 5,
  documentType: "mutual-nda",
  title: "Mutual Non-Disclosure Agreement",
  complete: false,
  createdAt: "2026-12-10T09:00:00.000Z",
  updatedAt: "2026-12-10T09:00:00.000Z",
  values: { governingLaw: "Delaware" },
  messages: [
    { role: "assistant", content: "Hi" },
    { role: "user", content: "An NDA" },
  ],
};

describe("DraftWorkspace", () => {
  it("starts a new draft without an id, and moves the address to the saved id without starting again", async () => {
    const user = userEvent.setup();
    const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    const { rerender } = render(<DraftWorkspace templates={templates} />);
    expect(screen.getByText("New draft")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save as 77" }));
    expect(replaceState).toHaveBeenCalledWith(null, "", "/draft/?id=77");
    // Next.js then reports the new address.
    params = new URLSearchParams("id=77");
    rerender(<DraftWorkspace templates={templates} />);
    expect(screen.getByText("Creator #1")).toBeInTheDocument();

    // New document: back to /draft/, which starts a fresh draft.
    params = new URLSearchParams();
    rerender(<DraftWorkspace templates={templates} />);
    expect(screen.getByText("Creator #2")).toBeInTheDocument();
    expect(screen.getByText("New draft")).toBeInTheDocument();
  });

  it("opens a saved document by id", async () => {
    params = new URLSearchParams("id=5");
    stubApi({ "GET /api/documents/5": () => jsonResponse(200, SAVED) });
    render(<DraftWorkspace templates={templates} />);
    expect(screen.getByRole("status")).toHaveTextContent("Opening your document");
    expect(await screen.findByText("Continuing 5: mutual-nda (2 messages)")).toBeInTheDocument();
  });

  it("says when a document is not found (or not the user's), and for a malformed id", async () => {
    params = new URLSearchParams("id=6");
    stubApi({ "GET /api/documents/6": () => jsonResponse(404, { detail: "Document not found." }) });
    const { rerender } = render(<DraftWorkspace templates={templates} />);
    expect(await screen.findByRole("heading", { name: "We couldn’t find that document" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to My documents" })).toBeInTheDocument();

    params = new URLSearchParams("id=abc");
    rerender(<DraftWorkspace templates={templates} />);
    expect(screen.getByRole("heading", { name: "We couldn’t find that document" })).toBeInTheDocument();
  });

  it("offers to retry when the document cannot be loaded", async () => {
    const user = userEvent.setup();
    params = new URLSearchParams("id=5");
    let fail = true;
    stubApi({ "GET /api/documents/5": () => (fail ? jsonResponse(500, { detail: "Server error" }) : jsonResponse(200, SAVED)) });
    render(<DraftWorkspace templates={templates} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Server error");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Continuing 5/)).toBeInTheDocument();
  });

  it("switches to another saved document when the address changes", async () => {
    params = new URLSearchParams("id=5");
    stubApi({
      "GET /api/documents/5": () => jsonResponse(200, SAVED),
      "GET /api/documents/8": () => jsonResponse(200, { ...SAVED, id: 8, documentType: "pilot-agreement", values: {} }),
    });
    const { rerender } = render(<DraftWorkspace templates={templates} />);
    await screen.findByText(/Continuing 5/);
    params = new URLSearchParams("id=8");
    await act(async () => rerender(<DraftWorkspace templates={templates} />));
    expect(await screen.findByText("Continuing 8: pilot-agreement (2 messages)")).toBeInTheDocument();
  });
});
