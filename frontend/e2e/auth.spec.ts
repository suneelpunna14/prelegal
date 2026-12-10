import { expect, test, type Page } from "@playwright/test";
import { DEV, signInAs, trackErrors, uniqueUser } from "./helpers";

// Accounts live in the backend, which the dev server does not have.
test.skip(DEV, "the dev server has no backend");

const emailInput = (page: Page) => page.getByRole("textbox", { name: /email/i });
const passwordInput = (page: Page) => page.getByLabel(/password/i);
const nameInput = (page: Page) => page.getByRole("textbox", { name: /full name/i });

async function signUpWithForm(page: Page, user = uniqueUser()) {
  await page.goto("/signup/");
  await nameInput(page).fill(user.name);
  await emailInput(page).fill(user.email);
  await passwordInput(page).fill(user.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/draft\/$/);
  return user;
}

async function signOutWithMenu(page: Page, name: string) {
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login\/$/);
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("Landing page", () => {
  test("introduces Prelegal to signed-out visitors, with ways in", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page).toHaveTitle("Prelegal: AI-assisted legal agreements");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Draft standard agreements");
    await expect(page.getByRole("heading", { name: "11 agreements, ready to draft" })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText("Common Paper");

    await page.getByRole("link", { name: "Create a free account" }).click();
    await expect(page).toHaveURL(/\/signup\/$/);
    await expect(page.getByRole("heading", { name: "Create your account", level: 1 })).toBeVisible();
    await page.getByRole("link", { name: "Sign in" }).last().click();
    await expect(page).toHaveURL(/\/login\/$/);
    await expect(page.getByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("sends a signed-in user from the landing page to their documents", async ({ page }) => {
    await signInAs(page);
    await page.goto("/");
    await expect(page).toHaveURL(/\/documents\/$/);
  });
});

test.describe("Accounts", () => {
  test("keeps signed-out visitors out of the app", async ({ page }) => {
    for (const path of ["/draft/", "/documents/", "/draft/?id=1"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login\/$/);
    }
    await expect(page.getByRole("heading", { name: "Draft an Agreement" })).toHaveCount(0);
  });

  test("signs up, stays signed in, signs out and signs back in", async ({ page }) => {
    const errors = trackErrors(page);
    const user = await signUpWithForm(page);
    await expect(page.getByRole("banner")).toContainText(user.name);
    await expect(page.getByRole("heading", { name: "Draft an Agreement" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("banner")).toContainText(user.name);
    await page.goto("/login/");
    await expect(page).toHaveURL(/\/documents\/$/);

    await signOutWithMenu(page, user.name);
    await page.goto("/documents/");
    await expect(page).toHaveURL(/\/login\/$/);

    await emailInput(page).fill(user.email.toUpperCase());
    await passwordInput(page).fill(user.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/documents\/$/);
    await expect(page.getByRole("heading", { name: "My documents", level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("shows validation errors before contacting the server", async ({ page }) => {
    await page.goto("/signup/");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
    await expect(nameInput(page)).toBeFocused();
  });

  test("refuses a wrong password and an email that is already registered", async ({ page }) => {
    const user = await signUpWithForm(page);
    await signOutWithMenu(page, user.name);

    await emailInput(page).fill(user.email);
    await passwordInput(page).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Incorrect email or password.");
    await expect(page).toHaveURL(/\/login\/$/);

    await page.goto("/signup/");
    await nameInput(page).fill("Someone Else");
    await emailInput(page).fill(user.email);
    await passwordInput(page).fill("another-password");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("already exists");
  });

  test("works with the keyboard alone", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop concern");
    const user = uniqueUser();
    await page.goto("/signup/");
    await nameInput(page).focus();
    await page.keyboard.type(user.name);
    await page.keyboard.press("Tab");
    await page.keyboard.type(user.email);
    await page.keyboard.press("Tab");
    await expect(passwordInput(page)).toBeFocused();
    await page.keyboard.type(user.password);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/draft\/$/);
  });

  test("lays out the public pages without horizontal scrolling", async ({ page }) => {
    for (const path of ["/", "/login/", "/signup/"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("Served app", () => {
  test("smoke: reports healthy and shows a not-found page for unknown paths", async ({ page, request }) => {
    const health = await request.get("/api/health");
    expect(await health.json()).toEqual({ status: "ok" });

    const response = await page.goto("/no-such-page/");
    expect(response?.status()).toBe(404);
  });

  test("redirects page URLs without a trailing slash", async ({ page }) => {
    await signInAs(page);
    await page.goto("/draft");
    await expect(page).toHaveURL(/\/draft\/$/);
    await expect(page.getByRole("heading", { name: "Draft an Agreement" })).toBeVisible();
  });
});
