import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NETWORK_ERROR, requestJson } from "./http";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(response: Response | Error) {
  const fetch = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("requestJson", () => {
  it("sends JSON and returns the parsed reply", async () => {
    const fetch = stubFetch(new Response(JSON.stringify({ id: 1 }), { status: 201 }));
    expect(await requestJson("/api/documents", { method: "POST", body: { a: 1 } })).toEqual({ id: 1 });
    expect(fetch).toHaveBeenCalledWith("/api/documents", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
    });
  });

  it("returns undefined for an empty reply and sends no body for a GET", async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));
    expect(await requestJson("/api/x")).toBeUndefined();
    expect(fetch).toHaveBeenCalledWith("/api/x", { method: "GET", credentials: "same-origin", headers: undefined, body: undefined });
  });

  it("throws the server's message with the status", async () => {
    stubFetch(new Response(JSON.stringify({ detail: "Document not found." }), { status: 404 }));
    await expect(requestJson("/api/documents/9")).rejects.toEqual(new ApiError(404, "Document not found."));
  });

  it("throws a generic message for validation errors and non-JSON replies", async () => {
    stubFetch(new Response(JSON.stringify({ detail: [{ msg: "bad" }] }), { status: 422 }));
    await expect(requestJson("/api/x")).rejects.toMatchObject({ status: 422, message: "Something went wrong. Please try again." });
    stubFetch(new Response("<html>Bad gateway</html>", { status: 502 }));
    await expect(requestJson("/api/x")).rejects.toMatchObject({ status: 502, message: "Something went wrong. Please try again." });
  });

  it("throws status 0 when the server cannot be reached", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    await expect(requestJson("/api/x")).rejects.toEqual(new ApiError(0, NETWORK_ERROR));
  });
});
