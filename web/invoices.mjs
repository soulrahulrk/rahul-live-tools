export const fields = {
  supplier: "Supplier",
  invoice: "Invoice number",
  po: "PO number",
  subtotal: "Subtotal",
  tax: "Tax",
  total: "Invoice total",
  expected: "PO total",
};
const key = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const aliases = {
  supplier: ["supplier", "vendor", "suppliername"],
  invoice: ["invoice", "invoiceno", "invoicenumber"],
  po: ["po", "pono", "ponumber", "purchaseorder"],
  subtotal: ["subtotal", "taxablevalue"],
  tax: ["tax", "gst", "totaltax"],
  total: ["total", "invoicetotal", "grandtotal"],
  expected: ["pototal", "ordertotal"],
};
export function extractDrafts(docs) {
  const byFile = Map.groupBy(docs, (d) => d.file);
  const rows = [];
  for (const [file, parts] of byFile) {
    if (parts[0].cells) {
      const headers = parts[0].cells.map(key);
      const positions = Object.fromEntries(
        Object.keys(fields).map((k) => [
          k,
          headers.findIndex((h) => aliases[k].includes(h)),
        ]),
      );
      if (positions.invoice < 0 && positions.po < 0) continue;
      for (const d of parts.slice(1)) {
        const r = { file, source: d.source };
        for (const k of Object.keys(fields))
          r[k] = d.cells[positions[k]]?.trim() || "";
        r.order = positions.invoice < 0;
        if (r.order && !r.expected) r.expected = r.total;
        rows.push(r);
      }
    } else {
      const text = parts.map((d) => d.text).join(" ");
      const id = (label) =>
        text.match(
          new RegExp(
            "\\b(?:" +
              label +
              ")\\s*(?:(?:no\\.?|number|id)\\s*[:#-]?|[:#])\\s*([\\w./-]+)",
            "i",
          ),
        )?.[1] || "";
      const amount = (label) =>
        text.match(
          new RegExp(
            "\\b(?:" +
              label +
              ")\\s*:?\\s*(?:INR|Rs\\.?|₹)?\\s*([\\d,]+(?:\\.\\d+)?)",
            "i",
          ),
        )?.[1] || "";
      const supplier =
        text.match(
          /\b(?:supplier|vendor)(?: name)?\s*:\s*(.{1,100}?)(?=\s+(?:invoice|date|po\b|purchase order|gstin|subtotal|address|taxable))/i,
        )?.[1] || "";
      rows.push({
        file,
        source: "PDF",
        supplier,
        invoice: id("invoice"),
        po: id("po|purchase order"),
        subtotal: amount("subtotal|taxable value"),
        tax: amount("total tax|tax|gst"),
        total:
          amount("grand total|invoice total|amount due") || amount("total"),
        expected: "",
        order: false,
      });
    }
  }
  return rows;
}
function money(s) {
  const raw = s.trim().replace(/^(?:₹|inr|rs\.?)\s*/i, "");
  if (
    !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(
      raw,
    )
  )
    return null;
  const [whole, frac = ""] = raw.replaceAll(",", "").split(".");
  const n = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(n) && n < 1e14 ? n : null;
}
const norm = (x) => x.trim().replace(/\s+/g, " ").toUpperCase();
export function check(rows) {
  const seen = new Map(),
    orders = new Map();
  for (const r of rows) {
    const pair = JSON.stringify([norm(r.supplier), norm(r.invoice)]);
    if (r.order) {
      const k = norm(r.po);
      if (k) orders.set(k, orders.has(k) ? null : r);
    } else if (norm(r.supplier) && norm(r.invoice))
      seen.set(pair, (seen.get(pair) || 0) + 1);
  }
  return rows.map((r) => {
    if (r.order) return null;
    const flags = [];
    const vendor = norm(r.supplier),
      inv = norm(r.invoice),
      po = norm(r.po);
    if (!vendor || !inv) flags.push("Missing supplier or invoice number");
    if (seen.get(JSON.stringify([vendor, inv])) > 1)
      flags.push("Possible duplicate");
    const [sub, tax, total] = [r.subtotal, r.tax, r.total].map(money);
    if ([sub, tax, total].includes(null))
      flags.push("Check missing or invalid amounts");
    else if (sub + tax !== total)
      flags.push("Subtotal plus tax differs from total");
    const ref = orders.get(po);
    if (!po) flags.push("Missing PO number");
    if (ref === null) flags.push("Ambiguous PO number");
    if (ref?.supplier && norm(ref.supplier) !== vendor)
      flags.push("PO supplier differs");
    const expected = ref ? ref.expected : r.expected;
    if (money(expected) === null) flags.push("PO total unavailable");
    else if (total !== null && total !== money(expected))
      flags.push("PO amount differs");
    return {
      ...r,
      expected,
      reference: ref ? ref.file + " " + ref.source : "",
      checks: flags.join(" · ") || "No discrepancy found",
    };
  });
}
