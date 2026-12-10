import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { NdaUpdates } from "../lib/ndaChat";
import { ndaTurn } from "../test/ndaUpdates";
import { pdfText } from "../test/pdfText";
import { signInAs, TEST_USER, trackErrors } from "./helpers";

const preview = (page: Page) => page.locator("article.nda-document");
const chatLog = (page: Page) => page.getByRole("log", { name: "Conversation with the assistant" });
const messageBox = (page: Page) => page.getByRole("textbox", { name: "Message" });
const alertInMain = (page: Page) => page.getByRole("main").getByRole("alert");

interface Turn {
  reply: string;
  updates?: Partial<NdaUpdates>;
}

/**
 * Answers POST /api/nda/chat with the given turns, one per message, instead of
 * calling the LLM. Returns the request bodies the page sent.
 */
async function mockAssistant(page: Page, turns: Turn[]) {
  const requests: { messages: { role: string; content: string }[]; values: Record<string, unknown>; today: string }[] = [];
  await page.route("**/api/nda/chat", async (route) => {
    requests.push(route.request().postDataJSON());
    const turn = turns.shift();
    if (!turn) return route.fulfill({ status: 502, json: { detail: "No more mocked turns." } });
    await route.fulfill({ json: ndaTurn(turn.updates, turn.reply) });
  });
  return requests;
}

/** Sends a message and waits for the assistant's reply. */
async function say(page: Page, text: string, expectedReply: string) {
  await messageBox(page).fill(text);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(chatLog(page)).toContainText(expectedReply);
}

const party = (company: string, name: string, title: string, noticeAddress: string) => ({ company, name, title, noticeAddress });

/** A conversation that fills in every field. */
const FULL_CONVERSATION: (Turn & { say: string })[] = [
  {
    say: "Acme Inc and Globex LLC, exploring a joint go-to-market partnership.",
    reply: "Who signs for each company, and where should notices go?",
    updates: {
      purpose: "Exploring a joint go-to-market partnership.",
      party1: party("Acme Inc", "", "", ""),
      party2: party("Globex LLC", "", "", ""),
    },
  },
  {
    say: "Jane Doe, CEO, jane@acme.test for Acme; John Roe, CTO, 1 Main St, Springfield for Globex.",
    reply: "Thanks. What terms and which state's law?",
    updates: {
      party1: party("Acme Inc", "Jane Doe", "CEO", "jane@acme.test"),
      party2: party("Globex LLC", "John Roe", "CTO", "1 Main St, Springfield"),
    },
  },
  {
    say: "Effective January 15, 2027, 2 years, confidentiality forever, Delaware law, New Castle courts. Delete section 3 and amend section 5.",
    reply: "All required fields are filled. Review the preview and click Download PDF.",
    updates: {
      effectiveDate: "2027-01-15",
      mndaTerm: "expires",
      mndaTermYears: 2,
      confidentialityTerm: "perpetual",
      governingLaw: "Delaware",
      jurisdiction: "New Castle, DE",
      modifications: "Section 3 is deleted.\nSection 5 is amended.",
    },
  },
];

async function chatThroughEverything(page: Page) {
  const requests = await mockAssistant(page, FULL_CONVERSATION.map(({ reply, updates }) => ({ reply, updates })));
  await page.goto("/nda/");
  for (const turn of FULL_CONVERSATION) await say(page, turn.say, turn.reply);
  return requests;
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  return file;
}

test.describe("Mutual NDA creator", () => {
  test.beforeEach(({ page }) => signInAs(page));

  test("opens with the assistant's greeting, today's date and no console errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");

    await expect(page).toHaveTitle("Mutual NDA Creator | Prelegal");
    await expect(page.getByRole("heading", { name: "Mutual NDA Creator" })).toBeVisible();
    await expect(chatLog(page)).toContainText("I'll help you draft a Mutual NDA");
    const today = await page.evaluate(() =>
      new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
    );
    await expect(preview(page)).toContainText(`Effective Date ${today}`);
    await expect(preview(page).getByRole("heading", { name: "Mutual Non-Disclosure Agreement", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    await expect(page.getByRole("banner")).toContainText(TEST_USER.name);
    expect(errors).toEqual([]);
  });

  test("fills every field in the live preview from the conversation", async ({ page }) => {
    const errors = trackErrors(page);
    const requests = await chatThroughEverything(page);

    const doc = preview(page);
    await expect(doc).toContainText("Exploring a joint go-to-market partnership.");
    await expect(doc).toContainText("January 15, 2027");
    await expect(doc).toContainText("Expires 2 years from Effective Date.");
    await expect(doc).toContainText("Governing Law: Delaware");
    await expect(doc).toContainText("Jurisdiction: New Castle, DE");
    await expect(doc).toContainText("Section 3 is deleted.");
    for (const value of ["Acme Inc", "Jane Doe", "CEO", "jane@acme.test", "Globex LLC", "John Roe", "CTO", "1 Main St, Springfield"]) {
      await expect(doc.getByRole("cell", { name: value, exact: true })).toBeVisible();
    }
    const checked = await doc.getByRole("checkbox").evaluateAll((boxes) => boxes.map((b) => (b as HTMLInputElement).checked));
    expect(checked).toEqual([true, false, false, true]);

    // Each request carries the whole conversation and the values as they stood.
    expect(requests.map((r) => r.messages.length)).toEqual([2, 4, 6]);
    expect(requests[0].today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(requests[2].values).toMatchObject({ party1: { name: "Jane Doe" }, governingLaw: "" });
    expect(errors).toEqual([]);
  });

  test("downloads a PDF containing the agreed terms", async ({ page }) => {
    const errors = trackErrors(page);
    await chatThroughEverything(page);

    const file = await download(page);
    expect(file.suggestedFilename()).toBe("Mutual-NDA.pdf");
    const bytes = await readFile((await file.path())!);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const text = await pdfText(bytes);
    for (const expected of [
      "Exploring a joint go-to-market partnership.",
      "January 15, 2027",
      "[X] Expires 2 years from Effective Date.",
      "[ ] Continues until terminated",
      "[X] In perpetuity.",
      "Governing Law: Delaware",
      "Jurisdiction: New Castle, DE",
      "Section 3 is deleted.",
      "Section 5 is amended.",
      "Jane Doe",
      "Globex LLC",
      "1 Main St, Springfield",
    ]) {
      expect(text).toContain(expected);
    }
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test("blocks downloading an incomplete agreement and says what the assistant still needs", async ({ page }) => {
    const errors = trackErrors(page);
    let downloaded = false;
    page.on("download", () => (downloaded = true));
    const requests = await mockAssistant(page, FULL_CONVERSATION.map(({ reply, updates }) => ({ reply, updates })));
    await page.goto("/nda/");

    await page.getByRole("button", { name: "Download PDF" }).click();

    await expect(alertInMain(page)).toHaveText(
      "Complete 8 required fields before downloading the PDF. Tell the assistant the governing law, jurisdiction, " +
        "Party 1 company, Party 1 signer's name, Party 1 notice address, Party 2 company, Party 2 signer's name, Party 2 notice address.",
    );
    await expect(messageBox(page)).toBeFocused();

    for (const turn of FULL_CONVERSATION) await say(page, turn.say, turn.reply);
    await expect(alertInMain(page)).toHaveCount(0);
    expect(requests).toHaveLength(3);
    expect(downloaded).toBe(false);
    expect(errors).toEqual([]);
  });

  test("explains when the assistant is not configured and keeps the message", async ({ page, request }) => {
    // No mock: the e2e server runs without OPENROUTER_API_KEY.
    const probe = await request.post("/api/nda/chat", {
      data: { messages: [{ role: "user", content: "hi" }], values: {}, today: "2026-12-10" },
    });
    test.skip(probe.status() !== 503, "the running server has an API key");

    await page.goto("/nda/");
    await messageBox(page).fill("Acme and Globex");
    await messageBox(page).press("Enter");

    await expect(alertInMain(page)).toContainText("The AI assistant is not configured.");
    await expect(messageBox(page)).toHaveValue("Acme and Globex");
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  test("renders Polish, Cyrillic and Greek names in the downloaded PDF", async ({ page }) => {
    const errors = trackErrors(page);
    await chatThroughEverything(page);
    await mockAssistant(page, [
      {
        reply: "Updated.",
        // null leaves the other party details as they are ("" would clear them).
        updates: {
          party1: { company: "Spółka z o.o.", name: "Łukasz Żółć", title: null, noticeAddress: null },
          party2: { company: null, name: "Иван Петров", title: null, noticeAddress: null },
          jurisdiction: "Αθήνα",
        },
      },
    ]);
    await say(page, "Change the names", "Updated.");
    await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);

    const text = await pdfText(await readFile((await (await download(page)).path())!));
    for (const s of ["Łukasz Żółć", "Spółka z o.o.", "Иван Петров", "Jurisdiction: Αθήνα"]) expect(text).toContain(s);
    expect(errors).toEqual([]);
  });

  test("warns before downloading text the PDF font cannot draw", async ({ page }) => {
    await mockAssistant(page, [{ reply: "Got it.", updates: { party2: party("株式会社テスト", "", "", "") } }]);
    await page.goto("/nda/");
    await say(page, "株式会社テスト", "Got it.");
    await expect(page.getByRole("main").getByRole("status")).toContainText("株 式 会 社 テ ス ト");
  });

  test("shows hostile input as plain text", async ({ page }) => {
    const errors = trackErrors(page);
    const payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>[link](javascript:window.__xss=1)';
    await mockAssistant(page, [
      { reply: payload, updates: { purpose: payload, party1: party("Pipe | Co", "", "", "") } },
    ]);
    await page.goto("/nda/");
    await page.evaluate(() => ((window as unknown as { __xss: number }).__xss = 0));

    await say(page, payload, "[link](javascript:window.__xss=1)");

    await expect(preview(page)).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(preview(page).getByRole("cell", { name: "Pipe | Co", exact: true })).toBeVisible();
    expect(await page.locator("main").locator("img, script, a[href^='javascript']").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __xss: number }).__xss)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("can be used with only the keyboard", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop concern");
    await mockAssistant(page, [{ reply: "Which state's law?", updates: { party1: party("Acme Inc", "", "", "") } }]);
    await page.goto("/nda/");

    await messageBox(page).focus();
    await page.keyboard.type("Acme Inc");
    await page.keyboard.press("Enter");
    await expect(chatLog(page)).toContainText("Which state's law?");
    await expect(preview(page).getByRole("cell", { name: "Acme Inc", exact: true })).toBeVisible();
    await expect(messageBox(page)).toBeFocused();

    // The scrollable preview pane can be reached and scrolled with the keyboard.
    const pane = page.getByRole("region", { name: "Agreement preview" });
    await pane.focus();
    await expect(pane).toBeFocused();
    await page.keyboard.press("PageDown");
    await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test("lays out without horizontal scrolling", async ({ page }) => {
    await page.goto("/nda/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Download PDF" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
    await expect(messageBox(page)).toBeVisible();
  });
});
