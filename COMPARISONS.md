# Engineering comparisons

These are design references for independently written changes. No upstream source, models or datasets were vendored. No comparative speedup claim is made.

| Workflow | Code inspected | Decision and limit |
|---|---|---|
| Innings | [Chase state engine](https://github.com/manimod7/chase/blob/26ef7cbd6/backend/app/engine.py) | Recompute the existing score and win models for four possible six-ball outcomes. Exclude ended games. This is conditional inference without player strength or event simulation. |
| Invoice review | [invoice2data templates](https://github.com/invoice-x/invoice2data/blob/4772e26f5/src/invoice2data/extract/invoice_template.py) | Keep extracted fields separate from validation. Report invoice minus PO in INR, omit ambiguous variances and export only exceptions. The parser still requires labelled text. |
| Deskly | [Zammad escalation](https://github.com/zammad/zammad/blob/fb5f344cd/app/models/ticket/escalation.rb) | Add local elapsed-time review targets since last update, including weekends. Urgent 4h, high 24h, medium 72h, low 168h. These are defaults for triage, without business calendars or notification delivery. |
| Jobfind and College Placement Intelligence | [Resume Matcher text matching](https://github.com/srbhr/Resume-Matcher/blob/e4411fdca/apps/backend/app/services/text_match.py) | Show a normalized posting excerpt per matched skill. Separately deduplicate repeated placement criteria and distinguish unlisted evidence from matched skills. No semantic equivalence is inferred. |
| Jack | [Haystack document joining](https://github.com/deepset-ai/haystack/blob/604d2963c/haystack/components/joiners/document_joiner.py) | Rank by retrieval score, deduplicate title/year and enforce the estimated character budget. Local generation still needs model weights. |
| Issue Radar | [ranx RRF](https://github.com/AmenRa/ranx/blob/7363db0c3/ranx/fusion/rrf.py) | Combine learned and BM25 ranks with a fixed offset of 60. See [external replay](RADAR.md). |

Run Python tests with `python -m unittest discover -s tests`, then `node --test tests/followup.mjs tests/invoices.mjs`. After `npm ci` and `npm run build`, run `npm run verify` with Playwright Chromium installed. Queue tests create and clean up isolated records on the target origin. Set BASE_URL to change the default production origin.
