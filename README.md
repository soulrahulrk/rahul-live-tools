# Rahul's live tools

[Open the live tools](https://rahul-live-tools.vercel.app/) · [API and frontend handoff](API.md) · [Training and evaluation](EVALUATION.md) · [Issue Radar research and results](RADAR.md)

Issue Radar and four focused rebuilds run on a single Vercel project. Each route has its own form and results. A Python function handles validation, inference and persistence. React and the [shadcn button](https://ui.shadcn.com/docs/components/button) provide the browser controls. The production API runs on the standard library. No model server, GPU or paid AI API is required at inference time.

| Live tool | Task | Scope |
|---|---|---|
| [Issue Radar](https://rahul-live-tools.vercel.app/radar/) | Find related reports, compare a trained ranker with BM25, and export a decision log | Public GitHub search or JSON import. [Offline batch triage and Colab evaluation](RADAR.md). No automated issue writes. |
| [Deskly](https://rahul-live-tools.vercel.app/deskly/) | Create a ticket, edit priority and status, search notes and export the queue | Personal queue. Team permissions, customer mail and the full audit trail belong to the [original project](https://github.com/soulrahulrk/deskly). |
| [Lead mapper](https://rahul-live-tools.vercel.app/csv/) | Search PDFs and CSVs, reconcile invoice totals and clean contact lists | Deterministic aliases and sample values. The [original provider adapters](https://github.com/soulrahulrk/ai-csv-importer) and direct CRM writes are outside this release. |
| [Innings](https://rahul-live-tools.vercel.app/ipl/) | Estimate an IPL total and batting-side win chance or assess a chase | [Two boosted models](https://github.com/soulrahulrk/ipl-prediction/tree/3e8ef3c). Manual inputs only. |
| [Jobfind](https://rahul-live-tools.vercel.app/jobs/) | Compare skills with a posting and save an application through the offer stage | Phrase matching with a curated alias list and visible evidence. [Local scanners and Gmail](https://github.com/soulrahulrk/Jobfind) remain offline. The app never applies or sends mail. |

## Follow-up in Deskly and Jobfind

Last update filters show active tickets or applications untouched for at least the selected number of full 24-hour periods. Closed and resolved records are excluded from this filter. The browser clock determines age. Use Urgent first to break priority ties by oldest update. Search words can appear in any order across title, notes, priority and status. Export CSV uses the filtered list. Back up all includes every record. These filters do not schedule reminders.

## Document review in CSV Importer

Open [the importer](https://rahul-live-tools.vercel.app/csv/) and expand Search PDFs and CSVs. Select files together. This panel uses PDF.js and Papa Parse locally. The separate contact form sends its input to the hosted Python service.

- Search for words on the same PDF page or CSV record. Export includes the file, page or record number and a short excerpt. The browser displays the first 30 results. No OCR or semantic search is included.
- For invoice review, select one text PDF per invoice or a CSV with Supplier, Invoice, PO, Subtotal, Tax, Total. Add a reference CSV with Supplier, PO, PO Total. Use unique file names. Duplicate reference numbers are flagged. A PDF must contain recognizable English labels such as Invoice No, PO, Subtotal, Tax and Grand Total. Check each extracted value manually.
- Use INR amounts in Tax, CGST and SGST, or IGST. Leave Tax blank to sum components. If both are provided, discrepancies are flagged. The exported appliedTax shows the amount used. Rates and tax compliance are outside scope. Totals are compared in integer paise. Multiple invoices against one PO are flagged for review. Fees, discounts, partial shipments and credit notes require manual reconciliation. Possible duplicates use supplier name and invoice number within the selected files. No accounting system access or approval workflow is involved.
- Edits are temporary. Export the review before clearing files. Limits are 10 files, 20 MB combined, 150 pages per PDF, 10,000 records per CSV, 20,000 indexed units, four million characters and 2,000 invoice or PO rows.
- Run `node tests/search.mjs` with Playwright Chromium. The test generates a two-page PDF, checks record and page references, flags duplicates and amount discrepancies, corrects them, verifies exports and checks that no POST occurred before using the separate contact form.

## Run locally

Use Python 3.13 and Node 24 or later. Training dependencies are optional. The release includes JSON model weights.

1. Run `npm ci`, `npm run build` and `python -m unittest discover -s tests -v` in this directory.
2. For persistent queues, create an empty Supabase project and run [database/schema.sql](database/schema.sql) once in its SQL editor. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the server environment. Use a publishable key with the anon role. Never use a service key. Stateless analyses run without these variables.
3. Run `python dev.py` and visit [localhost](http://localhost:8765/). Use localhost for secure-cookie handling. Keep this local development server on loopback.
4. For browser tests run `npx playwright install chromium` and `npm run verify`. The default target is the public deployment. Set `BASE_URL=http://localhost:8765` for local tests. Set `BROWSER_CHANNEL=chrome` to use installed Chrome. The tests use temporary browser contexts and remove their own queue items after successful assertions.
5. For Vercel use the repository root, the Other preset and the two server variables. The checked-in configuration builds dist and bundles the Python modules and model artifacts. Deploy with `vercel deploy --prod` after checking the target team and project. The deployed release was published with the CLI.

## Data handling and trade-offs

Deskly and Jobfind use a shared HttpOnly, Secure, SameSite=Strict cookie containing a random 256-bit browser token. Supabase stores the token digest with each row. A row-level security policy checks the request token and the database increments revisions on write. The cookie renews for 90 days when the queue is used. There is no account recovery or cross-device sync. Losing a cookie does not erase the database records. Delete items before leaving a shared device. The browser follows 100-row pages to load the entire queue. Search, stage and priority filters apply to the loaded data, and CSV exports respect those filters. Saving is disabled until the browser returns its workspace cookie. After a conflicting edit, compare the saved version with the draft or explicitly save the draft as a new record.

The backup tool downloads all titles, notes, priorities and states in a plain JSON file. Keep it private. Import in the same app on a second device to copy records. The importer skips exact matches. A changed record is a separate copy. IDs, revision numbers, timestamps and browser credentials stay out of the file. The restore limit is 20 MB. Each group of 25 records is a separate write. Refresh and check the imported rows after an interruption. A saved backup is required to recover records if the browser cookie is lost.

This is a public, personal-workspace release. Do not use it as a shared company help desk or store sensitive records. An operator should add account recovery, retention limits and per-user quotas before onboarding teams. Issue comparisons, CSV, score and job analysis inputs are processed in memory. Only explicit queue saves persist text on the application server. Issue Radar saves a decision log in browser storage. Its public search sends issue keywords directly to GitHub. Hosting providers may retain request metadata. Input limits and computed errors are returned explicitly. CSV matching does not verify ownership or deliverability. Use UTF-8 with commas, tabs or semicolons.

## Verification

Python tests cover inference, validation, deduplication, schema overrides and metrics. The Playwright suite exercises all five production routes at widths of 1366 and 390 pixels. It checks user-supplied inputs, file upload, a spreadsheet-safe export, reload, isolated browser contexts, edits, deletion and restoring a backup in a separate browser. It also covers blocked cookies, simultaneous edits, imported issue comparisons and decision export. Set LIVE_GITHUB=1 to include a real public issue search subject to anonymous API limits. It checks horizontal overflow at both widths. Browser tests do not measure model accuracy, provider outages or multi-user load. See [evaluation](EVALUATION.md) for the held-out comparisons.

The button source is adapted from shadcn/ui under its [MIT notice](web/LICENSE-shadcn.md). Training data attributions appear in [EVALUATION.md](EVALUATION.md).

To test interrupted writes, build the web client, configure the server variables, and run `python -m tests.interrupted`. It starts a loopback server and simulates a lost acknowledgement after each successful queue write. The browser verifies the saved state with a read before confirming a change. This test uses temporary workspaces in the configured Supabase project.

See [engineering comparisons and limitations](COMPARISONS.md) and the [Thunderbird evaluation](RADAR.md#external-transfer-replay-and-combined-rank).

## Review workflows

- Issue Radar filters the local review log by repository, issue number, date and verdict. Export all decisions or the current matches.
- Deskly and Jobfind calculate stage counts for the whole queue. Select a count to replace the active filters or select it again to reset them. The final count surfaces overdue tickets or applications idle for seven days.
- Try the sample inputs in the CSV, job match and IPL tools. Search and page through contact results, download a prep sheet based on job excerpts, or pin a prediction and compare the next score. Win chance changes are shown in percentage points for the same innings and target.

Run `node tests/workflows.mjs` with BASE_URL set to the running site. The localhost checks skip database views. Hosted checks use an isolated session and do not create any tickets or applications.
