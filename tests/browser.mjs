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
    page.setDefaultTimeout(35000);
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
    await input("Message", "free नमस्ते आपका");
    await click("Check message");
    await visible("Too little recognized text");
    await open("demand");
    await input("Daily counts", "12 ".repeat(28));
    await click("Forecast tomorrow");
    await visible("12 units");
    await visible("average error over 14 days");
    await visible("Recent error range");
    const csvHistory =
      "date,count\n" +
      Array.from(
        { length: 28 },
        (_, i) =>
          "2024-02-" + String(i + 1).padStart(2, "0") + "," + (17 + (i % 7)),
      ).join("\n");
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "demand.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csvHistory),
      });
    await click("Forecast tomorrow");
    await visible("2024-02-29");
    const [history] = await Promise.all([
      page.waitForEvent("download"),
      click("Download backtest"),
    ]);
    assert.ok(
      (await readFile(await history.path(), "utf8")).includes("2024-02-15"),
    );
    await check("demand");
    await open("ipl");
    await input("Completed overs", "10");
    await input("Runs", "85");
    await input("Wickets lost", "3");
    await click("Project score");
    await visible("Projected total");
    await visible("170");
    await visible("147–205");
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
    await page.locator("summary").click();
    await visible("Matches record 2");
    await check("csv");
    await input("Or paste rows", "Name,Date,Order ID\nA,2026-01-22,5234798080");
    await click("Review columns");
    await visible("0 ready");
    for (const app of ["deskly", "jobs"]) {
      await open(app);
      const ticket = app === "deskly";
      if (!ticket) {
        await input("Your skills", "Python, SQL, ML");
        await input(
          "Job description",
          "Remote Python machine learning analyst",
        );
        await click("Check skill match");
        await visible("67%");
        await visible("Matched “machine learning”");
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
      await page.getByLabel("Filter by priority").selectOption("Urgent");
      await visible("No matches.");
      await page.getByLabel("Filter by priority").selectOption("");
      await visible(label);
      await check(app);
      await page.locator(".backup summary").click();
      const [backup] = await Promise.all([
        page.waitForEvent("download"),
        click("Back up all"),
      ]);
      const data = await readFile(await backup.path());
      const record = JSON.parse(data).records[0];
      assert.deepEqual(Object.keys(record).sort(), [
        "notes",
        "priority",
        "state",
        "title",
      ]);
      const copy = await browser.newPage({ viewport: { width, height: 850 } });
      try {
        copy.on("dialog", (d) => d.accept());
        await copy.goto(base + "/" + app + "/");
        await copy
          .getByText("Your queue is empty.", { exact: false })
          .waitFor();
        await copy.locator(".backup summary").click();
        const restore = async (content) =>
          copy
            .getByLabel("Restore from JSON")
            .setInputFiles({
              name: "backup.json",
              mimeType: "application/json",
              buffer: content,
            });
        await restore(data);
        await copy.getByText("Restored 1 of 1").waitFor();
        await restore(data);
        await copy.getByText("No new records to restore.").waitFor();
        await restore(Buffer.from('{"version":1,"app":"wrong","records":[]}'));
        await copy.getByText("Select a JSON backup from this tool.").waitFor();
        await copy.reload();
        await copy.getByText(label).click();
        assert.equal(await copy.locator(".record").count(), 1);
        assert.equal(
          await copy.getByRole("combobox", { name: /^Status/i }).inputValue(),
          ticket ? "Resolved" : "Applied",
        );
        await copy.getByRole("button", { name: "Delete", exact: true }).click();
        await copy
          .getByText("Your queue is empty.", { exact: false })
          .waitFor();
        console.log(width, app, "backup, restore and duplicate check ok");
      } finally {
        await copy.close();
      }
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
