import type { Page } from "@playwright/test";
import { SESSION_KEY } from "../lib/session";

export const TEST_USER = { name: "Jane Tester", email: "jane@test.example" };

/** Collects console errors and uncaught exceptions so each test can assert there were none. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/**
 * Signs the test user in before the first page loads, without going through the
 * sign-in form. Seeds only once per tab, so signing out or reloading is not undone.
 */
export async function signInAs(page: Page, user = TEST_USER) {
  await page.addInitScript(
    ({ key, session }) => {
      if (sessionStorage.getItem("e2e.seeded")) return;
      sessionStorage.setItem("e2e.seeded", "1");
      localStorage.setItem(key, JSON.stringify(session));
    },
    { key: SESSION_KEY, session: user },
  );
}
