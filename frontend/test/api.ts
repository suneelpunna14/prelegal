import { vi } from "vitest";

/** A JSON reply as fetch returns it (no body for undefined). */
export function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

type Route = (init: RequestInit) => Response | Promise<Response>;

/**
 * Stubs fetch with replies keyed by "METHOD /path" (e.g. "GET /api/auth/me").
 * Unknown requests fail the test with a clear message. Returns the mock.
 */
export function stubApi(routes: Record<string, Route>) {
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${url}`;
    const route = routes[key];
    if (!route) throw new Error(`Unexpected request: ${key}`);
    return route(init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const SIGNED_IN = { user: { name: "Jane Doe", email: "jane@example.com" } };
export const SIGNED_OUT = { user: null };
