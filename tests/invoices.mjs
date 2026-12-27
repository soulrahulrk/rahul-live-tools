import { test } from "node:test";
import assert from "node:assert/strict";
import { check, extractDrafts } from "../web/invoices.mjs";
const bill = {
  supplier: "Panipat Mills",
  invoice: "M1",
  po: "P1",
  subtotal: "1,00,000.10",
  tax: "",
  total: "1,05,000.12",
  expected: "105000.12",
};
test("component amounts reconcile down to paise", () => {
  for (const parts of [
    { cgst: "2500.01", sgst: "2,500.01" },
    { igst: "5000.02" },
    { tax: "5000.02", igst: "5000.02" },
  ]) {
    const [result] = check([{ ...bill, ...parts }]);
    assert.equal(result.appliedTax, "5000.02");
    assert.equal(result.checks, "No discrepancy found");
  }
});
test("inconsistent, mixed and invalid amounts require review", () => {
  for (const [parts, warning] of [
    [{ cgst: "5000.02" }, /Check CGST/],
    [{ cgst: "1", sgst: "1", igst: "4998.02" }, /Mixed IGST/],
    [{ tax: "5000.02", igst: "5000.01" }, /components differ/],
    [{ igst: "5%" }, /Invalid GST/],
  ]) {
    assert.match(check([{ ...bill, ...parts }])[0].checks, warning);
  }
});
test("both invoices using an order need review", () => {
  const rows = check([bill, { ...bill, invoice: "M2", po: " p1 " }]);
  for (const row of rows) assert.match(row.checks, /Multiple invoices/);
});
test("skip rates in PDF and CSV even when a rate precedes an amount", () => {
  const rows = extractDrafts([
    { file: "bill.pdf", text: "CGST 2.50% SGST 2.50 % IGST Amount: 100.45" },
    { file: "b.csv", cells: ["Invoice", "IGST %", "IGST Amount"] },
    { file: "b.csv", cells: ["M1", "5", "100.45"] },
  ]);
  assert.equal(rows[0].cgst, "");
  assert.equal(rows[0].sgst, "");
  for (const row of rows) assert.equal(row.igst, "100.45");
});
