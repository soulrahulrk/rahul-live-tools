# Issue Radar

[Open the app](https://rahul-live-tools.vercel.app/radar/) · [Model](models/radar.json) · [Measurements](models/radar_metrics.json) · [Training](training/radar.py) · [Ranking code](core/ranking.py)

A maintainer needs to know whether a new bug report describes an existing problem. [GitHub supports marking duplicates](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/marking-issues-or-pull-requests-as-a-duplicate). A wrong merge can hide a different failure. Issue Radar keeps the final call with a reviewer.

## Using it

Paste a public GitHub issue URL. The browser reads the issue and makes up to three anonymous [GitHub search requests](https://docs.github.com/en/rest/search/search) for earlier reports in the same repository. A focused title pair, broader title search and title/body search each return up to 50 items. The browser combines results by issue number. Search is partial and can be rate limited. A redirected or renamed repository may require the current URL.

Switch between learned rank, BM25 and all reports. Click a candidate to compare terms, missing title tokens, matched error signatures and an excerpt. Source order includes every eligible candidate, including those missed by the retrieval stage. Filter this list by title or issue number. Review the linked original before acting.

Duplicate, Related and Different record a decision in this browser. A repeated decision for the same pair replaces the earlier one. Export includes the two numbers, repository, ranks, model version, verdict and time. No raw report text is in the log. Decisions are never sent to GitHub or used for training. Clearing site data removes them. There is no account sync or private repository access.

## Import format

Choose Import JSON and provide a single-repository export. Only use public or redacted material. The browser sends issue excerpts to the ranking API for processing in memory. No credentials are needed.

```json
{
  "repo": "example/editor",
  "issue": {
    "number": 20, "title": "Editor hangs when pasting a long line",
    "created_at": "2026-04-03T11:30:00Z", "body": "Paste stops responding."
  },
  "candidates": [
    {"number": 2, "title": "Paste hangs on long lines", "created_at": "2026-02-01T08:00:00Z", "state": "open"},
    {"number": 5, "title": "Line count is clipped", "created_at": "2026-03-01T10:00:00Z"}
  ]
}
```

The example illustrates the schema. The public URL workflow makes real GitHub requests. Up to 500 candidate records, 3 MB source file and 500,000 bytes after preparation. The browser truncates titles to 260 and bodies to 1,300 code units. Use unique positive issue numbers and ISO creation times with time zones. Include the pull_request attribute on pull requests so they are excluded. The API accepts this object with an extra `"app":"radar"` field at `POST /api/index`. It accepts up to 1,800 body characters. It excludes the query number and same-time or later reports. Ranks outside their pools are null.

## Local batch workflow

For sensitive backlogs, use Python 3.13 locally. Supply a JSON array of GitHub issue objects from one repository. The batch command does not call GitHub or Vercel. Input is sorted by creation time. It updates a local inverted index after each timestamp group and emits each issue's top candidates as CSV. Issues with no match have a blank candidate. It keeps reports and their index in memory.

```sh
python triage.py issues.json --limit 5 > reviews.csv
python -m unittest discover -s tests
```

For the web app, follow [setup](README.md#run-locally). Issue Radar needs no Supabase variables. Run `node tests/radar.mjs` after installing Playwright Chromium. Set BASE_URL for localhost. Set LIVE_GITHUB=1 for the additional public search. The live check uses a historical VS Code issue and checks that a linked earlier report can be found in the complete result list. Search availability and ordering can change.

## Data and protocol

Avinash Patil, [GitBugs, 2025](https://arxiv.org/abs/2504.09651), [pinned dataset](https://github.com/av9ash/gitbugs/tree/eadf2d6794990a1aaa26d0ae15391f29f8969301), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We transformed the public Firefox and VS Code archives into candidate features. Raw reports are excluded from the release. No issue comments, user accounts, closure fields or duplicate IDs are input features.

- Firefox has 24,824 distinct issue IDs. Keep a query when its resolution is DUPLICATE, its linked target exists in the archive and the target predates the query. There are 1,821 eligible queries. Training uses 1,132 through 2022. Validation uses 233 in 2023 and the later test uses 456 from 2024 onward.
- VS Code has 32,828 distinct issue IDs. The combined CSV lists references grouped by earlier issue. We reverse those references and keep only links to earlier archived reports. This yields 255 query IDs. These are weak labels. Treat transfer as a separate stress test.
- For each query, search only documents created earlier. The index includes unlabeled reports and previous duplicates. Prior reports from the same bug family may occur in more than one time window. Descriptions can contain later edits. The archive does not reconstruct the exact text visible on opening day.
- Use a title IDF baseline and a BM25 variant with title terms boosted on both sides, k1 of 1.2 and b of 0.75. Retrieve the union of 36 BM25 hits and ten title hits. For large indexes we skip terms in more than 25% of reports, with a floor of 50. This can suppress useful words in a search-filtered corpus.
- Learn from 43,735 retrieved candidate pairs, including 856 labeled positives. Other retrieved reports are hard negatives by assumption. Some are likely unlabeled duplicates. Missed positives stay in evaluation denominators. Sixteen features cover lexical scores, token overlap, title trigrams, adjacent word pairs, shared error signatures and length. Fit 95 gradient-boosted trees of depth three, learning rate 0.06 and seed 42. The serving code reads exported JSON, with no Python pickle. A check on every 17th training pair found zero absolute difference from scikit-learn probabilities on this run.

## Results

Each cell gives the number of queries with a linked earlier report in the first 1, 5 and 10 positions. MRR@10 is the mean reciprocal rank of the first linked hit, counting misses as zero. The denominator includes every eligible query.

| Split | Queries | Title hits | BM25 hits | Learned hits | MRR@10 BM25 / learned | Reached pool |
|---|---:|---:|---:|---:|---:|---:|
| Firefox validation | 233 | 56 / 80 / 89 | 72 / 102 / 120 | 61 / 97 / 123 | 0.362 / 0.338 | 155 |
| Firefox later test | 456 | 75 / 134 / 150 | 99 / 168 / 202 | 94 / 171 / 199 | 0.284 / 0.276 | 266 |
| VS Code transfer | 255 | 35 / 57 / 73 | 40 / 66 / 89 | 36 / 81 / 95 | 0.209 / 0.211 | 132 |

BM25 won at rank one on all three splits. The learned order returned more linked targets in the first five positions on the later Firefox and VS Code sets. It lost on the validation set. No significance claim is implied. The UI starts with BM25 for pools smaller than 36 after a small import exposed a ranking inversion. Both orders are available. The default switch is a product heuristic and was not benchmarked as a third model.

**Limitations.** The benchmark asks which earlier issue matches a known duplicate. It cannot measure precision for new reports with no duplicate. Raw ranking scores are uncalibrated. The live search covers only a subset of GitHub and differs from full archive replay. Missing targets are unrecoverable by the ranker. For example, a public search for microsoft/vscode#110212 returned 85 candidates, including #100338. Neither ranked list surfaced that report. The word “terminal” occurred in 69 reports, and “lags” and “lag” were treated as different terms. The full list exposed that failure.

## Reproduction

From the repository root, install the versions in training/requirements.txt. The download script verifies SHA-256 against the checked-in manifest. Running the training script locally replaces the model and report in the working directory. Use a clean checkout for comparison.

```sh
python -m pip install -r training/requirements.txt
python training/download_radar.py
python training/radar.py
```

The released run used a free Colab CPU with Python 3.13.18, scikit-learn 1.6.1 and NumPy 2.4.6. With an authenticated [Colab CLI](https://github.com/googlecolab/google-colab-cli), run the download step above, then use a fresh session.

```sh
colab new -s issue-radar
colab upload -s issue-radar core/ranking.py /content/ranking.py
colab upload -s issue-radar data/Firefox_bugs.csv.zip /content/Firefox_bugs.csv.zip
colab upload -s issue-radar data/Firefox_bugs-combined.csv /content/Firefox_bugs-combined.csv
colab upload -s issue-radar data/vscode_bugs.csv.zip /content/vscode_bugs.csv.zip
colab upload -s issue-radar data/vscode_bugs-combined.csv /content/vscode_bugs-combined.csv
colab exec -s issue-radar --env DATA_DIR=/content --timeout 600 -f training/radar.py
colab download -s issue-radar /content/radar.zip radar.zip
colab stop -s issue-radar
```

## Next experiments

1. Freeze a separate prospective public evaluation. Track candidate recall, search misses, label availability, response time and rate limiting. Keep newly observed cases separate from this benchmark.
2. Compare morphological normalization and semantic retrieval on training and validation splits. Track query latency and memory on CPU. Compare reranking with and without lexical candidates.
3. Investigate abstention with independently reviewed negative examples, and report precision at a fixed review budget. Do not infer a negative label from silence.
4. Test larger backlogs, update handling, accessible keyboard review and release rollback. Publish improvements only after side-by-side validation and production checks.

## External transfer replay and combined rank

The [pinned Thunderbird archive](https://github.com/av9ash/gitbugs/tree/eadf2d6794990a1aaa26d0ae15391f29f8969301/thunderbird) was evaluated separately with frozen weights. This is retrospective, with no claim of prospective performance. Run `python training/transfer.py` from the project root. It checks both source hashes, writes aggregate results and a local ID-only error manifest under data. [Released metrics](models/transfer.json) matched the Colab CPU replay. To repeat in Colab upload core/ranking.py, models/radar.json and training/transfer.py to /content and run the script with MODEL=/content/radar.json.

From 15,192 reports, 1,562 linked duplicate queries lacked an earlier linked target in this archive. Of 1,652 eligible queries, retrieval missed 495 entirely. The learned order put 250 below rank ten and 907 in the top ten. The learned and BM25 lists each contribute 1/(60 + rank) to a combined score. Absent items contribute zero. This cannot rescue retrieval misses.

| Method | Hits at 1 | Hits at 5 | Hits at 10 | MRR@10 |
|---|---:|---:|---:|---:|
| BM25 | 428 | 798 | 941 | 0.35221 |
| Learned | 381 | 755 | 907 | 0.32632 |
| Combined | 421 | 802 | 945 | 0.35319 |

The combined method gained four top-ten hits over BM25 and lost seven first-place hits. No significance claim. The app and batch tool default to combined ranking for pools of 36 or more and BM25 for smaller pools. The table measures each full method separately. Testing the product switch on a prospective cohort remains future work.
