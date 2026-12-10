import { expect, test, type Page } from "@playwright/test";
import { fieldsTurn, ndaTurn } from "../test/turns";
import { chatLog, DEV, mockAssistant, say, signInAs, trackErrors, uniqueUser } from "./helpers";

// Saving needs the backend, which the dev server does not have.
test.skip(DEV, "the dev server has no backend");

const CSA_TITLE = "Cloud Service Agreement: Acme Inc & Globex LLC";
const CSA_TURN = fieldsTurn(
  "cloud-service-agreement",
  { "customer.company": "Acme Inc", "provider.company": "Globex LLC", cloudService: "Globex Analytics" },
  "Got it. What are the fees?",
);
const FEES_TURN = fieldsTurn("cloud-service-agreement", { fees: "$12,000 per year" }, "Noted. Which state's law?");

const savedList = (page: Page) => page.getByRole("list", { name: "Saved documents" });
const preview = (page: Page) => page.locator("article.legal-document");

/** Drafts a Cloud Service Agreement in one reply and waits until it is saved. Returns its id. */
async function draftCsa(page: Page): Promise<number> {
  await mockAssistant(page, [CSA_TURN, FEES_TURN]);
  await page.goto("/draft/");
  await say(page, "Acme subscribes to Globex Analytics", CSA_TURN.reply);
  await expect(page.getByText("Saved to My documents")).toBeVisible();
  // The address now reopens this draft.
  await expect(page).toHaveURL(/\/draft\/\?id=\d+$/);
  return Number(new URL(page.url()).searchParams.get("id"));
}

test.describe("Saved documents", () => {
  test("shows the disclaimer, and an empty list for a new account", async ({ page }) => {
    const errors = trackErrors(page);
    await signInAs(page);
    await page.goto("/draft/");
    await expect(page.getByRole("note")).toContainText("drafts and are subject to legal review");

    await page.getByRole("link", { name: "My documents" }).click();
    await expect(page).toHaveURL(/\/documents\/$/);
    await expect(page.getByRole("heading", { name: "No documents yet" })).toBeVisible();
    await page.getByRole("link", { name: "Draft your first agreement" }).click();
    await expect(page).toHaveURL(/\/draft\/$/);
    expect(errors).toEqual([]);
  });

  test("saves a draft as the user chats, lists it, and reopens it to carry on", async ({ page }) => {
    const errors = trackErrors(page);
    await signInAs(page);
    const id = await draftCsa(page);

    // Another reply updates the same record.
    await say(page, "$12,000 a year", FEES_TURN.reply);
    await expect(page).toHaveURL(new RegExp(`\\?id=${id}$`));

    await page.getByRole("link", { name: "My documents" }).click();
    const items = savedList(page).getByRole("listitem");
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(CSA_TITLE);
    await expect(items.first()).toContainText("In progress");

    await page.getByRole("link", { name: `Open ${CSA_TITLE}` }).click();
    await expect(page).toHaveURL(new RegExp(`/draft/\\?id=${id}$`));
    await expect(chatLog(page)).toContainText("Acme subscribes to Globex Analytics");
    await expect(chatLog(page)).toContainText(FEES_TURN.reply);
    await expect(page.getByRole("heading", { name: "Preview: Cloud Service Agreement" })).toBeVisible();
    await expect(preview(page)).toContainText("$12,000 per year");

    // Continuing it keeps saving to the same record.
    await mockAssistant(page, [fieldsTurn("cloud-service-agreement", { governingLaw: "Delaware" }, "Delaware it is.")]);
    await say(page, "Delaware", "Delaware it is.");
    await expect(page.getByText("Saved to My documents")).toBeVisible();
    await page.reload();
    await expect(chatLog(page)).toContainText("Delaware it is.");
    await expect(preview(page)).toContainText("Delaware");

    await page.goto("/documents/");
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("marks a document complete once every required field is filled", async ({ page }) => {
    await signInAs(page);
    await mockAssistant(page, [
      ndaTurn(
        {
          governingLaw: "Delaware",
          jurisdiction: "New Castle, DE",
          party1: { company: "Acme Inc", name: "Jane Doe", title: "CEO", noticeAddress: "jane@acme.test" },
          party2: { company: "Globex LLC", name: "John Roe", title: "CTO", noticeAddress: "john@globex.test" },
        },
        "All required fields are filled.",
      ),
    ]);
    await page.goto("/draft/");
    await say(page, "An NDA between Acme and Globex with all the details", "All required fields are filled.");
    await expect(page.getByText("Saved to My documents")).toBeVisible();

    await page.goto("/documents/");
    const item = savedList(page).getByRole("listitem").first();
    await expect(item).toContainText("Mutual Non-Disclosure Agreement: Acme Inc & Globex LLC");
    await expect(item).toContainText("Complete");
  });

  test("starts afresh from New document", async ({ page }) => {
    await signInAs(page);
    await draftCsa(page);
    await page.getByRole("link", { name: "New document" }).click();
    await expect(page).toHaveURL(/\/draft\/$/);
    await expect(chatLog(page)).not.toContainText("Acme subscribes");
    await expect(page.getByRole("region", { name: "Documents I can draft" })).toBeVisible();
  });

  test("deletes a document", async ({ page }) => {
    await signInAs(page);
    await draftCsa(page);
    await page.goto("/documents/");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: `Delete ${CSA_TITLE}` }).click();
    await expect(page.getByRole("heading", { name: "No documents yet" })).toBeVisible();
  });

  test("keeps each user's documents private", async ({ page, browser }) => {
    await signInAs(page);
    const id = await draftCsa(page);

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signInAs(otherPage, uniqueUser("John Roe"));
    await otherPage.goto("/documents/");
    await expect(otherPage.getByRole("heading", { name: "No documents yet" })).toBeVisible();
    await otherPage.goto(`/draft/?id=${id}`);
    await expect(otherPage.getByRole("heading", { name: "We couldn’t find that document" })).toBeVisible();
    await other.close();
  });

  test("lays out My documents without horizontal scrolling", async ({ page }) => {
    await signInAs(page);
    await draftCsa(page);
    await page.goto("/documents/");
    await expect(savedList(page)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
