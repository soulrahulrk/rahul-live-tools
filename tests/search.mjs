import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
try {
  const page = await b.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => console.error(e.message));
  await page.setContent(
    "<p>Supplier: Panipat Mills Invoice No: A1 PO: P1 Subtotal: 100 CGST: 2.50 SGST: 2.50 Grand Total: 108</p><p>Panipat cotton rug</p><p style='break-before:page'>Blue cushion</p>",
  );
  const pdf = await page.pdf();
  const posts = [];
  page.on("request", (req) => {
    if (req.method() === "POST") posts.push(req.url());
  });
  await page.goto(
    (process.env.BASE_URL || "https://rahul-live-tools.vercel.app") + "/csv/",
  );
  await page.getByText("Search PDFs and CSVs").click();
  await page.getByLabel("Search files").setInputFiles([
    { name: "catalog.pdf", mimeType: "application/pdf", buffer: pdf },
    {
      name: "orders.csv",
      mimeType: "text/csv",
      buffer: Buffer.from('ID,Item\n1,"Panipat, cotton rug"\n2,Blanket'),
    },
  ]);
  await page.waitForFunction(
    () =>
      document.querySelector(".file-search input[type=search]") ||
      document
        .querySelector(".file-search span")
        .textContent.includes("No files loaded"),
  );
  console.log(await page.locator(".file-search").innerText());
  const search = page.getByLabel("Find words");
  await search.fill("RUG cotton");
  await page.getByText("catalog.pdf · Page 1").waitFor();
  await page.getByText("orders.csv · Record 2").waitFor();
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Export matches").click(),
  ]);
  assert.match(await readFile(await dl.path(), "utf8"), /Record 2/);
  await search.fill("cushion");
  await page.getByText("catalog.pdf · Page 2").waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByText("Clear files").click();
  await page.getByLabel("Search files").setInputFiles([
    { name: "bill.pdf", mimeType: "application/pdf", buffer: pdf },
    {
      name: "po.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Supplier,PO,PO Total\nPanipat Mills,P1,105\nPanipat Mills,P2,105",
      ),
    },
    {
      name: "bills.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Supplier,Invoice,PO,Subtotal,Tax,Total\nPanipat Mills,A1,P1,100,5,105",
      ),
    },
  ]);
  await page
    .getByRole("button", { name: "Check invoices", exact: true })
    .click();
  await page
    .getByText(/Possible duplicate.*Subtotal plus tax.*PO amount differs/)
    .waitFor();
  await page.getByText(/Invoice minus PO.*3\.00/).waitFor();
  const [flagged] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Export flagged invoices").click(),
  ]);
  assert.match(await readFile(await flagged.path(), "utf8"), /varianceINR/);
  await page.getByLabel("Invoice total", { exact: true }).fill("105");
  await page.getByLabel("Invoice number", { exact: true }).fill("A2");
  await page.getByText(/Multiple invoices use this PO/).waitFor();
  await page.getByText(/Tax used in check.*5\.00/).waitFor();
  await page.getByLabel("PO number", { exact: true }).fill("P2");
  await page.getByLabel("Tax", { exact: true }).fill("6");
  await page.getByText(/GST components differ from tax/).waitFor();
  await page.getByLabel("Tax", { exact: true }).fill("");
  await page.getByText(/No discrepancy found/).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const [review] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Export invoice review").click(),
  ]);
  assert.match(await readFile(await review.path(), "utf8"), /A2/);
  console.log("Invoice review passed");
  assert.deepEqual(posts, []);
  console.log("Search passed");
  await page.locator("form input[type=file]").setInputFiles({
    name: "contacts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Name,Email\nAlex,alex@example.com"),
  });
  await page.getByText("Review columns").click();
  await page.getByText("1 ready", { exact: false }).waitFor();
  console.log("CSV import passed");
} finally {
  await b.close();
}
