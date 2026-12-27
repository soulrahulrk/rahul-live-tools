import React, { useState } from "react";
import { Button } from "./button";
import { fields, extractDrafts, check } from "./invoices.mjs";

const normalize = (s) => s.normalize("NFKC").replace(/\s+/gu, " ").trim();
async function extract(file, add) {
  if (/\.csv$/i.test(file.name)) {
    const { default: Papa } = await import("papaparse");
    const parsed = Papa.parse(await file.text(), {
      delimitersToGuess: [",", ";", "\t"],
      preview: 10001,
    });
    if (parsed.errors.some((e) => e.type === "Quotes"))
      throw Error("Malformed CSV quotes.");
    if (parsed.data.length > 10000)
      throw Error("Limit CSV files to 10,000 records each.");
    parsed.data.forEach((row, i) => {
      if (row.some((s) => s.trim()))
        add("Record " + (i + 1), row.join(" | "), row);
    });
  } else if (/\.pdf$/i.test(file.name)) {
    const pdf = await import("pdfjs-dist/build/pdf.mjs");
    pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
    const task = pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      isEvalSupported: false,
    });
    try {
      const doc = await task.promise;
      if (doc.numPages > 150) throw Error("Limit PDFs to 150 pages each.");
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        add("Page " + n, content.items.map((t) => t.str).join(" "));
        page.cleanup();
      }
    } finally {
      await task.destroy();
    }
  } else throw Error("Select PDF or CSV files.");
}

export default function SearchFiles({ exportRows }) {
  const [drafts, edit] = useState(null);
  const [index, pick] = useState(0);
  const reports = drafts ? check(drafts) : [];
  const row = drafts?.[index];
  const [docs, setDocs] = useState([]),
    [query, setQuery] = useState(""),
    [notice, tell] = useState(""),
    [busy, setBusy] = useState(false);
  function clear() {
    edit(null);
    pick(0);
    setDocs([]);
    setQuery("");
    tell("");
  }
  async function read(e) {
    const files = Array.from(e.target.files);
    e.target.value = "";
    if (!files.length) return;
    clear();
    if (new Set(files.map((f) => f.name)).size !== files.length)
      return tell("Use different file names.");
    if (files.length > 10 || files.reduce((s, f) => s + f.size, 0) > 20000000)
      return tell("Choose up to 10 files totaling 20 MB.");
    setBusy(true);
    const found = [],
      warnings = [];
    let size = 0;
    try {
      for (const file of files) {
        tell("Reading " + file.name + "…");
        const before = found.length;
        await extract(file, (source, raw, cells) => {
          const text = normalize(raw);
          if (!text) return;
          size += text.length;
          if (size > 4000000 || found.length >= 20000)
            throw Error("Too much text. Try fewer files.");
          found.push({
            cells,
            file: file.name,
            source,
            text,
            lower: text.toLowerCase(),
          });
        });
        if (found.length === before)
          warnings.push(
            file.name + " has no readable text. Scans require OCR.",
          );
      }
      setDocs(found);
      tell(warnings.join(" "));
    } catch (error) {
      tell("No files loaded. " + error.message);
    } finally {
      setBusy(false);
    }
  }
  const terms = normalize(query).toLowerCase().split(" ").filter(Boolean);
  const rows = terms.length
    ? docs
        .filter((d) => terms.every((t) => d.lower.includes(t)))
        .map((d) => {
          const start = Math.max(0, d.lower.indexOf(terms[0]) - 85);
          return {
            file: d.file,
            source: d.source,
            excerpt:
              (start ? "…" : "") +
              d.text.slice(start, start + 320) +
              (start + 320 < d.text.length ? "…" : ""),
          };
        })
    : [];
  return (
    <details className="card file-search">
      <summary>Search PDFs and CSVs · Check invoices</summary>
      <p>
        Search text in this browser. Files stay on this device. Select up to 10
        files together. Scans need OCR first.
      </p>
      <label>
        Search files
        <input
          type="file"
          multiple
          accept=".csv,.pdf"
          disabled={busy}
          onChange={read}
        />
      </label>
      <span role="status">{notice}</span>
      {!!docs.length && (
        <>
          <label>
            Find words on the same page or record
            <input
              type="search"
              value={query}
              maxLength={150}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cotton rug 160x230"
            />
          </label>
          <div className="actions">
            <Button
              onClick={() => {
                const data = extractDrafts(docs);
                if (!data.some((r) => !r.order))
                  return tell(
                    "Provide an invoice PDF or a CSV with an Invoice column.",
                  );
                if (data.length > 2000)
                  return tell("Review up to 2,000 documents at once.");
                edit(data);
                pick(data.findIndex((r) => !r.order));
              }}
              disabled={!!drafts}
            >
              Check invoices
            </Button>
            <small role="status">
              {terms.length ? rows.length + " matches · " : ""}
              {docs.length} pages or records indexed
            </small>
            <Button variant="outline" onClick={clear}>
              Clear files
            </Button>
            <Button
              disabled={!rows.length}
              onClick={() => exportRows(rows, "search-results")}
            >
              Export matches
            </Button>
          </div>
          {!drafts && (
            <small>
              Use one text invoice per PDF or CSV columns Supplier, Invoice, PO,
              Subtotal, Tax, Total. Add a second CSV with Supplier, PO, PO
              Total. Use INR and one invoice per order. You can replace Tax with
              CGST and SGST or IGST amounts.
            </small>
          )}
          {row && (
            <div className="card">
              <h3>Invoice review</h3>
              <p>
                Check each value against the original. Enter amounts in rupees,
                never percentages. Leave Tax blank to add the GST components, or
                enter 0 for no tax. Fees and discounts need manual review.
              </p>
              <label>
                Review document
                <select
                  value={index}
                  onChange={(e) => pick(Number(e.target.value))}
                >
                  {drafts.map((r, i) => (
                    <option value={i} key={i}>
                      {r.file} · {r.source} {r.order ? "(PO)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pair">
                {Object.entries(fields).map(([k, label]) =>
                  row.order &&
                  !["supplier", "po", "expected"].includes(k) ? null : (
                    <label key={k}>
                      {label}
                      <input
                        value={
                          k === "expected" && reports[index]?.reference
                            ? reports[index].expected
                            : row[k]
                        }
                        disabled={
                          k === "expected" && !!reports[index]?.reference
                        }
                        onChange={(e) =>
                          edit(
                            drafts.map((r, i) =>
                              i === index ? { ...r, [k]: e.target.value } : r,
                            ),
                          )
                        }
                      />
                    </label>
                  ),
                )}
              </div>
              {!row.order && reports[index].appliedTax && (
                <p>Tax used in check · ₹{reports[index].appliedTax}</p>
              )}
              {reports[index]?.varianceINR && (
                <p>Invoice minus PO · ₹{reports[index].varianceINR}</p>
              )}
              <p role="status">
                {reports[index]?.checks || "Purchase order reference"}{" "}
                {reports[index]?.reference}
              </p>
              <small>
                {
                  reports.filter(
                    (r) => r && r.checks !== "No discrepancy found",
                  ).length
                }{" "}
                invoices need review. Corrections are temporary. Export before
                changing files.
              </small>
              <Button
                variant="outline"
                disabled={
                  !reports.some((x) => x && x.checks !== "No discrepancy found")
                }
                onClick={() =>
                  exportRows(
                    reports.filter(
                      (x) => x && x.checks !== "No discrepancy found",
                    ),
                    "exceptions",
                  )
                }
              >
                Export flagged invoices
              </Button>
              <Button
                onClick={() =>
                  exportRows(reports.filter(Boolean), "invoice-review")
                }
              >
                Export invoice review
              </Button>
            </div>
          )}
          {rows.slice(0, 30).map((r, i) => (
            <div key={i}>
              <b>
                {r.file} · {r.source}
              </b>
              <p>{r.excerpt}</p>
            </div>
          ))}
          {rows.length > 30 && (
            <small>Showing the first 30. Export includes every match.</small>
          )}
        </>
      )}
    </details>
  );
}
