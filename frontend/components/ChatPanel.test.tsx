// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/chat";
import { ChatPanel } from "./ChatPanel";

const log = () => screen.getByRole("log", { name: "Conversation with the assistant" });
const box = () => screen.getByRole("textbox", { name: "Message" });
const sendButton = () => screen.getByRole("button", { name: "Send" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

describe("ChatPanel", () => {
  it("opens with the greeting and an empty message box", () => {
    render(<ChatPanel greeting="Hi there!" respond={vi.fn()} />);
    expect(log()).toHaveTextContent("Assistant: Hi there!");
    expect(box()).toHaveValue("");
    expect(sendButton()).toBeDisabled();
  });

  it("sends the conversation and shows the reply", async () => {
    const user = userEvent.setup();
    const respond = vi.fn<(history: ChatMessage[]) => Promise<string>>().mockResolvedValue("Who signs for Acme?");
    render(<ChatPanel greeting="Hi there!" respond={respond} />);

    await user.type(box(), "  Acme and Globex  ");
    await user.click(sendButton());

    expect(respond).toHaveBeenCalledWith([
      { role: "assistant", content: "Hi there!" },
      { role: "user", content: "Acme and Globex" },
    ]);
    expect(await within(log()).findByText("Who signs for Acme?")).toBeInTheDocument();
    expect(log()).toHaveTextContent("You: Acme and Globex");
    expect(box()).toHaveValue("");
  });

  it("sends with Enter and adds a line with Shift+Enter", async () => {
    const user = userEvent.setup();
    const respond = vi.fn().mockResolvedValue("Thanks");
    render(<ChatPanel greeting="Hi" respond={respond} />);

    await user.type(box(), "line one{Shift>}{Enter}{/Shift}line two");
    expect(respond).not.toHaveBeenCalled();
    expect(box()).toHaveValue("line one\nline two");

    await user.keyboard("{Enter}");
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond.mock.calls[0][0].at(-1)).toEqual({ role: "user", content: "line one\nline two" });
  });

  it("does not send empty messages", async () => {
    const user = userEvent.setup();
    const respond = vi.fn();
    render(<ChatPanel greeting="Hi" respond={respond} />);
    await user.type(box(), "   {Enter}");
    expect(respond).not.toHaveBeenCalled();
    expect(sendButton()).toBeDisabled();
  });

  it("shows the assistant is thinking and allows one message at a time", async () => {
    const user = userEvent.setup();
    const reply = deferred<string>();
    const respond = vi.fn().mockReturnValue(reply.promise);
    render(<ChatPanel greeting="Hi" respond={respond} />);

    await user.type(box(), "first{Enter}");
    expect(log()).toHaveTextContent("Assistant is thinking…");
    await user.type(box(), "second{Enter}");
    expect(sendButton()).toBeDisabled();
    expect(respond).toHaveBeenCalledTimes(1);

    await act(async () => reply.resolve("Got it"));
    expect(log()).not.toHaveTextContent("Assistant is thinking…");
    expect(sendButton()).toBeEnabled(); // "second" is still in the box, ready to send
  });

  it("on failure shows the error and gives the message back to retry", async () => {
    const user = userEvent.setup();
    const respond = vi.fn().mockRejectedValueOnce(new Error("The AI assistant is not configured.")).mockResolvedValueOnce("Hello!");
    render(<ChatPanel greeting="Hi" respond={respond} />);

    await user.type(box(), "Acme and Globex{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("The AI assistant is not configured.");
    expect(box()).toHaveValue("Acme and Globex");
    expect(log()).not.toHaveTextContent("You: Acme and Globex");

    await user.click(sendButton());
    expect(await within(log()).findByText("Hello!")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(respond.mock.calls[1][0]).toHaveLength(2); // greeting + the message, not sent twice
  });

  it("waits until it is ready before sending", async () => {
    const user = userEvent.setup();
    const respond = vi.fn().mockResolvedValue("ok");
    const { rerender } = render(<ChatPanel greeting="Hi" respond={respond} ready={false} />);
    await user.type(box(), "hello{Enter}");
    expect(respond).not.toHaveBeenCalled();

    rerender(<ChatPanel greeting="Hi" respond={respond} ready />);
    await user.click(sendButton());
    expect(respond).toHaveBeenCalledTimes(1);
  });

  it("shows message text literally, never as HTML", async () => {
    const user = userEvent.setup();
    render(<ChatPanel greeting="Hi" respond={vi.fn().mockResolvedValue('<img src=x onerror="alert(1)">')} />);
    await user.type(box(), "<b>bold</b>{Enter}");
    expect(await within(log()).findByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
    expect(log()).toHaveTextContent("<b>bold</b>");
    expect(log().querySelector("img, b")).toBeNull();
  });

  it("puts the cursor back in the message box once the reply arrives, even after clicking Send", async () => {
    const user = userEvent.setup();
    const reply = deferred<string>();
    render(<ChatPanel greeting="Hi" respond={vi.fn().mockReturnValue(reply.promise)} />);

    await user.type(box(), "Acme and Globex");
    await user.click(sendButton());
    expect(box()).not.toHaveFocus();

    await act(async () => reply.resolve("Who signs for Acme?"));
    expect(box()).toHaveFocus();
  });

  it("puts the cursor back in the message box after an error too", async () => {
    const user = userEvent.setup();
    render(<ChatPanel greeting="Hi" respond={vi.fn().mockRejectedValue(new Error("Down"))} />);
    await user.type(box(), "hello");
    await user.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Down");
    expect(box()).toHaveFocus();
  });

  it("focuses through the caller's ref when one is given", async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLTextAreaElement>();
    render(<ChatPanel greeting="Hi" respond={vi.fn().mockResolvedValue("ok")} inputRef={ref} />);
    expect(ref.current).toBe(box());
    await user.type(box(), "hello");
    await user.click(sendButton());
    await within(log()).findByText("ok");
    expect(box()).toHaveFocus();
  });
});
