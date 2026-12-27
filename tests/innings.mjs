import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "https://rahul-live-tools.vercel.app";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    assert.equal((await page.goto(base + "/ipl/")).status(), 200);
    async function run(over, ball, runs, wickets, expected, prob) {
      for (const [label, value] of Object.entries({
        "Completed overs": over,
        "Legal balls": ball,
        "Runs (": runs,
        "Wickets lost": wickets,
      }))
        await page.getByLabel(label).fill(String(value));
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/index") && r.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Project score" }).click();
      const result = await (await response).json();
      assert.equal(result.model, "3e8ef3c");
      assert(Math.abs(result.expected_total - expected) < 1e-9);
      assert(Math.abs(result.win_probability - prob) < 1e-9);
      await page
        .getByText((prob * 100).toFixed(1) + "%", { exact: true })
        .waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      console.log(
        width,
        result.model,
        result.projected,
        result.win_probability,
      );
    }
    await run(10, 0, 63, 3, 155.24389755120876, 0.26973365166170443);
    await page.getByText("155 runs").waitFor();
    await page.getByText("Compare the next six legal balls").click();
    await page.getByText("+8 runs · 1 lost").waitFor();
    await page.getByLabel("Batting side").selectOption("2");
    await page.getByLabel("First innings total").fill("155");
    await run(15, 1, 139, 5, 168.74833315560318, 0.9777890411075635);
    await page.getByText("17", { exact: true }).waitFor();
    await page.getByLabel("Runs (").fill("156");
    await page.getByRole("button", { name: "Project score" }).click();
    await page.getByText("The chase is already complete.").waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
