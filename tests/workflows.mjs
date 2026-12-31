import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "https://rahul-live-tools.vercel.app";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
try {
  for (const width of [390, 1366]) {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(12000);
    const open = async (id) => {
      assert.equal((await p.goto(base + "/" + id + "/")).status(), 200);
      await p.locator("h1").waitFor();
    };
    const check = async () =>
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        p.url() + " overflow",
      );
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await open("ipl");
    await click("Load example");
    await click("Project score");
    await click("Pin forecast");
    await p.getByLabel("Runs (").fill("135");
    await click("Project score");
    await p.getByText("Change in win chance").waitFor();
    await check();
    await open("csv");
    await p
      .getByPlaceholder("Full name,Email,Company")
      .fill(
        "Full name,Email,Company\n" +
          Array.from(
            { length: 22 },
            (_, i) => "Example " + i + ",test" + i + "@example.org,Demo",
          ).join("\n"),
      );
    await click("Review columns");
    await click("Next");
    await p.getByRole("cell", { name: "Example 14", exact: true }).waitFor();
    await p.getByLabel("Search Contacts", { exact: true }).fill("test21@");
    await p.getByRole("cell", { name: "Example 21", exact: true }).waitFor();
    await check();
    await open("jobs");
    await click("Load example");
    await click("Check skill match");
    await p.getByText("Interview preparation", { exact: true }).click();
    await p.getByText("Download prep sheet").waitFor();
    await check();
    if (!base.includes("127.0.0.1")) {
      await p.locator(".stage-counters button").nth(2).click();
      assert.equal(
        await p.getByLabel("Filter by stage").inputValue(),
        "Interview",
      );
      await open("deskly");
      await p.locator(".stage-counters button").last().click();
      assert.equal(await p.getByLabel("Last update").inputValue(), "overdue");
      await check();
    }
    await open("radar");
    await p.evaluate(() =>
      localStorage.setItem(
        "radar.reviews.v1",
        JSON.stringify(
          Array.from({ length: 14 }, (_, i) => ({
            repo: "org/repo",
            date: "2026-04-22",
            number: 100 + i,
            target: 1,
            verdict: i === 2 ? "Related" : "Duplicate",
          })),
        ),
      ),
    );
    await p.reload();
    await click("Show more reviews");
    assert.equal(await p.locator(".log .entry").count(), 14);
    await p.getByLabel("Filter decisions").selectOption("Related");
    assert.equal(await p.locator(".log .entry").count(), 1);
    await check();
    assert.deepEqual(errors, []);
    console.log(width, "Workflow tests passed");
    await p.close();
  }
} finally {
  await browser.close();
}
