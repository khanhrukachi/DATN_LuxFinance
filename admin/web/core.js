export const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function dateOf(value) {
  if (value?.toDate) return value.toDate();
  if (
    value &&
    typeof value === "object" &&
    ("seconds" in value || "_seconds" in value)
  )
    return new Date(Number(value.seconds ?? value._seconds) * 1000);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return new Date(value + "T00:00:00");
  return value == null ? new Date(NaN) : new Date(value);
}
export function localDay(value) {
  const d = dateOf(value);
  return isNaN(d)
    ? ""
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const number = (value) =>
  Number.isFinite(Number(value)) ? Number(value) : 0;
export const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
export function resolveOwners(transactions, indexDocs) {
  const owners = new Map();
  const conflicts = new Set();
  for (const row of indexDocs)
    for (const value of Object.values(row))
      if (Array.isArray(value))
        for (const id of value)
          if (typeof id === "string") {
            if (owners.has(id) && owners.get(id) !== row.id) conflicts.add(id);
            else owners.set(id, row.id);
          }
  return transactions.map((t) => {
    const explicit = t.userId || t.uid || t.user_id || t.ownerId;
    const indexed = owners.get(t.id);
    return {
      ...t,
      owner: explicit || (!conflicts.has(t.id) ? indexed : "") || "",
      ownerConflict:
        conflicts.has(t.id) ||
        Boolean(explicit && indexed && explicit !== indexed),
      ownerSource: explicit
        ? "field"
        : indexed && !conflicts.has(t.id)
          ? "data_index"
          : "unknown",
    };
  });
}
export function filterTransactions(rows, f = {}) {
  return rows.filter((t) => {
    const day = localDay(t.date ?? t.dateTime ?? t.date_time);
    const amount = number(t.money);
    return (
      (!f.uid || t.owner === f.uid) &&
      (!f.search ||
        fold(
          [t.id, t.owner, t.typeName, t.categoryId, t.note, t.location].join(
            " ",
          ),
        ).includes(fold(f.search))) &&
      (!f.kind || (f.kind === "expense" ? amount < 0 : amount > 0)) &&
      (!f.from || (day && day >= f.from)) &&
      (!f.to || (day && day <= f.to)) &&
      (!f.category || String(t.categoryId ?? t.type) === f.category)
    );
  });
}
export function totals(rows) {
  return rows.reduce(
    (s, t) => {
      const n = number(t.money);
      if (n > 0) s.income += n;
      else s.expense -= n;
      s.net += n;
      s.count++;
      return s;
    },
    { income: 0, expense: 0, net: 0, count: 0 },
  );
}
export function csv(rows) {
  const cell = (x) => {
    let s = String(x ?? "");
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  return "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
