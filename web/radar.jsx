import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronLeft,
  CircleDot,
  Download,
  FileJson,
  GitCompareArrows,
  History,
  Link2,
  Radar,
  Trash2,
} from "lucide-react";
import { Button } from "./button";
import { fromGitHub, run } from "./issues.mjs";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/jetbrains-mono";
import "./radar.css";

const docs =
  "https://github.com/soulrahulrk/rahul-live-tools/blob/main/RADAR.md";
const key = "radar.reviews.v1";
function readLog() {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value)
      ? value.filter(
          (x) =>
            x &&
            typeof x.repo === "string" &&
            typeof x.date === "string" &&
            typeof x.verdict === "string" &&
            Number.isInteger(x.number) &&
            Number.isInteger(x.target),
        )
      : [];
  } catch {
    return [];
  }
}
function download(log) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(log, null, 2)], { type: "application/json" }),
  );
  link.download = "issue-reviews.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
function Scope() {
  return (
    <svg viewBox="0 0 300 270" aria-hidden="true" className="scope">
      <defs>
        <pattern
          id="points"
          width="13"
          height="13"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1.5" cy="1.5" r="1" fill="#b1cabf" />
        </pattern>
        <linearGradient id="sweep" x1="0" x2=".8" y1="1" y2="0">
          <stop stopColor="#b8e56e" stopOpacity=".02" />
          <stop offset="1" stopColor="#b3ed6c" />
        </linearGradient>
      </defs>
      <rect width="300" height="270" fill="url(#points)" />
      <g
        transform="translate(148,134)"
        stroke="#699387"
        strokeWidth=".7"
        fill="none"
      >
        {[31, 60, 89, 118].map((r) => (
          <circle key={r} r={r} />
        ))}
        <path d="M-132 0h264M0-130v260" strokeDasharray="4 5" />
        <path
          d="M0 0L-67 -97A118 118 0 0 1 91 -75Z"
          fill="url(#sweep)"
          stroke="none"
        />
        <path d="M0 0L91 -75" strokeWidth="1.6" stroke="#006154" />
        {[
          [0, 0],
          [55, -45],
          [-39, -19],
          [-85, 40],
          [33, 77],
          [11, -100],
        ].map(([x, y], i) => (
          <g key={i} transform={"translate(" + x + "," + y + ")"}>
            <circle r={i === 1 ? 11 : 8} fill="#fff" stroke="#096957" />
            <circle
              r={i === 1 ? 6 : 3.5}
              stroke="none"
              fill={i === 1 ? "#d45b2e" : "#076756"}
            />
          </g>
        ))}
        <path d="M66 -45H118l14 14" stroke="#d45b2e" />
      </g>
    </svg>
  );
}
function App() {
  const [mode, setMode] = useState("url");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState(null);
  const [pending, progress] = useState("");
  const [error, fail] = useState("");
  const [result, show] = useState(null);
  const [method, order] = useState("model_rank");
  const [log, save] = useState(readLog);
  const [term, findReview] = useState(""),
    [verdict, chooseVerdict] = useState(""),
    [depth, expand] = useState(10);
  const reviews = log.filter(
    (x) =>
      (!verdict || x.verdict === verdict) &&
      [x.repo, "#" + x.number, "#" + x.target, x.date.slice(0, 10)]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );

  const [warning, warn] = useState("");
  const [selection, select] = useState(null);
  const [filter, search] = useState("");
  const rows = (result?.matches || [])
    .filter((r) =>
      method === "source_order"
        ? (r.title + " #" + r.number)
            .toLowerCase()
            .includes(filter.trim().toLowerCase())
        : r[method] && r[method] <= 10,
    )
    .sort((a, b) => a[method] - b[method]);
  const active = rows.find((r) => r.number === selection) || rows[0];
  function reset() {
    fail("");
    search("");
    show(null);
    select(null);
    order("model_rank");
  }
  async function analyze(e) {
    e.preventDefault();
    reset();
    progress("Reading issue…");
    try {
      let input;
      if (mode === "url") input = await fromGitHub(url, progress);
      else {
        if (!file || file.size > 3000000)
          throw Error("Choose a JSON export under 3 MB.");
        const { repo, issue, candidates } = JSON.parse(await file.text());
        input = { repo, issue, candidates };
      }
      progress("Comparing text and ranking candidates…");
      const report = await run(input);
      // The training pools usually contained at least 36 matches. Scores
      // can reverse obvious lexical matches in very small collections.
      order(
        !report.pool
          ? "source_order"
          : report.pool < 36
            ? "bm25_rank"
            : "fusion_rank",
      );
      show(report);
    } catch (e) {
      fail(
        e instanceof SyntaxError
          ? "Check your JSON file against the import format."
          : e.message,
      );
    } finally {
      progress("");
    }
  }
  function store(next) {
    save(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn("");
    } catch {
      warn(
        "Browser storage is unavailable. Export this session before leaving.",
      );
    }
  }
  const latest = (r) =>
    log.find(
      (entry) =>
        entry.repo === result.repo &&
        entry.number === result.number &&
        entry.target === r.number,
    );
  function decide(verdict) {
    const previous = latest(active);
    const item = {
      repo: result.repo,
      number: result.number,
      target: active.number,
      verdict,
      date: new Date().toISOString(),
      model: result.model,
      model_rank: active.model_rank,
      fusion_rank: active.fusion_rank,
      review_order: method,
      bm25_rank: active.bm25_rank,
    };
    store([item, ...log.filter((x) => x !== previous)]);
  }
  return (
    <main>
      <nav>
        <a href="/">
          <ChevronLeft /> All tools
        </a>
        <span>
          <Radar />
          Issue Radar
        </span>
        <a href={docs}>
          Method <ArrowUpRight />
        </a>
      </nav>
      <div className={"hero" + (result ? " slim" : "")}>
        <div>
          <div className="kicker">
            <CircleDot /> GitHub issue triage
          </div>
          <h1>
            {result
              ? "Review the evidence"
              : "Has someone reported this before?"}
          </h1>
          {!result && (
            <p>
              Compare a public GitHub issue with earlier reports. See which
              symptoms overlap and keep a record of your decisions.
            </p>
          )}
        </div>
        {!result && <Scope />}
      </div>
      <form onSubmit={analyze}>
        <fieldset disabled={!!pending}>
          <div className="line tabs">
            {[
              ["url", "GitHub issue", Link2],
              ["file", "Import JSON", FileJson],
            ].map(([id, label, Icon]) => (
              <Button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => {
                  setMode(id);
                  setFile(null);
                  reset();
                }}
              >
                <Icon />
                {label}
              </Button>
            ))}
          </div>
          <div className="line query">
            {mode === "url" ? (
              <input
                aria-label="Public issue URL"
                type="url"
                required
                value={url}
                placeholder="https://github.com/owner/repo/issues/123"
                onChange={(e) => {
                  setUrl(e.target.value);
                  reset();
                }}
              />
            ) : (
              <input
                aria-label="Issue export"
                type="file"
                required
                accept=".json,application/json"
                onChange={(e) => {
                  setFile(e.target.files[0]);
                  reset();
                }}
              />
            )}
            <Button>
              <GitCompareArrows />
              Find related issues
            </Button>
          </div>
          {mode === "url" ? (
            <small>
              Public issues only. GitHub search returns a partial history.{" "}
              <button
                type="button"
                className="link"
                onClick={() => {
                  setUrl("https://github.com/microsoft/vscode/issues/110212");
                  reset();
                }}
              >
                Use a real VS Code issue <ArrowRight />
              </button>
            </small>
          ) : (
            <small>
              Use public or redacted data. Reports go to the ranking service.{" "}
              <a href={docs + "#import-format"}>
                JSON format <ArrowUpRight />
              </a>
            </small>
          )}
        </fieldset>
        <div role="status">{pending}</div>
        {error && <p role="alert">{error}</p>}
      </form>
      {result && (
        <>
          <section className="source">
            <span className="mono">
              {result.repo} / #{result.number}
            </span>
            <h2>{result.issue.title}</h2>
            {result.issue.body && (
              <details>
                <summary>Read source excerpt</summary>
                <p>{result.issue.body.slice(0, 1300)}</p>
              </details>
            )}
            <small>
              {result.checked} earlier reports checked · {result.ignored}{" "}
              excluded · {result.pool} ranked{" "}
              {result.words ? "· GitHub search" : "· JSON import"}
            </small>
            {result.partial && (
              <p role="alert">
                GitHub returned partial results. Some related reports may be
                missing.
              </p>
            )}
          </section>
          {result.checked > 0 ? (
            <>
              {result.pool === 0 ? (
                <small className="hint">
                  No matching terms. You can still review all earlier issues.
                </small>
              ) : (
                result.pool < 36 && (
                  <small className="hint">
                    Small candidate pool. BM25 is shown first because the
                    learned model was trained on larger backlogs.
                  </small>
                )
              )}
              <div className="line split">
                <h2>
                  {method === "source_order"
                    ? "All earlier reports"
                    : "Closest reports"}
                </h2>
                <label>
                  Order by{" "}
                  <select
                    value={method}
                    onChange={(e) => {
                      order(e.target.value);
                      search("");
                      select(null);
                    }}
                  >
                    <option value="fusion_rank">
                      Combined · learned + BM25
                    </option>
                    <option value="model_rank">Learned rank</option>
                    <option value="bm25_rank">BM25 keywords</option>
                    <option value="source_order">
                      All reports ({result.checked})
                    </option>
                  </select>
                </label>
              </div>
              {method === "source_order" && (
                <input
                  className="filter"
                  aria-label="Filter reports"
                  placeholder="Filter by title or issue number"
                  value={filter}
                  onChange={(e) => {
                    search(e.target.value);
                    select(null);
                  }}
                />
              )}
              {active ? (
                <section className="results">
                  <div className="list">
                    {rows.map((r) => (
                      <button
                        key={r.number}
                        aria-pressed={r === active}
                        onClick={() => select(r.number)}
                      >
                        <span className="mono">
                          {String(r[method]).padStart(2, "0")} / #{r.number}{" "}
                          {latest(r) && <Check aria-label="Reviewed" />}
                        </span>
                        <b>{r.title}</b>
                        <small>
                          {r.state} · {r.date}
                        </small>
                      </button>
                    ))}
                  </div>
                  <article>
                    <div className="line split">
                      <span className="mono">#{active.number}</span>
                      <a
                        href={active.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open issue <ArrowUpRight />
                      </a>
                    </div>
                    <h2>{active.title}</h2>
                    <small>
                      Combined rank {active.fusion_rank || "outside pool"} ·
                      Learned rank {active.model_rank || "outside pool"} · BM25
                      rank {active.bm25_rank || "outside 36"}
                    </small>
                    <h3>Shared terms</h3>
                    <div className="line">
                      {!active.shared.length && (
                        <small>No exact terms shared</small>
                      )}
                      {active.shared.map((term) => (
                        <span className="chip" key={term}>
                          {term}
                        </span>
                      ))}
                    </div>
                    {active.snippet && (
                      <blockquote>{active.snippet}</blockquote>
                    )}
                    {!!active.signatures.length && (
                      <p>Shared signatures · {active.signatures.join(", ")}</p>
                    )}
                    {!!active.missing.length && (
                      <small>
                        Only in the source title · {active.missing.join(", ")}
                      </small>
                    )}
                    <h3>Your decision</h3>
                    <div className="line verdict">
                      {["Duplicate", "Related", "Different"].map((v) => (
                        <Button
                          key={v}
                          aria-pressed={latest(active)?.verdict === v}
                          onClick={() => decide(v)}
                        >
                          {v}
                        </Button>
                      ))}
                    </div>
                    <small role="status">
                      {latest(active)
                        ? "Recorded as " +
                          latest(active).verdict.toLowerCase() +
                          ". "
                        : ""}
                      Nothing is posted to GitHub. Review the original before
                      acting.
                    </small>
                  </article>
                </section>
              ) : (
                <p className="hint">
                  No results in this view. Try another order or change your
                  search.
                </p>
              )}
            </>
          ) : (
            <section className="source">
              <h2>No earlier issues</h2>
              <p>
                Try a broader backlog. A missing match does not establish that
                the report is new.
              </p>
            </section>
          )}
        </>
      )}
      <section className="log">
        <div className="line split">
          <h2>
            <History /> Review log <span className="count">{log.length}</span>
          </h2>
          {!!log.length && (
            <div className="line">
              <Button onClick={() => download(log)}>
                <Download /> Export decisions
              </Button>
              <Button
                className="clear"
                onClick={() => {
                  if (confirm("Clear all reviews from this browser?")) {
                    store([]);
                    findReview("");
                    chooseVerdict("");
                    expand(10);
                  }
                }}
              >
                <Trash2 />
                Clear
              </Button>
            </div>
          )}
        </div>
        <p>
          Issue numbers, decisions and ranks stay in this browser. Export your
          reviews before clearing site data.
        </p>
        {warning && <p role="alert">{warning}</p>}
        {log.length > 0 && (
          <>
            <div className="review-filters">
              <input
                type="search"
                aria-label="Search reviews"
                placeholder="Repository, issue number or date"
                value={term}
                onChange={(e) => {
                  findReview(e.target.value);
                  expand(10);
                }}
              />
              <select
                aria-label="Filter decisions"
                value={verdict}
                onChange={(e) => {
                  chooseVerdict(e.target.value);
                  expand(10);
                }}
              >
                <option value="">All decisions</option>
                {["Duplicate", "Related", "Different"].map((v) => (
                  <option key={v} value={v}>
                    {v} ({log.filter((x) => x.verdict === v).length})
                  </option>
                ))}
              </select>
            </div>
            <div className="line split">
              <small>{reviews.length} matching reviews</small>
              {(term || verdict) && reviews.length > 0 && (
                <Button onClick={() => download(reviews)}>
                  Export matches
                </Button>
              )}
            </div>
          </>
        )}
        {reviews.slice(0, depth).map((x) => (
          <div className="entry" key={x.repo + x.number + "-" + x.target}>
            <span>
              {x.repo} #{x.number} → #{x.target}
            </span>
            <b>{x.verdict}</b>
            <small>{x.date.slice(0, 10)}</small>
          </div>
        ))}
        {reviews.length > depth && (
          <Button onClick={() => expand(depth + 10)}>Show more reviews</Button>
        )}
      </section>
      <footer>
        Ranked by lexical search and 95 gradient-boosted trees.{" "}
        <a href={docs}>
          Benchmarks and limitations <ArrowUpRight />
        </a>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
