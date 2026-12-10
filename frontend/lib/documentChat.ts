/**
 * The request to the drafting assistant (POST /api/chat, backend/app/chat.py).
 *
 * The backend is stateless: each request carries the conversation, the document
 * chosen so far (null until the assistant knows) and that document's values.
 */

import type { ChatMessage } from "./chat";
import { ApiError } from "./http";
import { authedRequest } from "./session";

export const GREETING =
  "Hi! I'll help you draft a legal agreement, such as an NDA, a cloud service agreement or a data processing agreement. What would you like to put in place, and with whom?";

export interface ChatTurn {
  reply: string;
  /** The document being drafted, or null while the assistant is still finding out. */
  documentType: string | null;
  /** Field changes for `documentType` (null fields stay as they are); null while no document is chosen. */
  updates: Record<string, unknown> | null;
}

const COULD_NOT_RESPOND = "The assistant could not respond. Please try again.";

/**
 * How many of the latest messages are sent (the backend accepts up to 50). Older
 * ones can go: the current values tell the assistant everything agreed so far.
 */
export const MAX_HISTORY = 40;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * Asks the assistant for its next message, given the conversation so far and the
 * document as it stands. Throws ApiError with a message for the user; a 401 also
 * signs the user out (the session ended, e.g. the server restarted).
 */
export async function requestTurn(
  messages: ChatMessage[],
  documentType: string | null,
  values: object,
  today: string,
): Promise<ChatTurn> {
  const data = await authedRequest<unknown>("/api/chat", {
    method: "POST",
    body: { messages: messages.slice(-MAX_HISTORY), documentType, values, today },
    networkError: "Could not reach the assistant. Check your connection and try again.",
    fallbackError: COULD_NOT_RESPOND,
  });
  if (
    !isObject(data) ||
    typeof data.reply !== "string" ||
    !data.reply.trim() ||
    !(typeof data.documentType === "string" || data.documentType === null) ||
    !(isObject(data.updates) || data.updates === null)
  ) {
    throw new ApiError(502, COULD_NOT_RESPOND);
  }
  return { reply: data.reply, documentType: data.documentType, updates: data.updates };
}
