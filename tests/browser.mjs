// Exercises the real deployed API in isolated browser contexts. No mocks.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const base = process.env.BASE_URL || "https://rahul-live-tools.vercel.app";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
const errors = [];
try {
  for (const width of [1366, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 850 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(18000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    const input = (name, value) => page.getByLabel(name).first().fill(value);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const visible = (text) =>
      page.getByText(text, { exact: false }).first().waitFor();
    async function check(app) {
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        app + " width",
      );
      if (process.env.SCREEN_DIR)
        await page.screenshot({
          path: process.env.SCREEN_DIR + "/" + app + "-" + width + ".png",
          fullPage: true,
        });
      console.log(width, app, "ok");
    }
    async function open(slug) {
      const r = await page.goto(base + "/" + slug + "/");
      assert.equal(r.status(), 200);
      await page.locator("h1").waitFor();
    }
    await open("sms");
    await input("Message", "You win a free prize, claim cash now!");
    await click("Check message");
    await visible("Likely spam");
    await check("sms");
    await open("demand");
    await input("Daily counts", "12 ".repeat(28));
    await click("Forecast tomorrow");
    await visible("12 units");
    await visible("average error over 14 days");
    await check("demand");
    await open("ipl");
    await input("Completed overs", "10");
    await input("Runs", "85");
    await input("Wickets lost", "3");
    await click("Project score");
    await visible("Projected total");
    await visible("170");
    await check("ipl");
    await open("csv");
    await page.locator("input[type=file]").setInputFiles({
      name: "leads.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Who,Mail\n=1+2,alice@example.org\nA,alice@example.org\nB,bad",
      ),
    });
    await click("Review columns");
    await visible("1 ready");
    await page.getByRole("combobox", { name: /^name/i }).selectOption("Who");
    await click("Apply mapping");
    await visible("=1+2");
    const [d] = await Promise.all([
      page.waitForEvent("download"),
      click("Contacts CSV"),
    ]);
    assert.ok((await readFile(await d.path(), "utf8")).includes("'=1+2"));
    await check("csv");
    for (const app of ["deskly", "jobs"]) {
      await open(app);
      const ticket = app === "deskly";
      if (!ticket) {
        await input("Your skills", "Python, SQL, ML");
        await input("Job description", "Remote Python SQL analyst");
        await click("Check skill match");
        await visible("67%");
        await click("Prepare application");
      }
      const label = "Workflow test " + Date.now();
      await input(ticket ? "Subject" : "Job title and company", label);
      await click(ticket ? "Create ticket" : "Create application");
      await visible(label);
      await page.reload();
      await visible(label);
      const outsider = await browser.newPage();
      await outsider.goto(base + "/" + app + "/");
      await outsider
        .getByText("Your queue is empty.", { exact: false })
        .waitFor();
      assert.equal(await outsider.getByText(label).count(), 0);
      await outsider.close();
      await page.getByText(label).click();
      await page
        .getByRole("combobox", { name: /^status/i })
        .selectOption(ticket ? "Resolved" : "Applied");
      await click("Save changes");
      await visible("revision 2");
      await check(app);
      await page.getByText(label).click();
      await click("Delete");
      await visible("Your queue is empty.");
    }
    await ctx.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
