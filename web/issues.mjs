// Use the browser's anonymous GitHub quota. No personal access token is required.
export function parseUrl(value) {
  const parts =
    /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100})\/issues\/([1-9]\d{0,9})\/?(?:[?#].*)?$/i.exec(
      value.trim(),
    );
  if (!parts || [".", ".."].includes(parts[1].split("/")[1]))
    throw Error("Paste the full URL of a public GitHub issue.");
  return { repo: parts[1], number: Number(parts[2]) };
}

async function github(path) {
  let response;
  try {
    response = await fetch("https://api.github.com/" + path, {
      credentials: "omit",
      signal: AbortSignal.timeout(18000),
    });
  } catch {
    throw Error("GitHub did not respond. Retry or import a JSON export.");
  }
  if (response.status === 403 || response.status === 429)
    throw Error(
      "GitHub limited this search. Wait a few minutes or use a JSON export.",
    );
  if (response.status === 404)
    throw Error(
      "Issue not found. Check the link and confirm the repository is public.",
    );
  if (!response.ok)
    throw Error(
      "GitHub rejected the request. Try another issue or import JSON.",
    );
  return response.json();
}

export function compact(row) {
  if (!row || typeof row !== "object" || typeof row.title !== "string")
    throw Error("Every issue needs a title, number and creation date.");
  const { number, title, state, created_at, body } = row;
  return {
    number,
    title: title.slice(0, 260),
    created_at,
    state,
    body: typeof body === "string" ? body.slice(0, 1300) : "",
    ...(row.pull_request ? { pull_request: true } : {}),
  };
}

export async function fromGitHub(value, progress) {
  const { repo, number } = parseUrl(value);
  const raw = await github("repos/" + repo + "/issues/" + number);
  if (raw.pull_request)
    throw Error("Choose an issue. Pull requests are excluded.");
  const issue = compact(raw);
  const stop = new Set(
    "and after before bug can could does for from github have how into issue its not problems that the this when where which will with would using version vscode new cannot windows should some all while".split(
      " ",
    ),
  );
  const tokens = [
    ...new Set(issue.title.toLowerCase().match(/[\p{L}\p{N}]{3,40}/gu) || []),
  ].filter((t) => !stop.has(t) && !/^\d+$/.test(t));
  if (!tokens.length)
    throw Error(
      "This title has no searchable keywords. Import a JSON backlog to compare the description.",
    );
  progress("Searching earlier reports in " + repo + "…");
  const seen = new Map();
  const words = tokens.slice(0, 5);
  const cutoff = issue.created_at;
  const broad = words.map((w) => '"' + w + '"').join(" OR ");
  const pair = words
    .slice(0, 2)
    .map(
      (w) =>
        '"' +
        (w.length >= 4 && !w.endsWith("ss") ? w.replace(/s$/, "") : w) +
        '"',
    )
    .join(" ");
  const searches = [
    ["title", broad],
    ["title,body", broad],
  ];
  if (words.length > 1) searches.unshift(["title", pair]);
  let partial = false;
  for (const [scope, terms] of searches) {
    const q =
      "repo:" +
      repo +
      " is:issue created:<" +
      cutoff +
      " in:" +
      scope +
      " " +
      terms;
    let found;
    try {
      found = await github(
        "search/issues?" + new URLSearchParams({ q, per_page: 50 }),
      );
    } catch (e) {
      if (!seen.size) throw e;
      partial = true;
      break;
    }
    partial ||= !!found.incomplete_results;
    for (const item of found.items) {
      if (
        item.repository_url?.toLowerCase() !==
          "https://api.github.com/repos/" + repo.toLowerCase() ||
        item.pull_request ||
        item.number === issue.number ||
        item.created_at >= cutoff
      )
        continue;
      seen.set(item.number, compact(item));
    }
  }
  return { repo, issue, candidates: [...seen.values()], partial, words };
}

export async function run(input) {
  const { repo, issue, candidates } = input;
  if (!Array.isArray(candidates) || candidates.length > 500)
    throw Error(
      "Provide a candidates array containing up to 500 earlier issues.",
    );
  if (!candidates.length)
    throw Error(
      "No earlier reports found in this search. Try another issue or supply more candidates in JSON.",
    );
  const body = JSON.stringify({
    app: "radar",
    repo,
    issue: compact(issue),
    candidates: candidates.map(compact),
  });
  if (new Blob([body]).size > 500000)
    throw Error(
      "The prepared issues exceed 500 KB. Reduce the number or length of reports.",
    );
  const response = await fetch("/api/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    credentials: "omit",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("The ranking service is unavailable. Please retry.");
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return { ...result, issue, partial: input.partial, words: input.words };
}
