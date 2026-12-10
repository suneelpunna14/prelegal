import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultNdaValues, type NdaValues } from "./nda";
import { NO_UPDATES, ndaTurn } from "@/test/ndaUpdates";
import { applyNdaUpdates, ChatRequestError, MAX_HISTORY, requestNdaTurn, type NdaUpdates } from "./ndaChat";

/** Applies updates, including deliberately wrong types the network could deliver. */
const apply = (updates: Partial<Record<keyof NdaUpdates, unknown>>, values: NdaValues = defaultNdaValues) =>
  applyNdaUpdates(values, { ...NO_UPDATES, ...updates } as NdaUpdates);

describe("applyNdaUpdates", () => {
  it("leaves every field alone when all updates are null", () => {
    expect(apply({})).toEqual(defaultNdaValues);
  });

  it("sets text fields, including clearing one with an empty string", () => {
    const values = apply({ governingLaw: "Delaware", jurisdiction: "New Castle, DE", purpose: "" });
    expect(values).toMatchObject({ governingLaw: "Delaware", jurisdiction: "New Castle, DE", purpose: "" });
  });

  it("merges party updates field by field", () => {
    const start = apply({ party1: { name: "Jane Doe", title: "CEO", company: null, noticeAddress: null } });
    const values = apply({ party1: { name: null, title: null, company: "Acme Inc", noticeAddress: null } }, start);
    expect(values.party1).toEqual({ name: "Jane Doe", title: "CEO", company: "Acme Inc", noticeAddress: "" });
    expect(values.party2).toEqual(defaultNdaValues.party2);
  });

  it("sets the term options and years", () => {
    const values = apply({ mndaTerm: "until-terminated", confidentialityTerm: "perpetual", mndaTermYears: 3, confidentialityYears: 10 });
    expect(values).toMatchObject({ mndaTerm: "until-terminated", confidentialityTerm: "perpetual", mndaTermYears: 3, confidentialityYears: 10 });
  });

  it.each([0, 11, 2.5, "3", Number.NaN, Infinity])("ignores %s as a number of years", (years) => {
    expect(apply({ mndaTermYears: years, confidentialityYears: years })).toMatchObject({ mndaTermYears: 1, confidentialityYears: 1 });
  });

  it("ignores unknown term options", () => {
    expect(apply({ mndaTerm: "forever", confidentialityTerm: "years-ish" })).toMatchObject({ mndaTerm: "expires", confidentialityTerm: "years" });
  });

  it("sets a valid effective date and ignores anything else", () => {
    expect(apply({ effectiveDate: "2027-01-15" }).effectiveDate).toBe("2027-01-15");
    for (const date of ["2026-02-30", "tomorrow", "", "20270115"]) {
      expect(apply({ effectiveDate: date }, { ...defaultNdaValues, effectiveDate: "2027-01-15" }).effectiveDate).toBe("2027-01-15");
    }
  });

  it("ignores wrong types and malformed parties", () => {
    const values = apply({ purpose: 42, governingLaw: { x: 1 }, party1: "Acme", party2: { name: 7, company: "Globex" } });
    expect(values.purpose).toBe(defaultNdaValues.purpose);
    expect(values.governingLaw).toBe("");
    expect(values.party1).toEqual(defaultNdaValues.party1);
    expect(values.party2).toMatchObject({ name: "", company: "Globex" });
  });

  it("does not change the values it was given", () => {
    const before = structuredClone(defaultNdaValues);
    apply({ governingLaw: "Delaware", party1: { name: "Jane", title: null, company: null, noticeAddress: null } });
    expect(defaultNdaValues).toEqual(before);
  });
});

describe("requestNdaTurn", () => {
  afterEach(() => vi.unstubAllGlobals());

  const messages = [{ role: "user" as const, content: "Acme and Globex" }];
  const stubFetch = (impl: () => Promise<Response>) => {
    const fetch = vi.fn(impl);
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

  it("posts the conversation, values and today's date, and returns the turn", async () => {
    const turn = ndaTurn({}, "Who signs for Acme?");
    const fetch = stubFetch(() => json(200, turn));

    await expect(requestNdaTurn(messages, defaultNdaValues, "2026-12-10")).resolves.toEqual(turn);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/nda/chat");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ messages, values: defaultNdaValues, today: "2026-12-10" });
  });

  it(`sends only the latest ${MAX_HISTORY} messages of a long conversation`, async () => {
    const fetch = stubFetch(() => json(200, ndaTurn()));
    const long = Array.from({ length: 61 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), content: `m${i}` }));

    await requestNdaTurn(long, defaultNdaValues, "2026-12-10");

    const sent = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).messages;
    expect(sent).toHaveLength(MAX_HISTORY);
    expect(sent.at(-1)).toEqual({ role: "user", content: "m60" });
  });

  it("reports the server's message when it answers with an error", async () => {
    stubFetch(() => json(503, { detail: "The AI assistant is not configured." }));
    await expect(requestNdaTurn(messages, defaultNdaValues, "2026-12-10")).rejects.toThrow("The AI assistant is not configured.");
  });

  it("uses a generic message for errors without a text detail", async () => {
    stubFetch(() => json(422, { detail: [{ msg: "bad" }] }));
    await expect(requestNdaTurn(messages, defaultNdaValues, "2026-12-10")).rejects.toThrow("The assistant could not respond.");
  });

  it("explains a network failure", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    const error = await requestNdaTurn(messages, defaultNdaValues, "2026-12-10").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ChatRequestError);
    expect((error as Error).message).toMatch(/could not reach the assistant/i);
  });

  it.each([
    ["not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
    ["missing fields", () => json(200, { reply: "hi" })],
    ["an empty reply", () => json(200, ndaTurn({}, " "))],
  ])("rejects a malformed success response (%s)", async (_name, impl) => {
    stubFetch(impl);
    await expect(requestNdaTurn(messages, defaultNdaValues, "2026-12-10")).rejects.toThrow(ChatRequestError);
  });
});
