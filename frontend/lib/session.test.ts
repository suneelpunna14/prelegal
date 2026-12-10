// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_KEY,
  clearSession,
  getSession,
  parseSession,
  saveSession,
  useSession,
  validateLogin,
} from "./session";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("validateLogin", () => {
  it("accepts a name and a valid email", () => {
    expect(validateLogin({ name: "Jane Doe", email: "jane@example.com" })).toEqual({});
  });

  it("requires both fields, ignoring surrounding whitespace", () => {
    expect(validateLogin({ name: "  ", email: "\t" })).toEqual({
      name: "Enter your name.",
      email: "Enter your email address.",
    });
  });

  it.each(["jane", "jane@", "jane@example", "@example.com", "jane doe@example.com"])("rejects %s", (email) => {
    expect(validateLogin({ name: "Jane", email }).email).toMatch(/valid email/);
  });

  it("allows whitespace around a valid email", () => {
    expect(validateLogin({ name: "Jane", email: "  jane@example.com " })).toEqual({});
  });
});

describe("parseSession", () => {
  const valid = { name: "Jane", email: "jane@example.com" };

  it("returns a valid session without extra fields", () => {
    expect(parseSession(JSON.stringify({ ...valid, extra: 1 }))).toEqual(valid);
  });

  it.each([
    ["nothing stored", null],
    ["an empty string", ""],
    ["invalid JSON", "{nope"],
    ["a non-object", "42"],
    ["JSON null", "null"],
    ["a missing email", JSON.stringify({ name: "Jane" })],
    ["a wrong type", JSON.stringify({ ...valid, name: 7 })],
    ["a blank name", JSON.stringify({ ...valid, name: "  " })],
  ])("treats %s as signed out", (_label, raw) => {
    expect(parseSession(raw)).toBeNull();
  });
});

describe("saveSession / getSession / clearSession", () => {
  it("stores a trimmed session and reads it back", () => {
    expect(saveSession({ name: "  Jane Doe ", email: " jane@example.com " })).toBe(true);
    const session = getSession();
    expect(session).toEqual({ name: "Jane Doe", email: "jane@example.com" });
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toEqual(session);
  });

  it("clears the session", () => {
    saveSession({ name: "Jane", email: "jane@example.com" });
    clearSession();
    expect(getSession()).toBeNull();
  });

  it("reports failure when the browser refuses to store", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(saveSession({ name: "Jane", email: "jane@example.com" })).toBe(false);
  });

  it("treats unreadable storage as signed out", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(getSession()).toBeNull();
  });
});

describe("useSession", () => {
  it("is signed out when nothing is stored", () => {
    const { result } = renderHook(() => useSession());
    expect(result.current).toEqual({ status: "signedOut", session: null });
  });

  it("follows sign-in and sign-out in this tab", () => {
    const { result } = renderHook(() => useSession());
    act(() => {
      saveSession({ name: "Jane", email: "jane@example.com" });
    });
    expect(result.current.status).toBe("signedIn");
    expect(result.current.session?.name).toBe("Jane");
    act(() => clearSession());
    expect(result.current.status).toBe("signedOut");
  });

  it("follows changes made in another tab", () => {
    const { result } = renderHook(() => useSession());
    act(() => {
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ name: "Ann", email: "ann@example.com" }),
      );
      window.dispatchEvent(new StorageEvent("storage", { key: SESSION_KEY }));
    });
    expect(result.current.session?.name).toBe("Ann");
  });

  it("returns the same object while nothing changes", () => {
    saveSession({ name: "Jane", email: "jane@example.com" });
    const { result, rerender } = renderHook(() => useSession());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it("is loading while prerendering, even if a session is stored", () => {
    saveSession({ name: "Jane", email: "jane@example.com" });
    function Probe() {
      return createElement("span", null, useSession().status);
    }
    expect(renderToString(createElement(Probe))).toContain("loading");
  });
});
