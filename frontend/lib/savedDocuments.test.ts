import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSavedDocument,
  deleteSavedDocument,
  DocumentSaver,
  getSavedDocument,
  listSavedDocuments,
  MAX_SAVED_MESSAGES,
  updateSavedDocument,
  type SavePayload,
} from "./savedDocuments";

afterEach(() => vi.unstubAllGlobals());

const payload = (title: string): SavePayload => ({
  documentType: "mutual-nda",
  title,
  values: {},
  messages: [{ role: "user", content: "hi" }],
  complete: false,
});

/** A promise and the function that settles it. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

describe("API calls", () => {
  it("use the documents endpoints", async () => {
    const fetch = vi.fn((url: string, init?: RequestInit) => {
      void url;
      return Promise.resolve(new Response(init?.method === "DELETE" ? null : "{}", { status: 200 }));
    });
    vi.stubGlobal("fetch", fetch);
    await listSavedDocuments();
    await getSavedDocument(3);
    await createSavedDocument(payload("A"));
    await updateSavedDocument(3, payload("B"));
    await deleteSavedDocument(3);
    expect(fetch.mock.calls.map(([url, init]) => `${init?.method} ${url}`)).toEqual([
      "GET /api/documents",
      "GET /api/documents/3",
      "POST /api/documents",
      "PUT /api/documents/3",
      "DELETE /api/documents/3",
    ]);
    expect(JSON.parse(fetch.mock.calls[3][1]!.body as string)).toEqual(payload("B"));
  });
});

describe("DocumentSaver", () => {
  function saverWith(id: number | null = null) {
    const create = vi.fn<(p: SavePayload) => Promise<{ id: number }>>();
    const update = vi.fn<(id: number, p: SavePayload) => Promise<unknown>>();
    const onStatus = vi.fn();
    const onCreated = vi.fn();
    const saver = new DocumentSaver(id, { create, update }, onStatus, onCreated);
    return { saver, create, update, onStatus, onCreated };
  }

  it("creates the record once, then updates it", async () => {
    const { saver, create, update, onStatus, onCreated } = saverWith();
    create.mockResolvedValue({ id: 5 });
    update.mockResolvedValue({});
    await saver.save(payload("first"));
    await saver.save(payload("second"));
    expect(create).toHaveBeenCalledExactlyOnceWith(payload("first"));
    expect(update).toHaveBeenCalledExactlyOnceWith(5, payload("second"));
    expect(onCreated).toHaveBeenCalledExactlyOnceWith(5);
    expect(onStatus.mock.calls.flat()).toEqual(["saving", "saved", "saving", "saved"]);
  });

  it("updates a record it was given", async () => {
    const { saver, create, update } = saverWith(9);
    update.mockResolvedValue({});
    await saver.save(payload("x"));
    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(9, payload("x"));
  });

  it("sends one request at a time and only the newest of the saves that waited", async () => {
    const { saver, create, update, onStatus } = saverWith();
    const creating = deferred<{ id: number }>();
    create.mockReturnValue(creating.promise);
    update.mockResolvedValue({});

    const done = saver.save(payload("1"));
    void saver.save(payload("2"));
    void saver.save(payload("3"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();

    creating.resolve({ id: 5 });
    await done;
    expect(update).toHaveBeenCalledExactlyOnceWith(5, payload("3"));
    expect(onStatus).toHaveBeenLastCalledWith("saved");
  });

  it("reports a failure and recovers on the next save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { saver, create, update, onStatus, onCreated } = saverWith();
    create.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: 5 });
    await saver.save(payload("1"));
    expect(onStatus).toHaveBeenLastCalledWith("error");
    expect(onCreated).not.toHaveBeenCalled();

    await saver.save(payload("2"));
    expect(create).toHaveBeenLastCalledWith(payload("2"));
    expect(onCreated).toHaveBeenCalledWith(5);
    expect(update).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith("saved");
  });

  it("keeps only the latest messages", async () => {
    const { saver, create } = saverWith();
    create.mockResolvedValue({ id: 1 });
    const messages = Array.from({ length: MAX_SAVED_MESSAGES + 5 }, (_, i) => ({ role: "user" as const, content: `m${i}` }));
    await saver.save({ ...payload("x"), messages });
    const sent = create.mock.calls[0][0].messages;
    expect(sent).toHaveLength(MAX_SAVED_MESSAGES);
    expect(sent[0].content).toBe("m5");
  });
});
