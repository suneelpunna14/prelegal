// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expireSession, resetSessionForTests } from "@/lib/session";
import { jsonResponse, SIGNED_IN, SIGNED_OUT, stubApi } from "@/test/api";
import { AppShell } from "./AppShell";

const replace = vi.fn();
let pathname = "/draft/";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => pathname }));

beforeEach(() => {
  resetSessionForTests();
  replace.mockClear();
  pathname = "/draft/";
});

afterEach(() => vi.unstubAllGlobals());

const page = <AppShell>Secret page content</AppShell>;

async function renderSignedIn() {
  const fetchMock = stubApi({
    "GET /api/auth/me": () => jsonResponse(200, SIGNED_IN),
    "POST /api/auth/signout": () => jsonResponse(204),
  });
  render(page);
  await screen.findByText("Secret page content");
  return fetchMock;
}

describe("AppShell", () => {
  it("sends signed-out visitors to sign in without showing the page", async () => {
    stubApi({ "GET /api/auth/me": () => jsonResponse(200, SIGNED_OUT) });
    render(page);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login/"));
    expect(screen.queryByText("Secret page content")).not.toBeInTheDocument();
  });

  it("shows the header with navigation, the user and the page content when signed in", async () => {
    await renderSignedIn();
    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent("Prelegal");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(screen.getByRole("link", { name: "New document" })).toHaveAttribute("href", expect.stringMatching(/^\/draft\/?$/));
    expect(screen.getByRole("link", { name: "New document" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "My documents" })).not.toHaveAttribute("aria-current");
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Jane Doe/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("main")).toHaveTextContent("Secret page content");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Common Paper");
    expect(replace).not.toHaveBeenCalled();
  });

  it("marks My documents as the current page there", async () => {
    pathname = "/documents";
    await renderSignedIn();
    expect(screen.getByRole("link", { name: "My documents" })).toHaveAttribute("aria-current", "page");
  });

  it("opens the user menu with the email, closes it with Escape, and signs out", async () => {
    const user = userEvent.setup();
    const fetchMock = await renderSignedIn();
    const menuButton = screen.getByRole("button", { name: /Jane Doe/ });

    await user.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("jane@example.com")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("jane@example.com")).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();

    await user.click(menuButton);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login/"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/signout", expect.objectContaining({ method: "POST" }));
    expect(screen.queryByText("Secret page content")).not.toBeInTheDocument();
  });

  it("closes the user menu on a click outside it", async () => {
    const user = userEvent.setup();
    await renderSignedIn();
    await user.click(screen.getByRole("button", { name: /Jane Doe/ }));
    await user.click(screen.getByRole("main"));
    expect(screen.queryByText("jane@example.com")).not.toBeInTheDocument();
  });

  it("leaves when the session ends (e.g. an API call answered 401)", async () => {
    await renderSignedIn();
    act(() => expireSession());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login/"));
  });

  it("prerenders a loading state without the page content", () => {
    const html = renderToString(page);
    expect(html).toContain("Loading");
    expect(html).not.toContain("Secret page content");
  });
});
