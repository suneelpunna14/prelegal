import { expect, test, type Page } from "@playwright/test";
import { signInAs, TEST_USER, trackErrors } from "./helpers";

const nameInput = (page: Page) => page.getByRole("textbox", { name: /name/i });
const emailInput = (page: Page) => page.getByRole("textbox", { name: /email/i });
const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in" });

async function signInWithForm(page: Page) {
  await page.goto("/login/");
  await nameInput(page).fill(TEST_USER.name);
  await emailInput(page).fill(TEST_USER.email);
  await signInButton(page).click();
  await expect(page).toHaveURL(/\/draft\/$/);
}

test.describe("Sign in", () => {
  test("sends a signed-out visitor from the home page to sign in", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login\/$/);
    await expect(page).toHaveTitle("Sign in | Prelegal");
    await expect(page.getByRole("heading", { name: "Sign in to Prelegal", level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("keeps signed-out visitors out of the drafting page", async ({ page }) => {
    await page.goto("/draft/");
    await expect(page).toHaveURL(/\/login\/$/);
    await expect(page.getByRole("heading", { name: "Draft an Agreement" })).toHaveCount(0);
  });

  test("shows errors for missing or invalid details", async ({ page }) => {
    await page.goto("/login/");
    await signInButton(page).click();
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(nameInput(page)).toBeFocused();

    await nameInput(page).fill("Jane");
    await emailInput(page).fill("not-an-email");
    await signInButton(page).click();
    await expect(page.getByText(/valid email/)).toBeVisible();
    await expect(emailInput(page)).toBeFocused();
    await expect(page).toHaveURL(/\/login\/$/);
  });

  test("signs in, stays signed in, and signs out", async ({ page }) => {
    const errors = trackErrors(page);
    await signInWithForm(page);
    await expect(page.getByRole("banner")).toContainText(TEST_USER.name);
    await expect(page.getByRole("heading", { name: "Draft an Agreement" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("banner")).toContainText(TEST_USER.name);
    await page.goto("/");
    await expect(page).toHaveURL(/\/draft\/$/);
    await page.goto("/login/");
    await expect(page).toHaveURL(/\/draft\/$/);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\/$/);
    await page.goto("/draft/");
    await expect(page).toHaveURL(/\/login\/$/);
    expect(errors).toEqual([]);
  });

  test("works with the keyboard alone", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop concern");
    await page.goto("/login/");
    await nameInput(page).focus();
    await page.keyboard.type(TEST_USER.name);
    await page.keyboard.press("Tab");
    await expect(emailInput(page)).toBeFocused();
    await page.keyboard.type(TEST_USER.email);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/draft\/$/);
  });

  test("lays out without horizontal scrolling", async ({ page }) => {
    await page.goto("/login/");
    await expect(signInButton(page)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("Served app", () => {
  test("smoke: reports healthy and shows a not-found page for unknown paths", async ({ page, request }) => {
    test.skip(!!process.env.E2E_DEV, "the dev server has no backend");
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
