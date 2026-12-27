# Frontend integration

Send same-origin JSON to `POST /api/index`. Keep the Vercel frontend and API on the same origin. Clients on another domain can deploy this handler alongside their UI. Do not forward the cookie through an untrusted host. The response is JSON with Cache-Control private, no-store.

| app | Required properties | Response |
|---|---|---|
| sms | message, 1–3000 characters | label, score from 0 to 1 or null, weighted signals, vocabulary coverage |
| demand | counts, a string with 14–1500 daily numbers or a two-column date,count CSV | forecast, date, method, estimates, recent, backtest_days, backtest, mae, recent_error_range |
| ipl | over 5–19, runs 0–500, wickets 0–9, all integers | projected, remaining, run_rate, overs_left, pace, wickets_left, historical_range, reference_states, outside_history |
| jobs | skills as a comma-separated string, description as text | matched, missing, evidence, coverage, experience, signals |
| csv | csv as text, optional mapping from destination fields to input column names | headers, mapping, records, rejected and issues with source record numbers |

SMS abstains below two distinct recognized words or 30% vocabulary coverage. Dated forecasts require ascending, consecutive ISO dates. The last supplied date determines the forecast date. With fewer than 28 days the error range is null. IPL omits the historical range outside the training bounds for runs or wickets at that over. Jobfind groups synonyms in its curated list and returns the matching phrase for each skill. CSV issues identify earlier duplicate records and fields removed from otherwise usable contacts.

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
const score = await call('ipl', {over:10, runs:85, wickets:3})
const preview = await call('csv', {csv:'Who,Mail\nLee,lee@example.org', mapping:{name:'Who'}})
```

## Queue contract

Use app deskly or jobs with an action. Initialize with list before permitting changes. Use the returned ID and integer revision exactly as supplied. Updates replace editable fields. Send the entire edited record. Refresh on HTTP 409 before resubmitting.

```js
await call('deskly', {action:'list'})
const {items:[item]} = await call('deskly', {action:'create', title:'Update invoice address', notes:'Awaiting confirmation', priority:'High'})
const {items:[edited]} = await call('deskly', {...item, action:'update', state:'Waiting'})
await call('deskly', {action:'delete', id:edited.id, revision:edited.revision})
```

Titles have a 140-character limit. Notes have a 2500-character limit. Priorities are Low, Medium, High and Urgent. Ticket states are Open, In progress, Waiting, Resolved and Closed. Job states are Saved, Applied, Interview, Offer and Closed. Queue mutations return the affected item in the items array. List returns 100 per page in descending update and ID order. Send each returned next_cursor object as cursor on the next list request until next_cursor is absent. Concurrent writes can move items between pages. Refresh for a new view.

The browser downloads a plain JSON object containing version 1, app, and records. Only title, notes, state and priority are exported. The web client validates the selected backup, checks the current workspace for exact matches, and asks before restoring. A restore request takes 1–25 records and inserts new rows in one database statement. It cannot overwrite the old rows or assign ownership. Each batch commits independently. The API itself does not deduplicate direct restore requests. If a write response is interrupted, read the queue and check the result before retrying.

Errors use a single error field. Codes include 400 for malformed JSON, 403 for cross-origin browser submissions, 409 for stale or missing records, 413 for request size, 415 for non-JSON, 422 for invalid inputs and 503 for an unavailable dependency. A GET reports the service version only.
