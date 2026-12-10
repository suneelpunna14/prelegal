/** One message in a conversation with the AI assistant. */
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Longest message the backend accepts (MAX_MESSAGE_LENGTH in backend/app/llm.py). */
export const MAX_MESSAGE_LENGTH = 4000;
