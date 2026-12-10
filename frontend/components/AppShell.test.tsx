// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, getSession, saveSession } from "@/lib/session";
import { AppShell } from "./AppShell";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

beforeEach(() => {
  localStorage.clear();
  replace.mockClear();
});

const page = <AppShell>Secret page content</AppShell>;

describe("AppShell", () => {
  it("sends signed-out visitors to sign in without showing the page", () => {
    render(page);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(screen.queryByText("Secret page content")).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/login/");
  });

  it("shows the header, user and page content when signed in", () => {
    saveSession({ name: "Jane Doe", email: "jane@example.com" });
    render(page);
    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent("Prelegal");
    expect(screen.getByText("Jane Doe")).toHaveAttribute("title", "jane@example.com");
    expect(screen.getByRole("main")).toHaveTextContent("Secret page content");
    expect(replace).not.toHaveBeenCalled();
  });

  it("signs out and returns to the sign-in page", async () => {
    saveSession({ name: "Jane Doe", email: "jane@example.com" });
    const user = userEvent.setup();
    render(page);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(getSession()).toBeNull();
    expect(replace).toHaveBeenCalledWith("/login/");
    expect(screen.queryByText("Secret page content")).not.toBeInTheDocument();
  });

  it("leaves when the user signs out in another tab", () => {
    saveSession({ name: "Jane Doe", email: "jane@example.com" });
    render(page);
    act(() => clearSession());
    expect(replace).toHaveBeenCalledWith("/login/");
  });

  it("prerenders a loading state without the page content", () => {
    saveSession({ name: "Jane Doe", email: "jane@example.com" });
    const html = renderToString(page);
    expect(html).toContain("Loading");
    expect(html).not.toContain("Secret page content");
  });
});
