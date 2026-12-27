import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { parseUrl } from "../web/issues.mjs";

const base = process.env.BASE_URL || "https://rahul-live-tools.vercel.app";
for (const bad of [
  "http://github.com/u/p/issues/1",
  "https://other.org/u/p/issues/2",
  "https://github.com/user/../issues/5",
  "https://github.com/u/p/pull/1",
])
  assert.throws(() => parseUrl(bad));
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
const errors = [];
const issue = (number, title) => ({
  number,
  title,
  created_at: "2024-05-" + String(number).padStart(2, "0") + "T12:00:00Z",
  body: "",
});
const input = {
  repo: "example/editor",
  issue: issue(8, "Terminal freezes while printing long lines"),
  candidates: [
    {
      ...issue(1, "Terminal freezes on long lines"),
      body: "The terminal freezes whenever the process prints long lines.",
    },
    issue(3, "Freeze in the search panel"),
    issue(4, "Printing settings for terminals"),
    issue(9, "Terminal freezes while printing long lines"),
    { ...issue(2, "Terminal freezes"), pull_request: {} },
  ],
};
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    page.on("request", (req) => {
      if (
        req.url().startsWith("https://api.github.com/") &&
        req.method() !== "GET"
      )
        errors.push("Unexpected GitHub write");
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const visible = (text) =>
      page
        .getByText(text, { exact: false })
        .first()
        .waitFor({ timeout: 18000 });
    const snap = async (name) => {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflow",
      );
      if (process.env.SCREEN_DIR)
        await page.screenshot({
          path: process.env.SCREEN_DIR + "/" + name + "-" + width + ".png",
          fullPage: true,
        });
    };
    await page.goto(base + "/radar/");
    await visible("Has someone reported this before?");
    await snap("radar");
    await click("Import JSON");
    await page.getByLabel("Issue export").setInputFiles({
      name: "backlog.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(input)),
    });
    await click("Find related issues");
    await visible("3 earlier reports checked");
    assert.equal(await page.locator(".list button").count(), 2);
    await visible("The terminal freezes whenever");
    assert.equal(await page.getByLabel("Order by").inputValue(), "bm25_rank");
    await page.getByLabel("Order by").selectOption("source_order");
    assert.equal(await page.locator(".list button").count(), 3);
    await page.getByLabel("Filter reports").fill("panel");
    await visible("outside pool");
    await page.getByLabel("Filter reports").fill("no-such-title");
    await visible("No results in this view");
    await page.getByLabel("Order by").selectOption("fusion_rank");
    await visible("Combined rank");
    await page.getByLabel("Order by").selectOption("model_rank");
    await page
      .locator(".list button")
      .filter({ hasText: "Terminal freezes on long lines" })
      .click();
    await visible("The terminal freezes whenever");
    await page.getByLabel("Order by").selectOption("bm25_rank");
    await click("Related");
    await click("Duplicate");
    await snap("radar-comparison");
    await page.reload();
    await visible("example/editor #8");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      click("Export decisions"),
    ]);
    const log = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.equal(log.length, 1);
    assert.equal(log[0].verdict, "Duplicate");
    assert.equal(log[0].target, 1);
    assert.ok(!("body" in log[0]));
    await click("Clear");
    await page
      .getByRole("button", { name: "Clear" })
      .waitFor({ state: "hidden" });
    console.log(
      width,
      "import, ranking, review, reload, export and deletion OK",
    );
    if (width === 1366 && process.env.LIVE_GITHUB === "1") {
      await click("Use a real VS Code issue");
      await click("Find related issues");
      await page
        .locator("article, [role=alert]")
        .first()
        .waitFor({ timeout: 85000 });
      if (!(await page.locator("article").count()))
        throw Error(await page.locator("[role=alert]").first().textContent());
      const numbers = await page.locator(".list .mono").allTextContents();
      console.log(
        "Live results",
        await page.locator(".source small").textContent(),
        numbers,
      );
      assert.ok(numbers.length);
      await page.getByLabel("Order by").selectOption("source_order");
      await page.getByLabel("Filter reports").fill("100338");
      await visible("Large links cause lag in terminal");
      assert.match(
        await page.locator("article a").getAttribute("href"),
        /^https:\/\/github.com\/microsoft\/vscode\/issues\/\d+$/,
      );
      await snap("radar-live");
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
