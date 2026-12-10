// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubApi } from "@/test/api";
import { formatSavedAt, MyDocuments } from "./MyDocuments";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NAMES = { "mutual-nda": "Mutual Non-Disclosure Agreement", "pilot-agreement": "Pilot Agreement" };
const DOCS = [
  {
    id: 2,
    documentType: "pilot-agreement",
    title: "Pilot Agreement: Globex LLC",
    complete: true,
    createdAt: "2026-12-09T10:00:00.000Z",
    updatedAt: "2026-12-10T09:30:00.000Z",
  },
  {
    id: 1,
    documentType: "mutual-nda",
    title: "Mutual Non-Disclosure Agreement: Acme Inc",
    complete: false,
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
  },
];

describe("MyDocuments", () => {
  it("lists the saved documents with their type, last change and status, linking to each", async () => {
    stubApi({ "GET /api/documents": () => jsonResponse(200, DOCS) });
    render(<MyDocuments documentNames={NAMES} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your documents");

    const items = within(await screen.findByRole("list", { name: "Saved documents" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Pilot Agreement: Globex LLC");
    expect(items[0]).toHaveTextContent(`Pilot Agreement · Updated ${formatSavedAt(DOCS[0].updatedAt)}`);
    expect(items[0]).toHaveTextContent("Complete");
    expect(items[1]).toHaveTextContent("In progress");
    expect(within(items[1]).getByRole("link", { name: "Open Mutual Non-Disclosure Agreement: Acme Inc" })).toHaveAttribute(
      "href",
      // Next.js drops the trailing slash outside the static build.
      expect.stringMatching(/^\/draft\/?\?id=1$/),
    );
  });

  it("invites the user to start when there is nothing saved", async () => {
    stubApi({ "GET /api/documents": () => jsonResponse(200, []) });
    render(<MyDocuments documentNames={NAMES} />);
    expect(await screen.findByRole("heading", { name: "No documents yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Draft your first agreement" })).toHaveAttribute("href", expect.stringMatching(/^\/draft\/?$/));
  });

  it("deletes a document after confirming", async () => {
    const user = userEvent.setup();
    const fetchMock = stubApi({
      "GET /api/documents": () => jsonResponse(200, DOCS),
      "DELETE /api/documents/2": () => jsonResponse(204),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<MyDocuments documentNames={NAMES} />);
    const deleteButton = await screen.findByRole("button", { name: "Delete Pilot Agreement: Globex LLC" });

    await user.click(deleteButton);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Pilot Agreement: Globex LLC"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.click(deleteButton);
    await waitFor(() => expect(screen.queryByText("Pilot Agreement: Globex LLC")).toBeNull());
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("shows an error when deleting fails and keeps the document", async () => {
    const user = userEvent.setup();
    stubApi({
      "GET /api/documents": () => jsonResponse(200, DOCS),
      "DELETE /api/documents/2": () => jsonResponse(500, { detail: "Server error" }),
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<MyDocuments documentNames={NAMES} />);
    await user.click(await screen.findByRole("button", { name: "Delete Pilot Agreement: Globex LLC" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server error");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("explains a failed load and retries", async () => {
    const user = userEvent.setup();
    let fail = true;
    stubApi({
      "GET /api/documents": () => (fail ? Promise.reject(new TypeError("Failed to fetch")) : jsonResponse(200, DOCS)),
    });
    render(<MyDocuments documentNames={NAMES} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach Prelegal");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("list", { name: "Saved documents" })).toBeInTheDocument();
  });
});

describe("formatSavedAt", () => {
  it("formats a timestamp and tolerates a bad one", () => {
    expect(formatSavedAt("2026-12-10T09:30:00.000Z")).toMatch(/2026/);
    expect(formatSavedAt("nonsense")).toBe("");
  });
});
