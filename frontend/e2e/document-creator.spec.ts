import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { ChatTurn } from "../lib/documentChat";
import { fieldsTurn, ndaTurn, selectionTurn } from "../test/turns";
import { pdfText } from "../test/pdfText";
import { signInAs, TEST_USER, trackErrors } from "./helpers";

const preview = (page: Page) => page.locator("article.legal-document");
const chatLog = (page: Page) => page.getByRole("log", { name: "Conversation with the assistant" });
const messageBox = (page: Page) => page.getByRole("textbox", { name: "Message" });
const downloadButton = (page: Page) => page.getByRole("button", { name: "Download PDF" });
const alertInMain = (page: Page) => page.getByRole("main").getByRole("alert");

interface SentRequest {
  messages: { role: string; content: string }[];
  documentType: string | null;
  values: Record<string, unknown>;
  today: string;
}

/**
 * Answers POST /api/chat with the given turns, one per message, instead of
 * calling the LLM. Returns the request bodies the page sent.
 */
async function mockAssistant(page: Page, turns: ChatTurn[]) {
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
async function say(page: Page, text: string, expectedReply: string) {
  await messageBox(page).fill(text);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(chatLog(page)).toContainText(expectedReply);
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), downloadButton(page).click()]);
  return file;
}

const party = (company: string, name: string, title: string, noticeAddress: string) => ({ company, name, title, noticeAddress });

/** A conversation that chooses the Mutual NDA and fills in every field. */
const NDA_CONVERSATION: { say: string; turn: ChatTurn }[] = [
  {
    say: "We need an NDA: Acme Inc and Globex LLC, exploring a joint go-to-market partnership.",
    turn: ndaTurn(
      {
        purpose: "Exploring a joint go-to-market partnership.",
        party1: party("Acme Inc", "", "", ""),
        party2: party("Globex LLC", "", "", ""),
      },
      "Who signs for each company, and where should notices go?",
    ),
  },
  {
    say: "Jane Doe, CEO, jane@acme.test for Acme; John Roe, CTO, 1 Main St, Springfield for Globex.",
    turn: ndaTurn(
      {
        party1: party("Acme Inc", "Jane Doe", "CEO", "jane@acme.test"),
        party2: party("Globex LLC", "John Roe", "CTO", "1 Main St, Springfield"),
      },
      "Thanks. What terms and which state's law?",
    ),
  },
  {
    say: "Effective January 15, 2027, 2 years, confidentiality forever, Delaware law, New Castle courts. Delete section 3 and amend section 5.",
    turn: ndaTurn(
      {
        effectiveDate: "2027-01-15",
        mndaTerm: "expires",
        mndaTermYears: 2,
        confidentialityTerm: "perpetual",
        governingLaw: "Delaware",
        jurisdiction: "New Castle, DE",
        modifications: "Section 3 is deleted.\nSection 5 is amended.",
      },
      "All required fields are filled. Review the preview and click Download PDF.",
    ),
  },
];

async function chatThroughNda(page: Page) {
  const requests = await mockAssistant(page, NDA_CONVERSATION.map(({ turn }) => turn));
  await page.goto("/draft/");
  for (const { say: text, turn } of NDA_CONVERSATION) await say(page, text, turn.reply);
  return requests;
}

/** A Cloud Service Agreement filled in one turn. */
const CSA_TURN = fieldsTurn(
  "cloud-service-agreement",
  {
    "customer.company": "Acme Inc",
    "customer.name": "Jane Doe",
    "customer.noticeAddress": "jane@acme.test",
    "provider.company": "Globex LLC",
    "provider.name": "John Roe",
    "provider.noticeAddress": "john@globex.test",
    effectiveDate: "2027-02-01",
    cloudService: "Globex Analytics",
    subscriptionPeriod: "1 year from the Effective Date",
    fees: "$12,000 per year, invoiced annually in advance",
    generalCapAmount: "Fees paid in the prior 12 months",
    governingLaw: "Delaware",
    chosenCourts: "New Castle County, Delaware",
  },
  "All required fields are filled. Review the preview and click Download PDF.",
);

test.describe("Document creator", () => {
  test.beforeEach(({ page }) => signInAs(page));

  test("opens with the assistant's greeting and the documents it can draft, with no console errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/draft/");

    await expect(page).toHaveTitle("Draft an Agreement | Prelegal");
    await expect(page.getByRole("heading", { name: "Draft an Agreement", level: 1 })).toBeVisible();
    await expect(chatLog(page)).toContainText("I'll help you draft a legal agreement");
    const list = page.getByRole("region", { name: "Documents I can draft" });
    await expect(list.getByRole("listitem")).toHaveCount(11);
    await expect(list).toContainText("Data Processing Agreement");
    await expect(downloadButton(page)).toHaveCount(0);
    await expect(page.getByRole("banner")).toContainText(TEST_USER.name);
    expect(errors).toEqual([]);
  });

  test("sends the old NDA address to the drafting page", async ({ page }) => {
    await page.goto("/nda/");
    await expect(page).toHaveURL(/\/draft\/$/);
    await expect(page.getByRole("heading", { name: "Draft an Agreement", level: 1 })).toBeVisible();
  });

  test("explains an unsupported document, then drafts the closest one the user accepts", async ({ page }) => {
    const errors = trackErrors(page);
    const requests = await mockAssistant(page, [
      selectionTurn("I can't draft employment contracts. The closest I can draft is a Professional Services Agreement. Would that work?"),
      fieldsTurn("professional-services-agreement", { "provider.company": "Jane Consulting LLC" }, "Great. Who is the customer?"),
    ]);
    await page.goto("/draft/");

    await say(page, "I need an employment contract", "I can't draft employment contracts.");
    await expect(page.getByRole("region", { name: "Documents I can draft" })).toBeVisible();
    await say(page, "Yes, I'm Jane Consulting LLC, the contractor", "Great. Who is the customer?");

    await expect(page.getByRole("heading", { name: "Preview: Professional Services Agreement" })).toBeVisible();
    await expect(preview(page).getByRole("cell", { name: "Jane Consulting LLC", exact: true })).toBeVisible();
    expect(requests.map((r) => r.documentType)).toEqual([null, null]);
    expect(errors).toEqual([]);
  });

  test("fills every NDA field in the live preview from the conversation", async ({ page }) => {
    const errors = trackErrors(page);
    const requests = await chatThroughNda(page);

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

    // Each request carries the whole conversation, the document and the values as they stood.
    expect(requests.map((r) => r.messages.length)).toEqual([2, 4, 6]);
    expect(requests.map((r) => r.documentType)).toEqual([null, "mutual-nda", "mutual-nda"]);
    expect(requests[0].today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(requests[2].values).toMatchObject({ party1: { name: "Jane Doe" }, governingLaw: "" });
    expect(errors).toEqual([]);
  });

  test("downloads an NDA PDF containing the agreed terms", async ({ page }) => {
    const errors = trackErrors(page);
    await chatThroughNda(page);

    const file = await download(page);
    expect(file.suggestedFilename()).toBe("Mutual-Non-Disclosure-Agreement.pdf");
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
    await expect(downloadButton(page)).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test("drafts and downloads a Cloud Service Agreement with a generated cover page", async ({ page }) => {
    const errors = trackErrors(page);
    const requests = await mockAssistant(page, [CSA_TURN]);
    await page.goto("/draft/");
    await say(page, "Acme subscribes to Globex Analytics for $12,000 a year", CSA_TURN.reply);

    await expect(page.getByRole("heading", { name: "Preview: Cloud Service Agreement" })).toBeVisible();
    const doc = preview(page);
    await expect(doc.getByRole("heading", { name: "Cover Page", level: 2 })).toBeVisible();
    await expect(doc).toContainText("February 1, 2027");
    await expect(doc).toContainText("$12,000 per year, invoiced annually in advance");
    await expect(doc.getByRole("cell", { name: "Globex LLC", exact: true })).toBeVisible();
    expect(requests[0].documentType).toBeNull();

    const file = await download(page);
    expect(file.suggestedFilename()).toBe("Cloud-Service-Agreement.pdf");
    const text = await pdfText(await readFile((await file.path())!));
    for (const expected of ["Cloud Service Agreement", "Cover Page", "February 1, 2027", "Globex Analytics", "Acme Inc", "John Roe", "Access and Use."]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain("<span");
    expect(errors).toEqual([]);
  });

  test("blocks downloading an incomplete agreement and says what the assistant still needs", async ({ page }) => {
    const errors = trackErrors(page);
    let downloaded = false;
    page.on("download", () => (downloaded = true));
    const requests = await mockAssistant(page, NDA_CONVERSATION.map(({ turn }) => turn));
    await page.goto("/draft/");
    const [first, ...rest] = NDA_CONVERSATION;
    await say(page, first.say, first.turn.reply);

    await downloadButton(page).click();

    await expect(alertInMain(page)).toHaveText(
      "Complete 6 required fields before downloading the PDF. Tell the assistant the governing law, jurisdiction, " +
        "Party 1 signer's name, Party 1 notice address, Party 2 signer's name, Party 2 notice address.",
    );
    await expect(messageBox(page)).toBeFocused();

    for (const { say: text, turn } of rest) await say(page, text, turn.reply);
    await expect(alertInMain(page)).toHaveCount(0);
    expect(requests).toHaveLength(3);
    expect(downloaded).toBe(false);
    expect(errors).toEqual([]);
  });

  test("explains when the assistant is not configured and keeps the message", async ({ page, request }) => {
    // No mock: the e2e server runs without OPENROUTER_API_KEY.
    const probe = await request.post("/api/chat", {
      data: { messages: [{ role: "user", content: "hi" }], today: "2026-12-10" },
    });
    test.skip(probe.status() !== 503, "the running server has an API key");

    await page.goto("/draft/");
    await messageBox(page).fill("An NDA with Globex");
    await messageBox(page).press("Enter");

    await expect(alertInMain(page)).toContainText("The AI assistant is not configured.");
    await expect(messageBox(page)).toHaveValue("An NDA with Globex");
  });

  test("renders Polish, Cyrillic and Greek names in the downloaded PDF", async ({ page }) => {
    const errors = trackErrors(page);
    await chatThroughNda(page);
    await mockAssistant(page, [
      // null leaves the other party details as they are ("" would clear them).
      ndaTurn(
        {
          party1: { company: "Spółka z o.o.", name: "Łukasz Żółć", title: null, noticeAddress: null },
          party2: { company: null, name: "Иван Петров", title: null, noticeAddress: null },
          jurisdiction: "Αθήνα",
        },
        "Updated.",
      ),
    ]);
    await say(page, "Change the names", "Updated.");
    await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);

    const text = await pdfText(await readFile((await (await download(page)).path())!));
    for (const s of ["Łukasz Żółć", "Spółka z o.o.", "Иван Петров", "Jurisdiction: Αθήνα"]) expect(text).toContain(s);
    expect(errors).toEqual([]);
  });

  test("warns before downloading text the PDF font cannot draw", async ({ page }) => {
    await mockAssistant(page, [ndaTurn({ party2: party("株式会社テスト", "", "", "") }, "Got it.")]);
    await page.goto("/draft/");
    await say(page, "An NDA with 株式会社テスト", "Got it.");
    await expect(page.getByRole("main").getByRole("status")).toContainText("株 式 会 社 テ ス ト");
  });

  test("shows hostile input as plain text", async ({ page }) => {
    const errors = trackErrors(page);
    const payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>[link](javascript:window.__xss=1)';
    await mockAssistant(page, [
      ndaTurn({ purpose: payload, party1: party("Pipe | Co", "", "", "") }, payload),
      fieldsTurn("pilot-agreement", { product: payload, "customer.company": "Pipe | Co" }, payload + " again"),
    ]);
    await page.goto("/draft/");
    await page.evaluate(() => ((window as unknown as { __xss: number }).__xss = 0));

    await say(page, payload, "[link](javascript:window.__xss=1)");
    await expect(preview(page)).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(preview(page).getByRole("cell", { name: "Pipe | Co", exact: true })).toBeVisible();

    await say(page, "A pilot instead", "again");
    await expect(page.getByRole("heading", { name: "Preview: Pilot Agreement" })).toBeVisible();
    await expect(preview(page)).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(preview(page).getByRole("cell", { name: "Pipe | Co", exact: true })).toBeVisible();

    expect(await page.locator("main").locator("img, script, a[href^='javascript']").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __xss: number }).__xss)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("returns the cursor to the message box after the assistant answers a clicked Send", async ({ page }) => {
    await mockAssistant(page, [selectionTurn("What is the agreement for?"), selectionTurn("Which companies?")]);
    await page.goto("/draft/");

    await say(page, "I need an agreement", "What is the agreement for?");
    await expect(messageBox(page)).toBeFocused();
    // The user can answer straight away, without clicking back into the box.
    await page.keyboard.type("Sharing data with a vendor");
    await page.keyboard.press("Enter");
    await expect(chatLog(page)).toContainText("Which companies?");
    await expect(messageBox(page)).toBeFocused();
  });

  test("can be used with only the keyboard", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop concern");
    await mockAssistant(page, [ndaTurn({ party1: party("Acme Inc", "", "", "") }, "Which state's law?")]);
    await page.goto("/draft/");

    await messageBox(page).focus();
    await page.keyboard.type("An NDA with Acme Inc");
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
    await mockAssistant(page, [CSA_TURN]);
    await page.goto("/draft/");
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await expect(messageBox(page)).toBeVisible();

    await say(page, "A CSA", CSA_TURN.reply);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await downloadButton(page).scrollIntoViewIfNeeded();
    await expect(downloadButton(page)).toBeVisible();
  });
});
