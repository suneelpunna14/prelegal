import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { pdfText } from "../test/pdfText";
import { signInAs, TEST_USER, trackErrors } from "./helpers";

const preview = (page: Page) => page.locator("article.nda-document");
const partyGroup = (page: Page, title: string) => page.getByRole("group", { name: title });

async function fillAll(page: Page) {
  await page.getByRole("textbox", { name: /purpose/i }).fill("Exploring a joint go-to-market partnership.");
  await page.getByLabel(/effective date/i).fill("2027-01-15");
  await page.getByRole("combobox", { name: "MNDA term in years" }).selectOption("2");
  await page.getByRole("radio", { name: /in perpetuity/i }).check();
  await page.getByRole("textbox", { name: /governing law/i }).fill("Delaware");
  await page.getByRole("textbox", { name: /jurisdiction/i }).fill("New Castle, DE");
  await page.getByRole("textbox", { name: /modifications/i }).fill("Section 3 is deleted.\nSection 5 is amended.");
  for (const [title, p] of [
    ["Party 1", { company: "Acme Inc", name: "Jane Doe", title: "CEO", address: "jane@acme.test" }],
    ["Party 2", { company: "Globex LLC", name: "John Roe", title: "CTO", address: "1 Main St, Springfield" }],
  ] as const) {
    const group = partyGroup(page, title);
    await group.getByRole("textbox", { name: "Company" }).fill(p.company);
    await group.getByRole("textbox", { name: "Print name" }).fill(p.name);
    await group.getByRole("textbox", { name: "Title" }).fill(p.title);
    await group.getByRole("textbox", { name: "Notice address" }).fill(p.address);
  }
}

test.describe("Mutual NDA creator", () => {
  test.beforeEach(({ page }) => signInAs(page));

  test("loads with defaults and no console errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");

    await expect(page).toHaveTitle("Mutual NDA Creator | Prelegal");
    await expect(page.getByRole("heading", { name: "Mutual NDA Creator" })).toBeVisible();
    const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA")); // YYYY-MM-DD, local
    await expect(page.getByLabel(/effective date/i)).toHaveValue(today);
    await expect(preview(page).getByRole("heading", { name: "Mutual Non-Disclosure Agreement", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    await expect(page.getByRole("banner")).toContainText(TEST_USER.name);
    expect(errors).toEqual([]);
  });

  test("reflects every form field in the live preview", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");
    await fillAll(page);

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
    expect(errors).toEqual([]);
  });

  test("downloads a PDF containing the entered terms", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");
    await fillAll(page);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("Mutual-NDA.pdf");

    const bytes = await readFile((await download.path())!);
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

  test("blocks downloading an incomplete agreement and points to the missing fields", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");
    let downloaded = false;
    page.on("download", () => (downloaded = true));

    await page.getByRole("button", { name: "Download PDF" }).click();

    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Complete 8 required fields before downloading the PDF.");
    await expect(page.getByRole("textbox", { name: /governing law/i })).toBeFocused();
    await expect(page.getByRole("textbox", { name: /governing law/i })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Enter Party 2's notice address.")).toBeVisible();

    await fillAll(page);
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    expect(downloaded).toBe(false);
    expect(errors).toEqual([]);
  });

  test("renders Polish, Cyrillic and Greek names in the downloaded PDF", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");
    await fillAll(page);
    const p1 = partyGroup(page, "Party 1");
    await p1.getByRole("textbox", { name: "Print name" }).fill("Łukasz Żółć");
    await p1.getByRole("textbox", { name: "Company" }).fill("Spółka z o.o.");
    await partyGroup(page, "Party 2").getByRole("textbox", { name: "Print name" }).fill("Иван Петров");
    await page.getByRole("textbox", { name: /jurisdiction/i }).fill("Αθήνα");
    await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    const text = await pdfText(await readFile((await download.path())!));
    for (const s of ["Łukasz Żółć", "Spółka z o.o.", "Иван Петров", "Jurisdiction: Αθήνα"]) expect(text).toContain(s);
    expect(errors).toEqual([]);
  });

  test("warns before downloading text the PDF font cannot draw", async ({ page }) => {
    await page.goto("/nda/");
    await partyGroup(page, "Party 2").getByRole("textbox", { name: "Company" }).fill("株式会社テスト");
    await expect(page.getByRole("main").getByRole("status")).toContainText("株 式 会 社 テ ス ト");
  });

  test("lets the effective date be cleared, and requires it again", async ({ page }) => {
    await page.goto("/nda/");
    await fillAll(page);
    const date = page.getByLabel(/effective date/i);

    await date.fill("");
    await expect(date).toHaveValue("");
    await expect(preview(page)).toContainText("[Today’s date]");

    await page.getByRole("button", { name: "Download PDF" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Complete 1 required field before downloading the PDF.");
    await expect(date).toBeFocused();
  });

  test("never prints 'Invalid Date' when a long year is typed", async ({ page, isMobile }) => {
    test.skip(isMobile, "mobile browsers use a native date picker");
    await page.goto("/nda/");
    await fillAll(page);
    const date = page.getByLabel(/effective date/i);

    await date.click();
    await page.keyboard.press("Home");
    await date.pressSequentially("0505202612"); // month, day, then a 6-digit year

    await expect(preview(page)).not.toContainText("Invalid Date");
    const value = await date.inputValue();
    if (value && !/^\d{4}-/.test(value)) {
      await page.getByRole("button", { name: "Download PDF" }).click();
      await expect(page.getByText("Enter a valid date between 1900 and 2199.")).toBeVisible();
    }
  });

  test("shows hostile input as plain text", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/nda/");
    await page.evaluate(() => ((window as unknown as { __xss: number }).__xss = 0));

    const payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>[link](javascript:window.__xss=1)';
    await page.getByRole("textbox", { name: /purpose/i }).fill(payload);
    await partyGroup(page, "Party 1").getByRole("textbox", { name: "Company" }).fill("Pipe | Co");

    await expect(preview(page)).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(preview(page).getByRole("cell", { name: "Pipe | Co", exact: true })).toBeVisible();
    expect(await preview(page).locator("img, script, a[href^='javascript']").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __xss: number }).__xss)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("can be filled in using only the keyboard", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop concern");
    await page.goto("/nda/");

    // Shift+Tab back from the years select lands on the checked radio of the group.
    await page.getByRole("combobox", { name: "MNDA term in years" }).focus();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("radiogroup", { name: "MNDA term" }).getByRole("radio").first()).toBeFocused();
    await page.keyboard.press("ArrowDown"); // select "Continues until terminated"
    await expect(page.getByRole("radio", { name: /continues until terminated/i })).toBeChecked();
    await expect(page.getByRole("combobox", { name: "MNDA term in years" })).toBeDisabled();

    await page.getByRole("textbox", { name: /governing law/i }).focus();
    await page.keyboard.type("Delaware");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("textbox", { name: /jurisdiction/i })).toBeFocused();
    await expect(preview(page)).toContainText("Governing Law: Delaware");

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
  });
});
