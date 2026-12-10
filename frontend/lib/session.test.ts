// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authedRequest,
  expireSession,
  resetSessionForTests,
  signIn,
  signOut,
  signUp,
  useSession,
  validateSignIn,
  validateSignUp,
} from "./session";

const JANE = { name: "Jane Doe", email: "jane@example.com" };
const json = (status: number, body?: unknown) =>
  Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));

let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

beforeEach(() => {
  resetSessionForTests();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const callsTo = (url: string) => fetchMock.mock.calls.filter(([u]) => u === url);

describe("validation", () => {
  it("checks the sign-in details", () => {
    expect(validateSignIn({ email: "", password: "" })).toEqual({
      email: "Enter your email address.",
      password: "Enter your password.",
    });
    expect(validateSignIn({ email: "jane@", password: "x" })).toEqual({ email: expect.stringMatching(/valid email/) });
    expect(validateSignIn({ email: " jane@example.com ", password: "x" })).toEqual({});
  });

  it("checks the sign-up details, including the password length", () => {
    expect(validateSignUp({ name: " ", email: "jane@example.com", password: "1234567" })).toEqual({
      name: "Enter your name.",
      password: "Use at least 8 characters.",
    });
    expect(validateSignUp({ name: "Jane", email: "jane@example.com", password: "12345678" })).toEqual({});
  });
});

describe("useSession", () => {
  it("is loading until the backend answers, then signed in", async () => {
    let answer!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useSession());
    expect(result.current).toEqual({ status: "loading", session: null });
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/me", expect.objectContaining({ method: "GET", credentials: "same-origin" }));

    await act(async () => answer(new Response(JSON.stringify({ user: JANE }), { status: 200 })));
    expect(result.current).toEqual({ status: "signedIn", session: JANE });
  });

  it("is signed out when the backend knows no session, or cannot be reached", async () => {
    fetchMock.mockReturnValueOnce(json(200, { user: null }));
    const first = renderHook(() => useSession());
    await waitFor(() => expect(first.result.current.status).toBe("signedOut"));
    first.unmount();

    resetSessionForTests();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const second = renderHook(() => useSession());
    await waitFor(() => expect(second.result.current.status).toBe("signedOut"));
  });

  it("asks once for any number of components", async () => {
    fetchMock.mockReturnValue(json(200, { user: JANE }));
    const a = renderHook(() => useSession());
    renderHook(() => useSession());
    await waitFor(() => expect(a.result.current.status).toBe("signedIn"));
    expect(callsTo("/api/auth/me")).toHaveLength(1);
  });

  it("checks again when the tab becomes visible, noticing a sign-out elsewhere", async () => {
    fetchMock.mockReturnValueOnce(json(200, { user: JANE })).mockReturnValueOnce(json(200, { user: null }));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.status).toBe("signedIn"));

    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(result.current.status).toBe("signedOut"));
  });

  it("does not let a check that started before signing in undo it", async () => {
    let answerCheck!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answerCheck = resolve)));
    const { result } = renderHook(() => useSession());

    fetchMock.mockReturnValueOnce(json(200, { user: JANE }));
    await act(() => signIn({ email: "jane@example.com", password: "secret pass" }));
    expect(result.current.status).toBe("signedIn");

    await act(async () => answerCheck(new Response(JSON.stringify({ user: null }), { status: 200 })));
    expect(result.current).toEqual({ status: "signedIn", session: JANE });
  });

  it("prerenders as loading without asking the backend", () => {
    function Probe() {
      return createElement("p", null, useSession().status);
    }
    expect(renderToString(createElement(Probe))).toContain("loading");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("actions", () => {
  async function signedOutHook() {
    fetchMock.mockReturnValueOnce(json(200, { user: null }));
    const hook = renderHook(() => useSession());
    await waitFor(() => expect(hook.result.current.status).toBe("signedOut"));
    return hook;
  }

  it("signs in with trimmed details", async () => {
    const { result } = await signedOutHook();
    fetchMock.mockReturnValueOnce(json(200, { user: JANE }));
    await act(() => signIn({ email: " jane@example.com ", password: " secret pass " }));

    const [, init] = callsTo("/api/auth/signin")[0];
    expect(JSON.parse(init!.body as string)).toEqual({ email: "jane@example.com", password: " secret pass " });
    expect(result.current).toEqual({ status: "signedIn", session: JANE });
  });

  it("passes on the server's message when signing in fails", async () => {
    const { result } = await signedOutHook();
    fetchMock.mockReturnValueOnce(json(401, { detail: "Incorrect email or password." }));
    await expect(signIn({ email: "jane@example.com", password: "wrong" })).rejects.toMatchObject({
      status: 401,
      message: "Incorrect email or password.",
    });
    expect(result.current.status).toBe("signedOut");
  });

  it("signs up and is then signed in", async () => {
    const { result } = await signedOutHook();
    fetchMock.mockReturnValueOnce(json(201, { user: JANE }));
    await act(() => signUp({ name: " Jane Doe ", email: "jane@example.com", password: "long enough" }));
    expect(JSON.parse(callsTo("/api/auth/signup")[0][1]!.body as string)).toEqual({
      name: "Jane Doe",
      email: "jane@example.com",
      password: "long enough",
    });
    expect(result.current.status).toBe("signedIn");
  });

  it("signs out, even if the server cannot be reached", async () => {
    fetchMock.mockReturnValueOnce(json(200, { user: JANE }));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.status).toBe("signedIn"));

    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(() => signOut());
    expect(callsTo("/api/auth/signout")).toHaveLength(1);
    expect(result.current.status).toBe("signedOut");
  });

  it("signs the user out here when an API call says the session has ended", async () => {
    fetchMock.mockReturnValueOnce(json(200, { user: JANE }));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.status).toBe("signedIn"));

    fetchMock.mockReturnValueOnce(json(500, { detail: "Server error" }));
    await expect(authedRequest("/api/documents")).rejects.toMatchObject({ status: 500 });
    expect(result.current.status).toBe("signedIn");

    fetchMock.mockReturnValueOnce(json(401, { detail: "Sign in to continue." }));
    await act(() => expect(authedRequest("/api/documents")).rejects.toMatchObject({ status: 401 }));
    expect(result.current.status).toBe("signedOut");

    act(() => expireSession());
    expect(result.current.status).toBe("signedOut");
  });
});
