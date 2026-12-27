# Rahul's live tools

[Open the six tools](https://rahul-live-tools.vercel.app/) · [API and frontend handoff](API.md) · [Training and evaluation](EVALUATION.md) · [Raw metrics](models/metrics.json)

Four focused rebuilds and two new models run on a single Vercel project. Each route has its own form and results. A Python function handles validation, inference and persistence. React and the [shadcn button](https://ui.shadcn.com/docs/components/button) provide the browser controls. The production API runs on the standard library. No model server, GPU or paid AI API is required at inference time.

| Live tool | Task | Scope |
|---|---|---|
| [Deskly](https://rahul-live-tools.vercel.app/deskly/) | Create a ticket, edit priority and status, search notes and export the queue | Personal queue. Team permissions, customer mail and the full audit trail belong to the [original project](https://github.com/soulrahulrk/deskly). |
| [Lead mapper](https://rahul-live-tools.vercel.app/csv/) | Upload or paste CSV, correct column mappings and download valid contacts and skipped rows | Deterministic aliases and sample values. The [original provider adapters](https://github.com/soulrahulrk/ai-csv-importer) and direct CRM writes are outside this release. |
| [Innings](https://rahul-live-tools.vercel.app/ipl/) | Estimate a first-innings IPL total at a completed over and compare with run rate | New compact regression models. The [original project](https://github.com/soulrahulrk/ipl-prediction) also explores win prediction. No live sports feed. |
| [Jobfind](https://rahul-live-tools.vercel.app/jobs/) | Compare skills with a posting and save an application through the offer stage | Phrase matching with a curated alias list and visible evidence. [Local scanners and Gmail](https://github.com/soulrahulrk/Jobfind) remain offline. The app never applies or sends mail. |
| [Signal check](https://rahul-live-tools.vercel.app/sms/) | Classify a redacted text and inspect the strongest word contributions | Historical English SMS spam data. A low score cannot authenticate a sender. |
| [Day ahead](https://rahul-live-tools.vercel.app/demand/) | Forecast a daily count and compare errors on recent observations | One-step forecasts from consecutive daily counts, with bike rentals as a public benchmark. |

## Run locally

Use Python 3.13 and Node 24 or later. Training dependencies are optional. The release includes JSON model weights.

1. Run `npm ci`, `npm run build` and `python -m unittest discover -s tests -v` in this directory.
2. For persistent queues, create an empty Supabase project and run [database/schema.sql](database/schema.sql) once in its SQL editor. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the server environment. Use a publishable key with the anon role. Never use a service key. Stateless analyses run without these variables.
3. Run `python dev.py` and visit [localhost](http://localhost:8765/). Use localhost for secure-cookie handling. Keep this local development server on loopback.
4. For browser tests run `npx playwright install chromium` and `npm run verify`. The default target is the public deployment. Set `BASE_URL=http://localhost:8765` for local tests. Set `BROWSER_CHANNEL=chrome` to use installed Chrome. The tests use temporary browser contexts and remove their own queue items after successful assertions.
5. For Vercel use the repository root, the Other preset and the two server variables. The checked-in configuration builds dist and bundles the Python modules and model artifacts. Deploy with `vercel deploy --prod` after checking the target team and project. The deployed release was published with the CLI.

## Data handling and trade-offs

Deskly and Jobfind use a shared HttpOnly, Secure, SameSite=Strict cookie containing a random 256-bit browser token. Supabase stores the token digest with each row. A row-level security policy checks the request token and the database increments revisions on write. The cookie renews for 90 days when the queue is used. There is no account recovery or cross-device sync. Losing a cookie does not erase the database records. Delete items before leaving a shared device. The browser follows 100-row pages to load the entire queue. Search, stage and priority filters apply to the loaded data, and CSV exports respect those filters. Concurrent tabs must reload after a conflicting update.

The backup tool downloads all titles, notes, priorities and states in a plain JSON file. Keep it private. Import in the same app on a second device to copy records. The importer skips exact matches. A changed record is a separate copy. IDs, revision numbers, timestamps and browser credentials stay out of the file. The restore limit is 20 MB. Each group of 25 records is a separate write. Refresh and check the imported rows after an interruption. A saved backup is required to recover records if the browser cookie is lost.

This is a public, personal-workspace release. Do not use it as a shared company help desk or store sensitive records. An operator should add account recovery, retention limits and per-user quotas before onboarding teams. SMS, CSV, score, job analysis and forecast inputs are processed in memory. Only explicit queue saves persist text. Hosting providers may retain request metadata. Input limits and computed errors are returned explicitly. CSV matching does not verify ownership or deliverability. Use UTF-8 with commas, tabs or semicolons.

## Verification

Twenty-one Python tests cover inference, validation, deduplication, schema overrides and metrics. The Playwright suite exercises all six production routes at widths of 1366 and 390 pixels. It checks user-supplied inputs, file upload, a spreadsheet-safe export, reload, isolated browser contexts, edits, deletion and restoring a backup in a separate browser. It checks horizontal overflow at both widths. Browser tests do not measure model accuracy, provider outages or multi-user load. See [evaluation](EVALUATION.md) for the held-out comparisons.

The button source is adapted from shadcn/ui under its [MIT notice](web/LICENSE-shadcn.md). Training data attributions appear in [EVALUATION.md](EVALUATION.md).

To test interrupted writes, build the web client, configure the server variables, and run `python -m tests.interrupted`. It starts a loopback server and simulates a lost acknowledgement after each successful queue write. The browser verifies the saved state with a read before confirming a change. This test uses temporary workspaces in the configured Supabase project.
