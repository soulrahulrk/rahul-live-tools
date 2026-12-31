import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  Inbox,
  BriefcaseBusiness,
  Files,
  ChartNoAxesCombined,
  Radar,
  Download,
  Plus,
  Check,
  Trash2,
  RefreshCcw,
  ChevronLeft,
} from "lucide-react";
import { Button } from "./button";
import SearchFiles from "./search.jsx";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";

const catalog = {
  radar: [
    Radar,
    "Issue Radar",
    "Find duplicate GitHub issues",
    "Compare earlier reports and save a triage decision.",
  ],
  deskly: [
    Inbox,
    "Deskly",
    "Resolve support tickets",
    "Keep track of requests, priorities and next steps.",
  ],
  csv: [
    Files,
    "Lead mapper",
    "Review documents and CSVs",
    "Check invoices against purchase orders, search documents or clean a contact list.",
  ],
  ipl: [
    ChartNoAxesCombined,
    "Innings",
    "Project an IPL total",
    "Forecast a first-innings total or check the odds of a successful chase.",
  ],
  jobs: [
    BriefcaseBusiness,
    "Jobfind",
    "Review a job posting",
    "Check skill coverage and track an application through to an offer.",
  ],
};
const slug = location.pathname.split("/")[1];
const id = catalog[slug] ? slug : "";
const items = Object.entries(catalog);
const tool = id ? catalog[id] : null;
document.body.dataset.app = id;
async function request(data) {
  const res = await fetch("/api/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app: id, ...data }),
  });
  if (!res.headers.get("Content-Type")?.includes("application/json"))
    throw Error("Service unavailable. Try again shortly.");
  const result = await res.json();
  if (!res.ok)
    throw Object.assign(Error(result.error || "Request failed"), {
      status: res.status,
    });
  return result;
}
function exportRows(rows, name) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const cell = (v) => {
    const value = String(v ?? "");
    return (
      '"' +
      (/^\s*[=+@-]|^[\r\n\t]/.test(value) ? "'" : "") +
      value.replaceAll('"', '""') +
      '"'
    );
  };
  const text = [
    columns.map(cell).join(","),
    ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
  ].join("\r\n");
  download("\uFEFF" + text, name + ".csv", "text/csv;charset=utf-8");
}
function download(text, filename, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const Empty = ({ children }) => <div className="empty">{children}</div>;
function Card({ children, extra = "" }) {
  return <section className={"card " + extra}>{children}</section>;
}
function Menu() {
  return (
    <div className="menu">
      {items.map(([key, [Icon, name, title, desc]], i) => (
        <a key={key} href={"/" + key + "/"} data-app={key}>
          <div className="flex">
            <span className="icon">
              <Icon />
            </span>
            <small>0{i + 1} / 05</small>
          </div>
          <h2>
            {name} <ArrowUpRight size={22} />
          </h2>
          <p>{desc}</p>
        </a>
      ))}
    </div>
  );
}
function Banner() {
  const Icon = tool ? tool[0] : null;
  return (
    <>
      <nav>
        <a href="/">
          <span className="mark">RK</span> Rahul Kadyan
        </a>
        {tool ? (
          <a href="/">
            <ChevronLeft size={16} /> All tools
          </a>
        ) : (
          <a href="https://github.com/soulrahulrk/rahul-live-tools">
            Source <ArrowUpRight size={16} />
          </a>
        )}
      </nav>
      <header>
        <div className="cap">
          {tool ? (
            <>
              <Icon size={19} />
              {tool[1]}
            </>
          ) : (
            "Rahul Kadyan / Tools"
          )}
        </div>
        <h1>{tool ? tool[2] : "Working projects"}</h1>
        <p>
          {tool
            ? tool[3]
            : "Find related issues, manage requests and work with real data."}
        </p>
      </header>
    </>
  );
}
function Input({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
const Combo = ({ label, choices, ...props }) => (
  <label>
    {label}
    <select {...props}>
      {choices.map((s) => (
        <option value={s} key={s}>
          {s || "Ignore"}
        </option>
      ))}
    </select>
  </label>
);
function DownloadButton({ rows, name, title }) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={!rows.length}
      onClick={() => exportRows(rows, name)}
    >
      <Download size={16} />
      {title}
    </Button>
  );
}
function ErrorLine({ message }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null;
}
const initial = {
  title: "",
  state: id === "jobs" ? "Saved" : "Open",
  priority: "Medium",
  notes: "",
};
function portable({ title, notes, priority, state }) {
  return { title, notes, priority, state };
}
async function mutate(action, selected, rows) {
  try {
    const { items } = await request({ ...selected, action });
    const rest = rows.filter((r) => r.id !== selected.id);
    return action === "delete" ? rest : [items[0], ...rest];
  } catch (e) {
    if (e.status && e.status < 500) throw e;
    const current = await allItems();
    const wanted = JSON.stringify(
      portable({
        ...selected,
        title: selected.title.trim(),
        notes: selected.notes.trim(),
      }),
    );
    const matches = (r) => JSON.stringify(portable(r)) === wanted;
    const item = current.find((t) => t.id === selected.id);
    if (action === "delete" && !item) return current;
    if (
      action === "update" &&
      item?.revision === selected.revision + 1 &&
      matches(item)
    )
      return current;
    const previous = new Set(rows.map((r) => r.id));
    if (
      action === "create" &&
      current.some((t) => !previous.has(t.id) && matches(t))
    )
      return current;
    throw Error(
      "Could not confirm the change. Refresh the queue before retrying.",
    );
  }
}
function saveBackup(rows) {
  const backup = JSON.stringify({
    version: 1,
    app: id,
    records: rows.map(portable),
  });
  download(backup, id + "-backup.json", "application/json");
}
async function allItems(allowNew = false) {
  const found = new Map();
  let cursor;
  do {
    const page = await request({
      action: "list",
      cursor,
      require_workspace: !allowNew,
    });
    if (page.verify_cookie) {
      if (!allowNew)
        throw Object.assign(
          Error("Enable cookies and refresh the queue before saving."),
          {
            status: 428,
          },
        );
      return allItems();
    }
    for (const item of page.items)
      if (!found.has(item.id)) found.set(item.id, item);
    cursor = page.next_cursor;
  } while (cursor);
  return [...found.values()];
}
function openQueue() {
  // Two first-time tabs must not issue different cookies at the same time.
  const open = () => allItems(true);
  return navigator.locks
    ? navigator.locks.request("rk-queue-open", open)
    : open();
}
function missingItems(backup, rows, states) {
  if (
    backup?.version !== 1 ||
    backup.app !== id ||
    !Array.isArray(backup.records)
  )
    throw Error("Select a JSON backup from this tool.");
  const key = (row) => JSON.stringify(portable(row));
  const existing = new Map();
  for (const row of rows)
    existing.set(key(row), (existing.get(key(row)) || 0) + 1);
  const result = [];
  for (const row of backup.records) {
    if (
      typeof row?.title !== "string" ||
      !row.title.trim() ||
      row.title.length > 140 ||
      typeof row.notes !== "string" ||
      row.notes.length > 2500 ||
      /[\u0000]/.test(row.title + row.notes) ||
      !states.includes(row.state) ||
      !["Low", "Medium", "High", "Urgent"].includes(row.priority)
    )
      throw Error("Check the backup. A record contains invalid fields.");
    const k = key(row);
    if (existing.get(k) > 0) existing.set(k, existing.get(k) - 1);
    else result.push(portable(row));
  }
  return result;
}
import { age, queueView, overdue } from "./queue.mjs";
function Queue({ job, setJob }) {
  const [days, setDays] = useState(""),
    [sort, setSort] = useState(""),
    [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((x) => x + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const [rows, setRows] = useState([]),
    [selected, choose] = useState(initial),
    [filter, change] = useState(""),
    [busy, wait] = useState(true),
    [ready, setReady] = useState(false),
    [conflict, setConflict] = useState(null),
    [error, fail] = useState(""),
    [status, info] = useState(""),
    [stage, setStage] = useState(""),
    [rank, setRank] = useState("");
  const isJob = id === "jobs",
    type = isJob ? "application" : "ticket";
  const states = isJob
    ? ["Saved", "Applied", "Interview", "Offer", "Closed"]
    : ["Open", "In progress", "Waiting", "Resolved", "Closed"];
  const edit = selected.id;
  const original = rows.find((r) => r.id === edit);
  const dirty =
    !!conflict ||
    JSON.stringify(portable(selected)) !==
      JSON.stringify(portable(original || initial));
  const discardOK = () => !dirty || confirm("Discard your unsaved changes?");
  function selectRecord(record) {
    choose(record);
    setConflict(null);
    info("");
    fail("");
  }
  function compareWith(current) {
    if (!edit) return;
    const latest = current.find((row) => row.id === edit);
    if (latest?.revision === selected.revision) return;
    if (dirty) setConflict({ latest });
    else {
      selectRecord(latest || initial);
      info(
        latest
          ? "Loaded the latest revision."
          : "This " + type + " was deleted.",
      );
    }
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const now = Date.now();
  const filtered = queueView(rows, { filter, stage, rank, days, sort, now });
  async function run(action) {
    if (
      action === "delete" &&
      !confirm("Delete this " + type + " permanently?")
    )
      return;
    wait(true);
    fail("");
    info("");
    try {
      if (action === "list") {
        const current = await openQueue();
        setRows(current);
        setReady(true);
        compareWith(current);
      } else {
        setRows(await mutate(action, selected, rows));
        change("");
        setStage("");
        setRank("");
        setDays("");
        choose(initial);
        info(action === "delete" ? "Deleted" : "Saved to your queue");
      }
    } catch (e) {
      if (action === "list" || e.status === 428) setReady(false);
      if (e.status === 409) {
        try {
          const current = await allItems();
          setRows(current);
          compareWith(current);
        } catch {
          setReady(false);
          fail(
            "Could not load the latest revision. Refresh the queue to compare your draft.",
          );
        }
      } else fail(e.message);
    } finally {
      wait(false);
    }
  }
  async function restore(file) {
    if (!file) return;
    wait(true);
    fail("");
    info("");
    let saved = 0;
    try {
      if (file.size > 20000000)
        throw Error("Choose a backup smaller than 20 MB.");
      const backup = JSON.parse(await file.text());
      const current = await allItems();
      setRows(current);
      compareWith(current);
      const pending = missingItems(backup, current, states);
      if (!pending.length) {
        info("No new records to restore.");
        return;
      }
      if (
        !confirm(
          "Add " +
            pending.length +
            " records and skip " +
            (backup.records.length - pending.length) +
            " exact matches? Existing records stay unchanged.",
        )
      )
        return;
      let displayed = current;
      for (let i = 0; i < pending.length; i += 25) {
        const records = pending.slice(i, i + 25);
        try {
          const { items } = await request({ action: "restore", records });
          displayed = [...items, ...displayed];
        } catch (e) {
          if (e.status && e.status < 500) throw e;
          // An interrupted response can hide a successful insert. Reconcile
          // against the saved data before suggesting any further action.
          const fresh = await allItems();
          setRows(fresh);
          const expected = {
            app: id,
            version: 1,
            records: [...displayed, ...records],
          };
          if (missingItems(expected, fresh, states).length) throw e;
          displayed = fresh;
        }
        saved += records.length;
        setRows(displayed);
        info("Restored " + saved + " of " + pending.length);
      }
      change("");
      setStage("");
      setRank("");
      setDays("");
    } catch (e) {
      if (e.status === 428) setReady(false);
      fail(
        e instanceof SyntaxError
          ? "Choose a valid JSON backup."
          : e.message + (saved ? " Reload before retrying." : ""),
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run("list");
  }, []);
  useEffect(() => {
    if (job) {
      setJob(null);
      if (!discardOK()) return;
      selectRecord({ ...initial, ...job });
      document.getElementById("queue").scrollIntoView({ behavior: "smooth" });
    }
  }, [job]);
  function bind(k) {
    return {
      value: selected[k],
      onChange: (e) => choose({ ...selected, [k]: e.target.value }),
    };
  }
  return (
    <div id="queue">
      <div className="flex queue-head">
        <h2>{isJob ? "Application tracker" : "Ticket queue"}</h2>
        <small>
          {rows.filter((t) => !["Resolved", "Closed"].includes(t.state)).length}{" "}
          active · {rows.length} total
        </small>
      </div>
      {ready && (
        <nav
          className="stage-counters"
          aria-label={isJob ? "Application stages" : "Ticket overview"}
        >
          {[
            ...states.map((name) => ({ label: name, stage: name, days: "" })),
            {
              label: isJob ? "Idle 7+ days" : "Past target",
              stage: "",
              days: isJob ? "7" : "overdue",
            },
          ].map((f) => {
            const count = queueView(rows, {
              stage: f.stage,
              days: f.days,
              now,
            }).length;
            const active =
              stage === f.stage && days === f.days && !filter && !rank;
            return (
              <button
                type="button"
                key={f.label}
                aria-pressed={active}
                onClick={() => {
                  change("");
                  setRank("");
                  setStage(active ? "" : f.stage);
                  setDays(active ? "" : f.days);
                  setSort(!active && f.days ? "oldest" : "");
                }}
              >
                <span>{f.label}</span>
                <b>{count}</b>
                <i
                  style={{ width: (100 * count) / (rows.length || 1) + "%" }}
                />
              </button>
            );
          })}
        </nav>
      )}
      <div className="grid queue">
        <Card>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!ready || busy || conflict) return;
              run(edit ? "update" : "create");
            }}
          >
            <fieldset disabled={busy}>
              <h3>
                {edit ? "Edit" : "New"} {type}
              </h3>
              <Input
                label={isJob ? "Job title and company" : "Subject"}
                {...bind("title")}
                required
                maxLength={140}
              />
              <div className="pair">
                <Combo label="Status" choices={states} {...bind("state")} />
                <Combo
                  label="Priority"
                  choices={["Low", "Medium", "High", "Urgent"]}
                  {...bind("priority")}
                />
              </div>
              <label>
                Notes
                <textarea {...bind("notes")} rows={4} maxLength={2500} />
              </label>
              <div className="actions">
                <Button disabled={busy || !ready || !!conflict}>
                  {edit ? <Check /> : <Plus />}
                  {edit ? "Save changes" : "Create " + type}
                </Button>
                {edit && (
                  <>
                    <Button
                      type="button"
                      disabled={busy}
                      variant="outline"
                      onClick={() => discardOK() && selectRecord(initial)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy || !ready || !!conflict}
                      onClick={() => run("delete")}
                    >
                      <Trash2 />
                      Delete
                    </Button>
                  </>
                )}
              </div>
            </fieldset>
            {conflict && (
              <div className="conflict" role="alert">
                <strong>
                  {conflict.latest
                    ? "A newer version was saved."
                    : "The saved record was deleted."}{" "}
                  Your draft is still above.
                </strong>
                {conflict.latest && (
                  <>
                    <b>{conflict.latest.title}</b>
                    <small>
                      {conflict.latest.state} · {conflict.latest.priority} ·
                      revision {conflict.latest.revision}
                    </small>
                    <p>{conflict.latest.notes || "No saved notes"}</p>
                  </>
                )}
                <div className="actions">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      discardOK() && selectRecord(conflict.latest || initial)
                    }
                  >
                    {conflict.latest ? "Use saved version" : "Discard draft"}
                  </Button>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => selectRecord(portable(selected))}
                  >
                    Keep draft as new
                  </Button>
                </div>
              </div>
            )}
            <ErrorLine message={error} />
            <span role="status">{status}</span>
            <small>
              Private to this browser for 90 days after last use. Clearing
              cookies loses access. Back up before switching devices. Avoid
              confidential details.
            </small>
          </form>
        </Card>
        <Card>
          <div className="actions">
            <input
              aria-label="Search queue"
              placeholder="Find a title, note or status"
              value={filter}
              onChange={(e) => change(e.target.value)}
            />
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run("list")}
              aria-label="Refresh"
            >
              <RefreshCcw />
            </Button>
          </div>
          <div className="pair">
            <label>
              Last update
              <select value={days} onChange={(e) => setDays(e.target.value)}>
                <option value="">Any time</option>
                {!isJob && (
                  <option value="overdue">Past priority target</option>
                )}
                {[1, 3, 7, 14, 30].map((n) => (
                  <option key={n} value={n}>
                    Active · {n}+ {n === 1 ? "day" : "days"} ago
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sort queue
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="">Newest update</option>
                <option value="oldest">Oldest update</option>
                <option value="priority">Urgent first</option>
              </select>
            </label>
          </div>
          <div className="pair">
            <label>
              Filter by stage
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">All stages</option>
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Filter by priority
              <select value={rank} onChange={(e) => setRank(e.target.value)}>
                <option value="">All priorities</option>
                {["Low", "Medium", "High", "Urgent"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          {!isJob && (
            <small>
              Review targets since the last update · Urgent 4h, High 24h, Medium
              72h, Low 7 days. Includes weekends.
            </small>
          )}
          <div className="rows">
            {(days || rank || stage || filter) && (
              <Button
                variant="outline"
                onClick={() => {
                  change("");
                  setRank("");
                  setStage("");
                  setDays("");
                }}
              >
                Clear filters ({filtered.length} of {rows.length} shown)
              </Button>
            )}
            {filtered.map((t) => (
              <button
                key={t.id}
                disabled={busy}
                className="record"
                aria-pressed={edit === t.id}
                onClick={() => {
                  if (discardOK()) selectRecord(t);
                }}
              >
                <b>{t.title}</b>
                <span className="tag">{t.state}</span>
                <small>
                  {!isJob && overdue(t, now) && <b>Review overdue · </b>}
                  {t.priority} · revision {t.revision}
                  {age(t, now) !== null && (
                    <span title={new Date(t.updated_at).toLocaleString()}>
                      {" "}
                      ·{" "}
                      {age(t, now) === 0
                        ? "Updated within 24h"
                        : "Updated " + age(t, now) + "d ago"}
                    </span>
                  )}
                </small>
              </button>
            ))}
          </div>
          {!filtered.length && (
            <Empty>
              {busy
                ? "Loading your queue…"
                : !ready
                  ? "Queue unavailable. Check the message and refresh."
                  : filter || stage || rank || days
                    ? "No matches."
                    : "Your queue is empty. Create a " +
                      type +
                      " to get started."}
            </Empty>
          )}
          <div className="flex">
            <small>
              {filtered.length} of {rows.length} shown
            </small>
            <DownloadButton rows={filtered} name={id} title="Export CSV" />
          </div>
          <details className="backup">
            <summary>Back up or restore this queue</summary>
            <p>
              Keep this plain-text file private. It contains all saved titles,
              notes, priorities and stages. Restore adds missing records with
              new IDs. Edits can appear as separate records.
            </p>
            <Button
              variant="outline"
              disabled={busy || !rows.length}
              onClick={() => saveBackup(rows)}
            >
              <Download />
              Back up all
            </Button>
            <label>
              Restore from JSON
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy || !ready || !!conflict}
                onChange={(e) => {
                  const f = e.target.files[0];
                  e.target.value = "";
                  restore(f);
                }}
              />
            </label>
          </details>
        </Card>
      </div>
    </div>
  );
}
function JobTool() {
  const [job, setJob] = useState(null);
  return (
    <>
      <Analysis onSave={setJob} />
      <Queue job={job} setJob={setJob} />
    </>
  );
}
const actions = {
  csv: "Review columns",
  ipl: "Project score",
  jobs: "Check skill match",
};
const metrics = {
  ipl: "On 31 held-out matches in May 2026, average score error was 14.9 runs across both innings. The batting side winner prediction was correct for 71.7% of match states. Manual scores only. No rain adjustments, team or venue effects.",
  jobs: "Matches skill phrases and selected aliases. Coverage counts each skill once. It does not estimate your chances of being hired.",
  csv: "Column suggestions use heading aliases and sample values. Review them before exporting. Up to 2,000 rows. Files are processed in memory.",
};
const examples = {
  csv: {
    csv: "Full name,Email,Company,City\nMira Sen,mira@example.com,Atlas,Jaipur\nAlex Rao,alex@example.com,Field,Delhi\nMira Sen,mira@example.com,Atlas,Jaipur\nSam Roy,sam.example.com,Studio,Pune",
  },
  jobs: {
    skills: "Python, SQL, FastAPI, Docker, Tableau",
    description:
      "Build Python APIs using FastAPI and write SQL queries for customer reporting. Experience with Docker is a plus. Work with the analytics team to monitor data quality.",
  },
  ipl: {
    innings: "2",
    over: "15",
    ball: "2",
    runs: "130",
    wickets: "4",
    first_innings_total: "178",
  },
};
function ForecastComparison({ current, values, pinned, pin }) {
  const line = (v) =>
    v.runs +
    "/" +
    v.wickets +
    " after " +
    v.over +
    "." +
    v.ball +
    " overs" +
    (v.innings === "2"
      ? " · target " + (+v.first_innings_total + 1)
      : " · batting first");
  const delta = pinned
    ? (current.win_probability - pinned.result.win_probability) * 100
    : 0;
  const comparable =
    pinned &&
    pinned.values.innings === values.innings &&
    (values.innings === "1" ||
      +values.first_innings_total === +pinned.values.first_innings_total);
  return (
    <section className="compare">
      {pinned && (
        <>
          <h3>Compare forecasts</h3>
          <Stat
            label={"Pinned · " + line(pinned.values)}
            value={(pinned.result.win_probability * 100).toFixed(1) + "% win"}
          />
          <Stat
            label={"Current · " + line(values)}
            value={(current.win_probability * 100).toFixed(1) + "% win"}
          />
          {comparable ? (
            <Stat
              label="Change in win chance"
              value={(delta > 0 ? "+" : "") + delta.toFixed(1) + " pp"}
            />
          ) : (
            <small>Use the same innings and target to compare changes.</small>
          )}
          {comparable && values.innings === "1" && (
            <Stat
              label="Projected total"
              value={pinned.result.projected + " → " + current.projected}
            />
          )}
        </>
      )}
      <div className="actions">
        <Button
          variant="outline"
          onClick={() => pin({ values, result: current })}
        >
          {pinned ? "Replace pinned" : "Pin forecast"}
        </Button>
        {pinned && (
          <Button variant="outline" onClick={() => pin(null)}>
            Unpin
          </Button>
        )}
      </div>
      <small>
        {pinned
          ? "Change the score and project again to compare."
          : "Pin a forecast to compare it with another score."}
      </small>
    </section>
  );
}
function ResultTable({ rows, heading }) {
  const [filter, search] = useState(""),
    [page, go] = useState(0);
  const shown = rows.filter((r) =>
    Object.values(r)
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  const index = Math.min(page, Math.max(0, Math.ceil(shown.length / 10) - 1));
  const first = index * 10;
  if (!rows.length) return null;
  return (
    <section className="table-review">
      <div className="flex">
        <h3>{heading}</h3>
        <small>
          {shown.length ? first + 1 : 0}–{Math.min(first + 10, shown.length)} of{" "}
          {shown.length}
        </small>
      </div>
      {rows.length > 5 && (
        <input
          type="search"
          aria-label={"Search " + heading}
          placeholder={"Search " + heading.toLowerCase()}
          value={filter}
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
      )}
      {shown.length ? (
        <div className="scroller" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {Object.keys(rows[0]).map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.slice(first, first + 10).map((row, i) => (
                <tr key={i}>
                  {Object.values(row).map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No matching rows.</p>
      )}
      <div className="actions">
        {shown.length > 10 && (
          <>
            <Button
              variant="outline"
              disabled={!index}
              onClick={() => go(index - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={first + 10 >= shown.length}
              onClick={() => go(index + 1)}
            >
              Next
            </Button>
          </>
        )}
        {filter.trim() && shown.length > 0 && (
          <DownloadButton
            rows={shown}
            name={heading + "-filtered"}
            title="Export matches"
          />
        )}
      </div>
    </section>
  );
}
function Analysis({ onSave }) {
  const [pinned, pin] = useState(null);
  const [values, update] = useState(
      id === "ipl" ? { innings: "1", ball: "0" } : {},
    ),
    [res, show] = useState(null),
    [busy, wait] = useState(false),
    [err, fail] = useState(""),
    [map, setMap] = useState({});
  function set(k, v) {
    update({ ...values, [k]: v });
    show(null);
    fail("");
    setMap({});
  }
  function bind(k) {
    return {
      value: values[k] ?? "",
      onChange: (e) => set(k, e.target.value),
      required: true,
    };
  }
  async function submit(e, mapping) {
    e?.preventDefault();
    const data = { ...values };
    if (id === "ipl") for (const k in data) data[k] = Number(data[k]);
    if (mapping) data.mapping = mapping;
    wait(true);
    fail("");
    try {
      const result = await request(data);
      show(result);
      if (id === "csv") setMap(result.mapping);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className={"grid " + id}>
        <Card>
          <form onSubmit={(e) => submit(e)}>
            <div className="actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={(e) => {
                  if (
                    Object.entries(values).some(
                      ([k, v]) => !["innings", "ball"].includes(k) && v,
                    ) &&
                    !confirm("Replace these inputs with an example?")
                  )
                    return;
                  e.currentTarget.form.reset();
                  update(examples[id]);
                  show(null);
                  setMap({});
                  fail("");
                }}
              >
                Load example
              </Button>
            </div>
            <fieldset disabled={busy}>
              {id === "csv" && (
                <>
                  <label className="file">
                    Open a UTF-8 CSV
                    <input
                      type="file"
                      accept=".csv,.tsv,text/csv"
                      onChange={async (e) => {
                        const f = e.target.files[0];
                        if (f) {
                          if (f.size > 350000) {
                            set("csv", "");
                            fail("Choose a file under 350 KB.");
                            return;
                          }
                          set("csv", await f.text());
                        }
                      }}
                    />
                  </label>
                  <label>
                    Or paste rows with a header
                    <textarea
                      className="mono"
                      rows={9}
                      maxLength={350000}
                      placeholder="Full name,Email,Company"
                      {...bind("csv")}
                    />
                  </label>
                </>
              )}
              {id === "ipl" && (
                <>
                  <label>
                    Batting side
                    <select {...bind("innings")}>
                      <option value="1">Batting first</option>
                      <option value="2">Chasing</option>
                    </select>
                  </label>
                  {values.innings === "2" && (
                    <Input
                      label="First innings total"
                      type="number"
                      min={0}
                      max={500}
                      {...bind("first_innings_total")}
                    />
                  )}
                  {[
                    ["over", "Completed overs", 0, 19],
                    ["ball", "Legal balls this over", 0, 5],
                    ["runs", "Runs", 0, 500],
                    ["wickets", "Wickets lost", 0, 9],
                  ].map(([k, label, min, max]) => (
                    <Input
                      key={k}
                      type="number"
                      min={min}
                      max={max}
                      label={label + " (" + min + "–" + max + ")"}
                      {...bind(k)}
                    />
                  ))}
                </>
              )}
              {id === "jobs" && (
                <>
                  <Input
                    label="Your skills, comma separated"
                    placeholder="Python, SQL, FastAPI"
                    maxLength={1000}
                    {...bind("skills")}
                  />
                  <label>
                    Job description
                    <textarea
                      rows={6}
                      maxLength={15000}
                      placeholder="Paste the requirements here…"
                      {...bind("description")}
                    />
                  </label>
                </>
              )}
              <Button disabled={busy}>
                {busy ? "Working…" : actions[id]}
                <ArrowRight />
              </Button>
            </fieldset>
          </form>
          <ErrorLine message={err} />
        </Card>
        <Card extra="output">
          <div aria-live="polite">
            {!res ? (
              <Empty>
                {busy
                  ? "Processing…"
                  : {
                      csv: "Column matches and exceptions will appear here.",
                      ipl: "Enter the current score in a standard 20-over game.",
                      jobs: "Compare your skills with the requirements.",
                    }[id]}
              </Empty>
            ) : (
              <>
                <Result
                  r={res}
                  map={map}
                  setMap={setMap}
                  apply={() => submit(null, map)}
                  busy={busy}
                  save={onSave}
                />
                {id === "ipl" && (
                  <ForecastComparison
                    current={res}
                    values={values}
                    pinned={pinned}
                    pin={pin}
                  />
                )}
              </>
            )}
          </div>
          <p className="note">{metrics[id]}</p>
        </Card>
      </div>
    </>
  );
}
function Stat({ label, value }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function Result({ r, map, setMap, apply, busy, save }) {
  if (id === "ipl")
    return (
      <>
        <small>
          {r.needed === null ? "Projected total" : "Batting side win chance"}
        </small>
        <div className="number">
          {r.needed === null
            ? r.projected
            : (100 * r.win_probability).toFixed(1) + "%"}
          {r.needed === null && <em> runs</em>}
        </div>
        <div className="track">
          <div style={{ width: (100 * (120 - r.balls_left)) / 120 + "%" }} />
        </div>
        {r.needed === null ? (
          <>
            <Stat
              label="Batting side win chance"
              value={(100 * r.win_probability).toFixed(1) + "%"}
            />
            <Stat label="Estimated additional runs" value={r.remaining} />
            {r.run_rate !== null && (
              <Stat label="At this pace" value={r.run_rate} />
            )}
          </>
        ) : (
          <>
            <Stat label="Runs needed" value={r.needed} />
            <Stat
              label="Required run rate"
              value={((r.needed * 6) / r.balls_left).toFixed(2)}
            />
          </>
        )}
        <Stat label="Balls left" value={r.balls_left} />
        {!!r.scenarios?.length && (
          <details>
            <summary>Compare the next six legal balls</summary>
            <p>
              Hypothetical outcomes for the batting side. Completed innings are
              excluded.
            </p>
            {r.scenarios.map((s) => (
              <Stat
                key={s.runs + "-" + s.wickets}
                label={"+" + s.runs + " runs · " + s.wickets + " lost"}
                value={
                  (100 * s.win_probability).toFixed(1) +
                  "% win" +
                  (s.projected === null ? "" : " · " + s.projected + " total")
                }
              />
            ))}
          </details>
        )}
        {r.pace !== null && <Stat label="Current run rate" value={r.pace} />}
      </>
    );
  if (id === "jobs")
    return (
      <>
        <div className="number">{r.coverage}%</div>
        <h3>Skill coverage</h3>
        <Stat label="Found" value={r.matched.join(", ") || "None"} />
        <Stat label="Not mentioned" value={r.missing.join(", ") || "None"} />
        {!!r.matched.length && (
          <details>
            <summary>Review matches in context</summary>
            <p>Check whether each mention is required, optional or excluded.</p>
            {Object.entries(r.excerpts).map(([skill, excerpt]) => (
              <p key={skill}>
                <b>{skill}</b> · {excerpt}
              </p>
            ))}
          </details>
        )}
        {Object.entries(r.evidence)
          .filter(([k, v]) => k !== v)
          .map(([k, v]) => (
            <Stat key={k} label={k} value={"Matched “" + v + "”"} />
          ))}
        <p>{r.signals.concat(r.experience).join(" · ")}</p>
        {!!r.matched.length && (
          <details>
            <summary>Interview preparation</summary>
            <p>
              Choose one real example for each skill. Describe the constraint,
              your decision and a measurable outcome.
            </p>
            {r.matched.map((skill) => (
              <p key={skill}>
                <b>{skill}</b> · {r.excerpts[skill]}
                <br />
                How did you use {skill} to solve a similar problem?
              </p>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                download(
                  r.matched
                    .map(
                      (k) =>
                        k +
                        " — " +
                        (r.excerpts[k] || "") +
                        "\nProblem:\nDecision:\nResult:\n",
                    )
                    .join("\n"),
                  "interview-prep.txt",
                  "text/plain",
                )
              }
            >
              Download prep sheet
            </Button>
          </details>
        )}
        <Button
          onClick={() =>
            save({
              notes:
                "Skill coverage " +
                r.coverage +
                "%. Found: " +
                r.matched.join(", ") +
                ". Not mentioned: " +
                r.missing.join(", "),
            })
          }
        >
          Prepare application <ArrowRight />
        </Button>
      </>
    );
  const dirty = JSON.stringify(map) !== JSON.stringify(r.mapping);
  return (
    <>
      <div className="flex">
        <h3>
          {r.records.length} ready · {r.rejected.length} skipped
        </h3>
        <Button variant="outline" disabled={busy || !dirty} onClick={apply}>
          Apply mapping
        </Button>
      </div>
      <div className="fields">
        {["name", "first", "last", "email", "phone", "company", "city"].map(
          (k) => (
            <Combo
              key={k}
              label={k}
              choices={["", ...r.headers]}
              value={map[k] || ""}
              onChange={(e) => setMap({ ...map, [k]: e.target.value })}
            />
          ),
        )}
      </div>
      {dirty ? (
        <p>Apply your mapping to refresh these results.</p>
      ) : (
        <>
          <ResultTable rows={r.records} heading="Contacts" />
          <ResultTable rows={r.rejected} heading="Skipped records" />
          {!!r.issues.length && (
            <details>
              <summary>{r.issues.length} contact checks</summary>
              <ResultTable rows={r.issues} heading="Checks" />
              <DownloadButton
                rows={r.issues}
                name="contact-checks"
                title="Download all checks"
              />
            </details>
          )}
          <div className="actions">
            <DownloadButton
              rows={r.records}
              name="contacts"
              title="Contacts CSV"
            />
            <DownloadButton
              rows={r.rejected}
              name="skipped"
              title="Skipped rows"
            />
          </div>
        </>
      )}
    </>
  );
}
function App() {
  return (
    <main>
      <Banner />
      {id === "csv" && <SearchFiles exportRows={exportRows} />}
      {!id ? (
        <Menu />
      ) : id === "jobs" ? (
        <JobTool />
      ) : id === "deskly" ? (
        <Queue />
      ) : (
        <Analysis />
      )}
      <footer>
        <a href="https://github.com/soulrahulrk/rahul-live-tools">
          Source and evaluation <ArrowUpRight size={15} />
        </a>
        <a href="/">All tools</a>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
