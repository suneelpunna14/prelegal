// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSessionForTests } from "@/lib/session";
import { jsonResponse, SIGNED_IN, SIGNED_OUT, stubApi } from "@/test/api";
import { AuthForm } from "./AuthForm";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

beforeEach(() => {
  resetSessionForTests();
  replace.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

const nameInput = () => screen.getByRole("textbox", { name: /full name/i });
const emailInput = () => screen.getByRole("textbox", { name: /email/i });
const passwordInput = () => screen.getByLabelText(/password/i);

function signedOut(routes: Parameters<typeof stubApi>[0] = {}) {
  return stubApi({ "GET /api/auth/me": () => jsonResponse(200, SIGNED_OUT), ...routes });
}

async function renderForm(mode: "signIn" | "signUp") {
  render(<AuthForm mode={mode} />);
  // The form stays hidden until the session is known.
  await waitFor(() => expect(screen.getByRole("button")).toBeVisible());
  await waitFor(() => expect(document.querySelector("form")).not.toHaveClass("invisible"));
}

describe("AuthForm: sign in", () => {
  it("asks for email and password only, without errors at first", async () => {
    signedOut();
    await renderForm("signIn");
    expect(screen.queryByRole("textbox", { name: /full name/i })).toBeNull();
    expect(emailInput()).toHaveAttribute("autocomplete", "email");
    expect(passwordInput()).toHaveAttribute("type", "password");
    expect(passwordInput()).toHaveAttribute("autocomplete", "current-password");
    expect(screen.queryByText(/enter your/i)).toBeNull();
  });

  it("shows errors and focuses the first invalid field when submitted empty", async () => {
    const user = userEvent.setup();
    const fetchMock = signedOut();
    await renderForm("signIn");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    await waitFor(() => expect(emailInput()).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the session check
  });

  it("signs in and goes to My documents", async () => {
    const user = userEvent.setup();
    const fetchMock = signedOut({ "POST /api/auth/signin": () => jsonResponse(200, SIGNED_IN) });
    await renderForm("signIn");
    await user.type(emailInput(), "jane@example.com");
    await user.type(passwordInput(), "correct-horse{Enter}");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/documents/"));
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/auth/signin")!;
    expect(JSON.parse(init!.body as string)).toEqual({ email: "jane@example.com", password: "correct-horse" });
  });

  it("shows the server's error, keeps the details, and lets the user try again", async () => {
    const user = userEvent.setup();
    signedOut({ "POST /api/auth/signin": () => jsonResponse(401, { detail: "Incorrect email or password." }) });
    await renderForm("signIn");
    await user.type(emailInput(), "jane@example.com");
    await user.type(passwordInput(), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
    expect(emailInput()).toHaveValue("jane@example.com");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends a user who is already signed in into the app", async () => {
    stubApi({ "GET /api/auth/me": () => jsonResponse(200, SIGNED_IN) });
    render(<AuthForm mode="signIn" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/documents/"));
    expect(screen.getByRole("status")).toHaveTextContent("Signing you in");
  });
});

describe("AuthForm: sign up", () => {
  it("asks for a name and a new password of at least 8 characters", async () => {
    const user = userEvent.setup();
    signedOut();
    await renderForm("signUp");
    expect(passwordInput()).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByText("At least 8 characters.")).toBeInTheDocument();

    await user.type(emailInput(), "jane@example.com");
    await user.type(passwordInput(), "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
    await waitFor(() => expect(nameInput()).toHaveFocus());
  });

  it("creates the account and goes straight to drafting", async () => {
    const user = userEvent.setup();
    signedOut({ "POST /api/auth/signup": () => jsonResponse(201, SIGNED_IN) });
    await renderForm("signUp");
    await user.type(nameInput(), "Jane Doe");
    await user.type(emailInput(), "jane@example.com");
    await user.type(passwordInput(), "long enough");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/draft/"));
  });

  it("says when the email already has an account", async () => {
    const user = userEvent.setup();
    signedOut({
      "POST /api/auth/signup": () => jsonResponse(409, { detail: "An account with this email already exists. Sign in instead." }),
    });
    await renderForm("signUp");
    await user.type(nameInput(), "Jane Doe");
    await user.type(emailInput(), "jane@example.com");
    await user.type(passwordInput(), "long enough");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
  });

  it("explains when the server cannot be reached", async () => {
    const user = userEvent.setup();
    signedOut({ "POST /api/auth/signup": () => Promise.reject(new TypeError("Failed to fetch")) });
    await renderForm("signUp");
    await user.type(nameInput(), "Jane Doe");
    await user.type(emailInput(), "jane@example.com");
    await user.type(passwordInput(), "long enough");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach Prelegal");
  });
});
