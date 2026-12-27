import assert from "node:assert/strict";
import { test } from "node:test";
import { age, queueView } from "../web/queue.mjs";
const now = Date.parse("2026-05-10T12:00Z");
test("urgent review threshold excludes resolved tickets", () => {
  const ticket = {
    state: "Open",
    priority: "Urgent",
    updated_at: "2026-05-10T08:00Z",
  };
  const rows = [
    ticket,
    { ...ticket, state: "Resolved" },
    { ...ticket, priority: "High" },
  ];
  assert.deepEqual(queueView(rows, { now, days: "overdue" }), [ticket]);
  assert.deepEqual(queueView(rows, { now: now - 1, days: "overdue" }), []);
});
const row = {
  title: "Mill supply",
  notes: "call vendor",
  state: "Open",
  priority: "Medium",
  updated_at: "2026-05-03T12:00Z",
};
const rows = [
  row,
  { ...row, priority: "Urgent", updated_at: "2026-05-10T10:00Z" },
  { ...row, state: "Resolved" },
  { ...row, state: "Closed" },
];
test("exact seven-day cutoff, closed records and missing dates", () => {
  assert.deepEqual(
    queueView([...rows, { ...row, updated_at: null }], { days: "7", now }),
    [row],
  );
  assert.equal(age(row, now - 1), 6);
  assert.equal(age(row, now), 7);
});
test("multi-field search, application stage and priority", () => {
  assert.deepEqual(
    queueView(rows, {
      stage: "Open",
      rank: "Urgent",
      filter: "  VENDOR mill ",
    }),
    [rows[1]],
  );
  const app = { ...row, state: "Applied" };
  assert.deepEqual(
    queueView([app, ...rows], { stage: "Applied", days: "3", now }),
    [app],
  );
});
test("stable priority and age order preserve original list", () => {
  assert.equal(queueView(rows, { sort: "priority" })[0], rows[1]);
  assert.equal(queueView([rows[1], row], { sort: "oldest" })[0], row);
  assert.equal(rows[0], row);
});
