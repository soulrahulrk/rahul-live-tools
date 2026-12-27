import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "https://rahul-live-tools.vercel.app";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
const button = (page, name) => page.getByRole("button", { name, exact: true });
const waitFor = (page, text) =>
  page.getByText(text, { exact: false }).first().waitFor();
const errors = [];
try {
  for (const app of ["deskly", "jobs"]) {
    const url = base + "/" + app + "/";
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    ctx.on("page", (page) => {
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("dialog", (d) => d.accept());
    });
    const create = app === "deskly" ? "Create ticket" : "Create application";
    const subject = app === "deskly" ? "Subject" : "Job title and company";
    const label = "Temporary conflict check " + Date.now();
    const request = async (data) => {
      const res = await ctx.request.post(base + "/api/index", {
        data: { app, ...data },
      });
      assert.equal(res.status(), 200);
      return (await res.json()).items;
    };
    const records = async () =>
      (await request({ action: "list", require_workspace: true })).filter(
        (r) => r.title === label,
      );
    let wrote = false;
    try {
      const first = await ctx.newPage();
      // Talk to the real server without forwarding cookies in either direction.
      const codes = [];
      await ctx.route("**/api/index", async (route) => {
        const req = route.request();
        const res = await fetch(req.url(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: req.postData(),
        });
        codes.push(res.status);
        await route.fulfill({ status: res.status, json: await res.json() });
      });
      await first.goto(url);
      await waitFor(first, "Enable cookies");
      assert.deepEqual(codes, [200, 428]);
      assert.ok(await button(first, create).isDisabled());
      await first.getByLabel(subject).fill(label);
      await ctx.unroute("**/api/index");
      await button(first, "Refresh").click();
      await waitFor(first, "Your queue is empty");
      assert.equal(await first.getByLabel(subject).inputValue(), label);
      // Losing a cookie after loading must not silently save to a new queue.
      await ctx.clearCookies();
      await button(first, create).click();
      await waitFor(first, "Enable cookies");
      assert.ok(await button(first, create).isDisabled());
      await button(first, "Refresh").click();
      await waitFor(first, "Your queue is empty");
      assert.equal(await first.getByLabel(subject).inputValue(), label);
      console.log(app, "cookie refusal, expiry and recovery ok");
      wrote = true;
      await button(first, create).click();
      await waitFor(first, "Updated within 24h");
      await first.getByLabel("Last update").selectOption("7");
      await waitFor(first, "No matches.");
      const savedAt = Date.parse((await records())[0].updated_at);
      await first.clock.setFixedTime(new Date(savedAt + 8 * 86400000));
      if (app === "deskly") {
        await first.getByLabel("Last update").selectOption("overdue");
        await waitFor(first, "Review overdue");
      }
      await first.getByLabel("Sort queue").selectOption("priority");
      await first.getByLabel("Search queue").fill("check Temporary");
      await first
        .locator(".record")
        .getByText(/Updated 8d ago/)
        .waitFor({ timeout: 5000 });
      assert.ok(
        await first.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await first.getByRole("button", { name: /Clear filters/ }).click();
      assert.equal(await first.getByLabel("Last update").inputValue(), "");
      console.log(app, "follow-up filter and reversed search passed");
      await first.getByText(label).click();
      const second = await ctx.newPage();
      await second.goto(url);
      await second.getByText(label).click();
      const saved = "Saved in the first tab " + "abc".repeat(50);
      const draft = "My draft from the second tab";
      await first.getByLabel("Notes").fill(saved);
      await second.getByLabel("Notes").fill(draft);
      await button(first, "Save changes").click();
      await waitFor(first, "revision 2");
      await button(second, "Save changes").click();
      await waitFor(second, "A newer version was saved");
      assert.equal(await second.locator(".conflict p").textContent(), saved);
      assert.equal(await second.getByLabel("Notes").inputValue(), draft);
      assert.ok(await button(second, "Save changes").isDisabled());
      assert.ok(
        await second.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await button(second, "Use saved version").click();
      assert.equal(await second.getByLabel("Notes").inputValue(), saved);
      await second.getByLabel("Notes").fill(draft);
      await first.getByText(label).click();
      await button(first, "Delete").click();
      await waitFor(first, "Your queue is empty");
      await button(second, "Refresh").click();
      await waitFor(second, "The saved record was deleted");
      await button(second, "Keep draft as new").click();
      assert.equal(await second.getByLabel("Notes").inputValue(), draft);
      assert.equal((await records()).length, 0);
      await button(second, create).click();
      await waitFor(second, "revision 1");
      assert.deepEqual(
        (await records()).map((r) => r.notes),
        [draft],
      );
      console.log(
        app,
        "conflicting edits, deletion, explicit draft recovery ok",
      );
    } finally {
      if (wrote) {
        for (const { id, revision } of await records())
          await request({ action: "delete", id, revision });
        assert.equal((await records()).length, 0);
      }
      await ctx.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
