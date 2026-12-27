const day = 86400000;
const priority = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
export function overdue(row, now) {
  const hours = { Urgent: 4, High: 24, Medium: 72, Low: 168 };
  return (
    !["Resolved", "Closed"].includes(row.state) &&
    now - Date.parse(row.updated_at) >= hours[row.priority] * 3600000
  );
}
export function age(row, now) {
  const stamp = Date.parse(row.updated_at);
  return Number.isFinite(stamp)
    ? Math.max(0, Math.floor((now - stamp) / day))
    : null;
}
export function queueView(
  rows,
  {
    filter = "",
    stage = "",
    rank = "",
    days = "",
    sort = "",
    now = Date.now(),
  } = {},
) {
  const words = filter.toLowerCase().trim().split(/\s+/);
  const result = rows.filter((t) => {
    if ((stage && t.state !== stage) || (rank && t.priority !== rank))
      return false;
    if (
      days === "overdue"
        ? !overdue(t, now)
        : days &&
          (["Resolved", "Closed"].includes(t.state) ||
            (age(t, now) ?? -1) < Number(days))
    )
      return false;
    const text = [t.title, t.notes, t.state, t.priority]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const stamp = (t) => Date.parse(t.updated_at);
  if (sort === "priority")
    result.sort(
      (a, b) =>
        priority[a.priority] - priority[b.priority] || stamp(a) - stamp(b),
    );
  if (sort === "oldest") result.sort((a, b) => stamp(a) - stamp(b));
  return result;
}
