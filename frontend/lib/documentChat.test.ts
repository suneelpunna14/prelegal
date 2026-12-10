import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldsTurn, ndaTurn, selectionTurn } from "@/test/turns";
import { ChatRequestError, MAX_HISTORY, requestTurn } from "./documentChat";
import { defaultNdaValues } from "./nda";
import { expireSession } from "./session";

vi.mock("./session", () => ({ expireSession: vi.fn() }));

describe("requestTurn", () => {
  afterEach(() => vi.unstubAllGlobals());

  const messages = [{ role: "user" as const, content: "Acme and Globex" }];
  const stubFetch = (impl: () => Promise<Response>) => {
    const fetch = vi.fn(impl);
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  const sentBody = (fetch: ReturnType<typeof stubFetch>) =>
    JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);

  it("posts the conversation, document, values and today's date, and returns the turn", async () => {
    const turn = ndaTurn({}, "Who signs for Acme?");
    const fetch = stubFetch(() => json(200, turn));

    await expect(requestTurn(messages, "mutual-nda", defaultNdaValues, "2026-12-10")).resolves.toEqual(turn);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/chat");
    expect(init.method).toBe("POST");
    expect(sentBody(fetch)).toEqual({ messages, documentType: "mutual-nda", values: defaultNdaValues, today: "2026-12-10" });
  });

  it("accepts a turn before any document is chosen", async () => {
    const fetch = stubFetch(() => json(200, selectionTurn("What do you need?")));
    await expect(requestTurn(messages, null, {}, "2026-12-10")).resolves.toEqual(selectionTurn("What do you need?"));
    expect(sentBody(fetch)).toMatchObject({ documentType: null, values: {} });
  });

  it("accepts a field-list document's turn", async () => {
    stubFetch(() => json(200, fieldsTurn("pilot-agreement", { pilotPeriod: "90 days" })));
    await expect(requestTurn(messages, null, {}, "2026-12-10")).resolves.toMatchObject({ updates: { pilotPeriod: "90 days" } });
  });

  it(`sends only the latest ${MAX_HISTORY} messages of a long conversation`, async () => {
    const fetch = stubFetch(() => json(200, selectionTurn()));
    const long = Array.from({ length: 61 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), content: `m${i}` }));

    await requestTurn(long, null, {}, "2026-12-10");

    const sent = sentBody(fetch).messages;
    expect(sent).toHaveLength(MAX_HISTORY);
    expect(sent.at(-1)).toEqual({ role: "user", content: "m60" });
  });

  it("reports the server's message when it answers with an error", async () => {
    stubFetch(() => json(503, { detail: "The AI assistant is not configured." }));
    await expect(requestTurn(messages, null, {}, "2026-12-10")).rejects.toThrow("The AI assistant is not configured.");
  });

  it("uses a generic message for errors without a text detail", async () => {
    stubFetch(() => json(422, { detail: [{ msg: "bad" }] }));
    await expect(requestTurn(messages, null, {}, "2026-12-10")).rejects.toThrow("The assistant could not respond.");
  });

  it("signs the user out when the session has ended", async () => {
    stubFetch(() => json(401, { detail: "Sign in to continue." }));
    await expect(requestTurn(messages, null, {}, "2026-12-10")).rejects.toThrow("Sign in to continue.");
    expect(expireSession).toHaveBeenCalled();
  });

  it("explains a network failure", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    const error = await requestTurn(messages, null, {}, "2026-12-10").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ChatRequestError);
    expect((error as Error).message).toMatch(/could not reach the assistant/i);
  });

  it.each([
    ["not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
    ["missing fields", () => json(200, { reply: "hi" })],
    ["an empty reply", () => json(200, selectionTurn(" "))],
    ["a numeric document type", () => json(200, { ...selectionTurn(), documentType: 3 })],
    ["updates that are not an object", () => json(200, { ...selectionTurn(), updates: "x" })],
  ])("rejects a malformed success response (%s)", async (_name, impl) => {
    stubFetch(impl);
    await expect(requestTurn(messages, null, {}, "2026-12-10")).rejects.toThrow(ChatRequestError);
  });
});
