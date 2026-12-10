"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { MAX_MESSAGE_LENGTH, type ChatMessage } from "@/lib/chat";
import { ErrorAlert, inputClass, submitButtonClass } from "./FormField";

interface ChatPanelProps {
  /** The assistant's opening message, shown before the user says anything. */
  greeting: string;
  /**
   * Returns the assistant's reply to the conversation (which ends with the user's
   * new message). A rejected promise's message is shown to the user.
   */
  respond: (history: ChatMessage[]) => Promise<string>;
  /** False while the panel cannot send yet (e.g. before the page has hydrated). */
  ready?: boolean;
  /** The message box, for a caller that wants to focus it (e.g. to send the user back to the chat). */
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  /** A conversation to continue (e.g. a saved draft's); otherwise it starts with the greeting. */
  initialMessages?: ChatMessage[];
}

/**
 * A chat with an assistant: the conversation, a "thinking" indicator, errors and a
 * message box. Enter sends; Shift+Enter starts a new line. Once the assistant has
 * answered (or failed to), focus returns to the message box, ready for the next
 * message, even if the user clicked Send. Knows nothing about
 * documents: the caller decides what a reply does through `respond`.
 */
export function ChatPanel({ greeting, respond, ready = true, inputRef, initialMessages }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initialMessages?.length ? initialMessages : [{ role: "assistant", content: greeting }],
  );
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const ownInputRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? ownInputRef;

  // Keep the newest message in view.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, pending]);

  const canSend = ready && !pending && input.trim() !== "";

  async function send() {
    if (!canSend) return;
    const text = input.trim();
    const history: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(history);
    setInput("");
    setError(null);
    setPending(true);
    try {
      const reply = await respond(history);
      setMessages([...history, { role: "assistant", content: reply }]);
    } catch (err) {
      // Take the message back so the user can send it again as it is, or edit it.
      setMessages(messages);
      setInput(text);
      setError(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");
    } finally {
      setPending(false);
      textareaRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div
        ref={logRef}
        role="log"
        aria-label="Conversation with the assistant"
        tabIndex={0}
        className="flex max-h-[60dvh] min-h-64 flex-1 flex-col gap-3 overflow-y-auto rounded-lg border border-gray-200 bg-white p-4 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:max-h-none"
      >
        {messages.map((message, i) => (
          <p
            key={i}
            className={
              message.role === "user"
                ? "max-w-[85%] self-end whitespace-pre-wrap rounded-lg rounded-br-sm bg-primary-dark px-3 py-2 text-sm text-white"
                : "max-w-[85%] self-start whitespace-pre-wrap rounded-lg rounded-bl-sm bg-gray-100 px-3 py-2 text-sm text-navy"
            }
          >
            <span className="sr-only">{message.role === "user" ? "You: " : "Assistant: "}</span>
            {message.content}
          </p>
        ))}
        {pending && <p className="self-start px-3 py-2 text-sm italic text-muted">Assistant is thinking…</p>}
      </div>

      {error && <ErrorAlert>{error}</ErrorAlert>}

      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <label htmlFor="chat-message" className="sr-only">
          Message
        </label>
        <textarea
          id="chat-message"
          ref={textareaRef}
          rows={2}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Type your answer…"
          className={`${inputClass} resize-none`}
        />
        <button type="submit" disabled={!canSend} className={submitButtonClass}>
          Send
        </button>
      </form>
    </div>
  );
}
