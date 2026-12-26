import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  Inbox,
  BriefcaseBusiness,
  Files,
  ChartNoAxesCombined,
  MessagesSquare,
  CalendarDays,
  Download,
  Plus,
  Check,
  Trash2,
  RefreshCcw,
  ChevronLeft,
} from "lucide-react";
import { Button } from "./button";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";

const catalog = {
  deskly: [
    Inbox,
    "Deskly",
    "Resolve support tickets",
    "Keep track of requests, priorities and next steps.",
  ],
  csv: [
    Files,
    "Lead mapper",
    "Clean a contact list",
    "Match columns, review skipped rows and download a CRM-ready CSV.",
  ],
  ipl: [
    ChartNoAxesCombined,
    "Innings",
    "Project an IPL total",
    "Estimate a first-innings score from the last completed over.",
  ],
  jobs: [
    BriefcaseBusiness,
    "Jobfind",
    "Review a job posting",
    "Check skill coverage and track an application through to an offer.",
  ],
  sms: [
    MessagesSquare,
    "Signal check",
    "Check a text for spam",
    "Find the words that influence a spam classification.",
  ],
  demand: [
    CalendarDays,
    "Day ahead",
    "Plan tomorrow’s demand",
    "Compare a learned forecast with yesterday and the same day last week.",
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
  if (!res.ok) throw Error(result.error || "Request failed");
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
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name + ".csv";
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
            <small>0{i + 1} / 06</small>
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
            : "Six tools for operations, data cleanup and forecasting."}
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
function Queue({ job, setJob }) {
  const [rows, setRows] = useState([]),
    [selected, choose] = useState(initial),
    [filter, change] = useState(""),
    [busy, wait] = useState(true),
    [error, fail] = useState(""),
    [status, info] = useState("");
  const isJob = id === "jobs",
    type = isJob ? "application" : "ticket";
  const states = isJob
    ? ["Saved", "Applied", "Interview", "Offer", "Closed"]
    : ["Open", "In progress", "Waiting", "Resolved", "Closed"];
  const edit = selected.id;
  const filtered = rows.filter((t) =>
    [t.title, t.state, t.notes, t.priority]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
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
      const { items } = await request(
        action === "list" ? { action } : { ...selected, action },
      );
      if (action === "list") setRows(items);
      else {
        const rest = rows.filter((r) => r.id !== selected.id);
        setRows(action === "delete" ? rest : [items[0], ...rest]);
        change("");
        choose(initial);
        info(action === "delete" ? "Deleted" : "Saved to your queue");
      }
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run("list");
  }, []);
  useEffect(() => {
    if (job) {
      choose({ ...initial, ...job });
      setJob(null);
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
      <div className="grid queue">
        <Card>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(edit ? "update" : "create");
            }}
          >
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
              <Button disabled={busy}>
                {edit ? <Check /> : <Plus />}
                {edit ? "Save changes" : "Create " + type}
              </Button>
              {edit && (
                <>
                  <Button
                    type="button"
                    disabled={busy}
                    variant="outline"
                    onClick={() => choose(initial)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => run("delete")}
                  >
                    <Trash2 />
                    Delete
                  </Button>
                </>
              )}
            </div>
            <ErrorLine message={error} />
            <span role="status">{status}</span>
            <small>
              Private to this browser for 90 days after last use. Clearing
              cookies loses access. Export before switching devices. Avoid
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
              onClick={() => {
                choose(initial);
                run("list");
              }}
              aria-label="Refresh"
            >
              <RefreshCcw />
            </Button>
          </div>
          <div className="rows">
            {filtered.map((t) => (
              <button
                key={t.id}
                className="record"
                aria-pressed={edit === t.id}
                onClick={() => {
                  choose(t);
                  info("");
                  fail("");
                }}
              >
                <b>{t.title}</b>
                <span className="tag">{t.state}</span>
                <small>
                  {t.priority} · revision {t.revision}
                </small>
              </button>
            ))}
          </div>
          {!filtered.length && (
            <Empty>
              {busy
                ? "Loading your queue…"
                : filter
                  ? "No matches."
                  : "Your queue is empty. Create a " +
                    type +
                    " to get started."}
            </Empty>
          )}
          <div className="flex">
            <small>Latest 250 records</small>
            <DownloadButton rows={filtered} name={id} title="Export CSV" />
          </div>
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
  demand: "Forecast tomorrow",
  sms: "Check message",
};
const metrics = {
  ipl: "Evaluated on 142 IPL matches from 2025–26. Mean absolute error was 14.8 runs, compared with 19.2 for run rate. No live feed, venue or player adjustments.",
  sms: "On 1,032 held-out historical messages, 6 legitimate messages were flagged and 7 spam messages were missed. New scams and other languages may be missed. Never rely on a low score to trust a sender.",
  demand:
    "The model learned from Washington, DC bike rentals in 2011–12. Use your backtest to check fit. Holidays, stockouts and weather changes can affect demand.",
  jobs: "Looks for literal phrases in the posting. Coverage reflects how many of your terms appear. It does not estimate your chances of being hired.",
  csv: "Column suggestions use heading aliases and sample values. Review them before exporting. Up to 2,000 rows. Files are processed in memory.",
};
function Analysis({ onSave }) {
  const [values, update] = useState({}),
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
                  <h3>First innings</h3>
                  {[
                    ["over", "Completed overs", 5, 19],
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
              {id === "sms" && (
                <>
                  <label>
                    Message
                    <textarea
                      rows={7}
                      maxLength={3000}
                      placeholder="Paste a text after removing personal details…"
                      {...bind("message")}
                    />
                  </label>
                  <small>
                    Remove verification codes, names and account numbers. The
                    server processes the message without saving it.
                  </small>
                </>
              )}
              {id === "demand" && (
                <>
                  <label>
                    Daily counts
                    <textarea
                      className="mono"
                      rows={5}
                      placeholder="One count per day, oldest first"
                      {...bind("counts")}
                    />
                  </label>
                  <small>
                    Enter at least 14 consecutive days separated by commas or
                    spaces. Include zeros. Enter 28 days to compare methods
                    automatically.
                  </small>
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
                      ipl: "Enter the score at the end of an over.",
                      sms: "Your score and the words behind it will appear here.",
                      demand:
                        "Your next-day forecast and backtest will appear here.",
                      jobs: "Compare your skills with the requirements.",
                    }[id]}
              </Empty>
            ) : (
              <Result
                r={res}
                map={map}
                setMap={setMap}
                apply={() => submit(null, map)}
                busy={busy}
                save={onSave}
              />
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
        <small>Projected total</small>
        <div className="number">
          {r.projected}
          <em> runs</em>
        </div>
        <div className="track">
          <div style={{ width: 5 * (20 - r.overs_left) + "%" }} />
        </div>
        <Stat label="Runs still to come" value={r.remaining} />
        <Stat label="Overs left" value={r.overs_left} />
        <Stat label="Current run rate" value={r.pace} />
        <Stat label="At this pace" value={r.run_rate} />
      </>
    );
  if (id === "jobs")
    return (
      <>
        <div className="number">{r.coverage}%</div>
        <h3>Skill coverage</h3>
        <Stat label="Found" value={r.matched.join(", ") || "None"} />
        <Stat label="Not mentioned" value={r.missing.join(", ") || "None"} />
        <p>{r.signals.concat(r.experience).join(" · ")}</p>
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
  if (id === "demand")
    return (
      <>
        <small>Tomorrow · {r.method}</small>
        <div className="number">
          {r.forecast}
          <em> units</em>
        </div>
        <div className="bars" title="Recent counts">
          {r.recent.map((n, i) => (
            <div
              key={i}
              title={String(n)}
              style={{ height: (100 * n) / Math.max(...r.recent, 1) + "%" }}
            />
          ))}
        </div>
        <small>Estimate / average error over {r.backtest_days} days</small>
        {Object.entries(r.estimates).map(([k, v]) => (
          <Stat
            key={k}
            label={
              {
                model: "Learned model",
                weekly: "Same weekday",
                yesterday: "Yesterday",
              }[k]
            }
            value={v + " / " + (r.mae[k] ?? "—")}
          />
        ))}
      </>
    );
  if (id === "sms")
    return (
      <>
        <small>Spam score</small>
        <div className="number">
          {r.score == null ? "—" : (100 * r.score).toFixed(1) + "%"}
        </div>
        <h3>{r.label}</h3>
        <p>
          {r.coverage}% of distinct terms recognized. Positive weights raise the
          score.
        </p>
        <div className="actions">
          {r.signals.map((s) => (
            <span key={s.term} className="tag">
              {s.term} {s.weight > 0 ? "+" : ""}
              {s.weight}
            </span>
          ))}
        </div>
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
          {!!r.records.length && (
            <div className="scroller">
              <table>
                <thead>
                  <tr>
                    {Object.keys(r.records[0]).map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.records.slice(0, 8).map((row, i) => (
                    <tr key={i}>
                      {Object.values(row).map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {r.rejected.slice(0, 4).map((t) => (
            <small key={t.row}>
              Record {t.row} · {t.reason}
            </small>
          ))}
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
