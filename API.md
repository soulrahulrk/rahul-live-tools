# Frontend integration

Send same-origin JSON to `POST /api/index`. Keep the Vercel frontend and API on the same origin. Clients on another domain can deploy this handler alongside their UI. Do not forward the cookie through an untrusted host. The response is JSON with Cache-Control private, no-store.

| app | Required properties | Response |
|---|---|---|
| radar | repo, issue and candidates from the [import format](RADAR.md#import-format) | checked, ignored, pool, model and all earlier reports with optional model and BM25 ranks |
| ipl | innings 1 or 2, over 0–19, ball 0–5 (default 0), runs 0–500, wickets 0–9, first_innings_total 0–500 required for chase | projected, expected_total, win_probability (batting side, 0–1), needed, balls_left, model. Raw chase totals can overshoot the target. Use win_probability for chases. |
| ipl (legacy, omit innings) | over 5–19, runs 0–500, wickets 0–9, all integers | projected, remaining, run_rate, overs_left, pace, wickets_left, historical_range, reference_states, outside_history |
| jobs | skills as a comma-separated string, description as text | matched, missing, evidence, coverage, experience, signals |
| csv | csv as text, optional mapping from destination fields to input column names | headers, mapping, records, rejected and issues with source record numbers |

Legacy IPL omits the historical range outside the training bounds for runs or wickets at that over. Jobfind groups synonyms in its curated list and returns the matching phrase for each skill. CSV issues identify earlier duplicate records and fields removed from otherwise usable contacts.

CSV accepts up to 2,000 records, 60 columns and 350,000 characters. The total request must fit 500,000 bytes. Choose a unique source per destination from name, first, last, email, phone, company and city. Send an empty string to ignore a field. Record numbers include the header. The server requires a syntactically usable email or phone, preserves the first occurrence of each accepted contact and rejects later duplicate emails or phone numbers. The browser escapes cells beginning with formula characters before download. The preview shows the first eight accepted rows.

```js
async function call(app, fields) {
  const response = await fetch('/api/index', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    credentials: 'same-origin',
    body: JSON.stringify({app, ...fields})
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}
const score = await call('ipl', {innings:1, over:10, runs:63, wickets:3})
const preview = await call('csv', {csv:'Who,Mail\nLee,lee@example.org', mapping:{name:'Who'}})
```

## Queue contract

Use app deskly or jobs with an action. Initialize with list before permitting changes. If verify_cookie is true, repeat list with require_workspace set to true. Missing cookies return HTTP 428 on that check, on later pages and on all writes. Preserve the draft when comparing a stale revision. Use the returned ID and integer revision exactly as supplied. Updates replace editable fields. Send the entire edited record. Refresh on HTTP 409 before resubmitting.

```js
const first = await call('deskly', {action:'list'})
if (first.verify_cookie) await call('deskly', {action:'list', require_workspace:true})
const {items:[item]} = await call('deskly', {action:'create', title:'Update invoice address', notes:'Awaiting confirmation', priority:'High'})
const {items:[edited]} = await call('deskly', {...item, action:'update', state:'Waiting'})
await call('deskly', {action:'delete', id:edited.id, revision:edited.revision})
```

Titles have a 140-character limit. Notes have a 2500-character limit. Priorities are Low, Medium, High and Urgent. Ticket states are Open, In progress, Waiting, Resolved and Closed. Job states are Saved, Applied, Interview, Offer and Closed. Queue mutations return the affected item in the items array. List returns 100 per page in descending update and ID order. Send each returned next_cursor object as cursor on the next list request until next_cursor is absent. Concurrent writes can move items between pages. Refresh for a new view.

The browser downloads a plain JSON object containing version 1, app, and records. Only title, notes, state and priority are exported. The web client validates the selected backup, checks the current workspace for exact matches, and asks before restoring. A restore request takes 1–25 records and inserts new rows in one database statement. It cannot overwrite the old rows or assign ownership. Each batch commits independently. The API itself does not deduplicate direct restore requests. If a write response is interrupted, read the queue and check the result before retrying.

Errors use a single error field. Codes include 400 for malformed JSON, 403 for cross-origin browser submissions, 409 for stale or missing records, 413 for request size, 415 for non-JSON, 422 for invalid inputs, 428 for a missing queue cookie and 503 for an unavailable dependency. A GET reports the service version only.

New fields are additive. IPL requests specifying innings include scenarios for the next six legal balls. Each gives added runs, wickets lost, batting-side win_probability and a first-innings projected total or null. Jobfind returns excerpts keyed by matched skill. Radar matches include fusion_rank or null outside the pool. These normalized excerpts can contain user text. Keep them private.
