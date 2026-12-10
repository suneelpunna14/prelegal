import { expect, type Page } from "@playwright/test";
import type { ChatTurn } from "../lib/documentChat";

/** The dev server (E2E_DEV=1) has no backend, so the API is answered in the browser instead. */
export const DEV = !!process.env.E2E_DEV;

export const TEST_USER = { name: "Jane Tester" };
export const TEST_PASSWORD = "e2e-password-1";

/**
 * A new account's details. The e2e database lives as long as the server, and the
 * tests run in parallel, so every email is unique.
 */
export function uniqueUser(name = TEST_USER.name) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return { name, email: `e2e.${id}@test.example`, password: TEST_PASSWORD };
}

/** Collects console errors and uncaught exceptions so each test can assert there were none. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/**
 * Signs a new user up through the API before the first page loads, without going
 * through the form. page.request shares the browser's cookies, so the session
 * cookie it receives signs the page in. Returns the user.
 */
export async function signInAs(page: Page, user = uniqueUser()) {
  if (DEV) {
    await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user: { name: user.name, email: user.email } } }));
    await page.route("**/api/documents**", (route) => route.fulfill({ json: { id: 1 } }));
    return user;
  }
  const response = await page.request.post("/api/auth/signup", { data: user });
  expect(response.status(), await response.text()).toBe(201);
  return user;
}

export const chatLog = (page: Page) => page.getByRole("log", { name: "Conversation with the assistant" });
export const messageBox = (page: Page) => page.getByRole("textbox", { name: "Message" });

export interface SentRequest {
  messages: { role: string; content: string }[];
  documentType: string | null;
  values: Record<string, unknown>;
  today: string;
}

/**
 * Answers POST /api/chat with the given turns, one per message, instead of
 * calling the LLM. Returns the request bodies the page sent.
 */
export async function mockAssistant(page: Page, turns: ChatTurn[]) {
  const requests: SentRequest[] = [];
  await page.route("**/api/chat", async (route) => {
    requests.push(route.request().postDataJSON());
    const turn = turns.shift();
    if (!turn) return route.fulfill({ status: 502, json: { detail: "No more mocked turns." } });
    await route.fulfill({ json: turn });
  });
  return requests;
}

/** Sends a message and waits for the assistant's reply. */
export async function say(page: Page, text: string, expectedReply: string) {
  await messageBox(page).fill(text);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(chatLog(page)).toContainText(expectedReply);
}

