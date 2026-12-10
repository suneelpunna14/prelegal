// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession, saveSession } from "@/lib/session";
import { LoginForm } from "./LoginForm";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

beforeEach(() => {
  localStorage.clear();
  replace.mockClear();
  vi.restoreAllMocks();
});

const nameInput = () => screen.getByRole("textbox", { name: /name/i });
const emailInput = () => screen.getByRole("textbox", { name: /email/i });
const signInButton = () => screen.getByRole("button", { name: "Sign in" });

describe("LoginForm", () => {
  it("shows the name and email fields without errors at first", () => {
    render(<LoginForm />);
    expect(nameInput()).toHaveAttribute("aria-required", "true");
    expect(emailInput()).toHaveAttribute("type", "email");
    expect(nameInput()).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText(/enter your/i)).not.toBeInTheDocument();
  });

  it("shows errors and focuses the first invalid field when submitted empty", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(signInButton());

    expect(screen.getByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(nameInput()).toHaveAttribute("aria-invalid", "true");
    expect(nameInput()).toHaveAttribute("aria-describedby", "login-name-error");
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(replace).not.toHaveBeenCalled();
    expect(getSession()).toBeNull();
  });

  it("rejects an invalid email and focuses it", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(nameInput(), "Jane Doe");
    await user.type(emailInput(), "jane@example");
    await user.click(signInButton());

    expect(screen.getByText(/valid email/)).toBeInTheDocument();
    expect(screen.queryByText("Enter your name.")).not.toBeInTheDocument();
    await waitFor(() => expect(emailInput()).toHaveFocus());
    expect(replace).not.toHaveBeenCalled();
  });

  it("clears an error as soon as the field is fixed", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(signInButton());
    await user.type(nameInput(), "Jane");
    expect(screen.queryByText("Enter your name.")).not.toBeInTheDocument();
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
  });

  it("signs in with the Enter key and goes to the drafting page", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(nameInput(), "  Jane Doe ");
    await user.type(emailInput(), "jane@example.com{Enter}");

    expect(getSession()).toMatchObject({ name: "Jane Doe", email: "jane@example.com" });
    expect(replace).toHaveBeenCalledWith("/draft/");
  });

  it("explains when the browser blocks storage", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(nameInput(), "Jane");
    await user.type(emailInput(), "jane@example.com");
    await user.click(signInButton());

    expect(screen.getByRole("alert")).toHaveTextContent(/blocked storage/);
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends an already signed-in user to the drafting page", () => {
    saveSession({ name: "Jane", email: "jane@example.com" });
    render(<LoginForm />);
    expect(screen.getByRole("status")).toHaveTextContent("Signing you in");
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/draft/");
  });

  it("redirects when the user signs in from another tab", () => {
    render(<LoginForm />);
    expect(replace).not.toHaveBeenCalled();
    act(() => {
      saveSession({ name: "Jane", email: "jane@example.com" });
    });
    expect(replace).toHaveBeenCalledWith("/draft/");
  });
});
