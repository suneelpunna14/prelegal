/**
 * The request to the drafting assistant (POST /api/chat, backend/app/chat.py).
 *
 * The backend is stateless: each request carries the conversation, the document
 * chosen so far (null until the assistant knows) and that document's values.
 */

import type { ChatMessage } from "./chat";
import { expireSession } from "./session";

export const GREETING =
  "Hi! I'll help you draft a legal agreement, such as an NDA, a cloud service agreement or a data processing agreement. What would you like to put in place, and with whom?";

export interface ChatTurn {
  reply: string;
  /** The document being drafted, or null while the assistant is still finding out. */
  documentType: string | null;
  /** Field changes for `documentType` (null fields stay as they are); null while no document is chosen. */
  updates: Record<string, unknown> | null;
}

export class ChatRequestError extends Error {}

const COULD_NOT_RESPOND = "The assistant could not respond. Please try again.";

/**
 * How many of the latest messages are sent (the backend accepts up to 50). Older
 * ones can go: the current values tell the assistant everything agreed so far.
 */
export const MAX_HISTORY = 40;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Asks the assistant for its next message, given the conversation so far and the document as it stands. */
export async function requestTurn(
  messages: ChatMessage[],
  documentType: string | null,
  values: object,
  today: string,
): Promise<ChatTurn> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.slice(-MAX_HISTORY), documentType, values, today }),
    });
  } catch {
    throw new ChatRequestError("Could not reach the assistant. Check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    // The session ended (e.g. the server restarted): the app sends the user back to sign in.
    if (response.status === 401) expireSession();
    // FastAPI errors are {"detail": "..."}; validation errors carry a list instead of a string.
    const detail = isObject(data) ? data.detail : undefined;
    throw new ChatRequestError(typeof detail === "string" ? detail : COULD_NOT_RESPOND);
  }
  if (
    !isObject(data) ||
    typeof data.reply !== "string" ||
    !data.reply.trim() ||
    !(typeof data.documentType === "string" || data.documentType === null) ||
    !(isObject(data.updates) || data.updates === null)
  ) {
    throw new ChatRequestError(COULD_NOT_RESPOND);
  }
  return { reply: data.reply, documentType: data.documentType, updates: data.updates };
}
