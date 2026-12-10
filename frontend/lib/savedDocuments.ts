/**
 * The user's saved drafts (/api/documents, backend/app/saved_documents.py) and
 * the auto-save that keeps the open draft stored after every assistant reply.
 */
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "./chat";
import { authedRequest } from "./session";

/** Most messages a saved conversation keeps (MAX_SAVED_MESSAGES in the backend). */
export const MAX_SAVED_MESSAGES = 200;

/** What is saved: the whole draft, replacing what was stored before. */
export interface SavePayload {
  documentType: string;
  title: string;
  values: object;
  messages: ChatMessage[];
  complete: boolean;
}

export interface SavedDocumentSummary {
  id: number;
  documentType: string;
  title: string;
  complete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedDocument extends SavedDocumentSummary {
  values: Record<string, unknown>;
  messages: ChatMessage[];
}

const BASE = "/api/documents";

export function listSavedDocuments(): Promise<SavedDocumentSummary[]> {
  return authedRequest(BASE);
}

export function getSavedDocument(id: number): Promise<SavedDocument> {
  return authedRequest(`${BASE}/${id}`);
}

export function createSavedDocument(payload: SavePayload): Promise<SavedDocument> {
  return authedRequest(BASE, { method: "POST", body: payload });
}

export function updateSavedDocument(id: number, payload: SavePayload): Promise<SavedDocument> {
  return authedRequest(`${BASE}/${id}`, { method: "PUT", body: payload });
}

export function deleteSavedDocument(id: number): Promise<void> {
  return authedRequest(`${BASE}/${id}`, { method: "DELETE" });
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface SaverApi {
  create: (payload: SavePayload) => Promise<{ id: number }>;
  update: (id: number, payload: SavePayload) => Promise<unknown>;
}

/**
 * Saves one draft, in order: the first save creates the record and later ones
 * replace it. Only one request is in flight at a time; saves that arrive
 * meanwhile collapse into the newest (each holds the whole draft). A failed save
 * is not retried on its own: the next one sends everything again.
 */
export class DocumentSaver {
  private pending: SavePayload | null = null;
  private running = false;

  constructor(
    private id: number | null,
    private readonly api: SaverApi,
    private readonly onStatus: (status: SaveStatus) => void = () => {},
    private readonly onCreated: (id: number) => void = () => {},
  ) {}

  save(payload: SavePayload): Promise<void> {
    this.pending = { ...payload, messages: payload.messages.slice(-MAX_SAVED_MESSAGES) };
    return this.running ? Promise.resolve() : this.drain();
  }

  private async drain() {
    this.running = true;
    let status: SaveStatus = "saved";
    while (this.pending) {
      const payload = this.pending;
      this.pending = null;
      this.onStatus("saving");
      try {
        if (this.id === null) {
          this.id = (await this.api.create(payload)).id;
          this.onCreated(this.id);
        } else {
          await this.api.update(this.id, payload);
        }
        status = "saved";
      } catch (err) {
        console.error(err);
        status = "error";
      }
    }
    this.running = false;
    this.onStatus(status);
  }
}

const API: SaverApi = { create: createSavedDocument, update: updateSavedDocument };

/**
 * Auto-save for the open draft: `save` stores it (creating the record on the first
 * call unless `savedId` is given) and `status` says how the last save went.
 * `onCreated` hears the new record's id.
 */
export function useDocumentSaver(savedId: number | null, onCreated?: (id: number) => void) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const onCreatedRef = useRef(onCreated);
  useEffect(() => {
    onCreatedRef.current = onCreated;
  }, [onCreated]);
  // Once the page has moved on, a first save that finishes late must not report its id (and change the address).
  useEffect(
    () => () => {
      onCreatedRef.current = undefined;
    },
    [],
  );
  const saverRef = useRef<DocumentSaver | null>(null);
  function save(payload: SavePayload): Promise<void> {
    // Created on the first save (an event, not a render), then kept: it holds the record's id.
    saverRef.current ??= new DocumentSaver(savedId, API, setStatus, (id) => onCreatedRef.current?.(id));
    return saverRef.current.save(payload);
  }
  return { save, status };
}
