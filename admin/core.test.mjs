import test from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml,
  dateOf,
  localDay,
  resolveOwners,
  filterTransactions,
  totals,
  csv,
} from "./core.js";
const tx = [
  { id: "a", money: -50000, date: "2026-08-01", note: "Đi chợ" },
  { id: "b", money: 12000000, date: { seconds: 1786060800 }, userId: "u2" },
  { id: "c", money: -35000, date: "2026-09-01", userId: "u1" },
];
test("old IDs are resolved via monthly index, ambiguous IDs are not guessed", () => {
  const rows = resolveOwners(tx, [
    { id: "u1", "08_2026": ["a", "b"] },
    { id: "u3", "08_2026": ["a"] },
  ]);
  assert.equal(rows[0].owner, "");
  assert.equal(rows[0].ownerConflict, true);
  assert.equal(rows[1].owner, "u2");
  assert.equal(rows[1].ownerConflict, true);
  assert.equal(rows[2].owner, "u1");
});
test("index-only owner works", () =>
  assert.equal(
    resolveOwners(tx, [{ id: "u1", "08_2026": ["a"] }])[0].owner,
    "u1",
  ));
test("dates include Firestore timestamps and local calendar date", () => {
  assert.equal(localDay("2026-08-01"), "2026-08-01");
  assert.equal(dateOf({ seconds: 0 }).getTime(), 0);
  assert.equal(localDay(null), "");
});
test("income and expenses remain separate", () =>
  assert.deepEqual(totals(tx), {
    count: 3,
    income: 12000000,
    expense: 85000,
    net: 11915000,
  }));
test("date, owner, category, kind and accent-insensitive search compose", () => {
  const rows = resolveOwners(tx, [{ id: "u1", "08_2026": ["a"] }]);
  assert.equal(
    filterTransactions(rows, {
      uid: "u1",
      from: "2026-08-01",
      to: "2026-08-31",
      kind: "expense",
      search: "di cho",
    }).length,
    1,
  );
  assert.equal(filterTransactions(rows, { kind: "income" }).length, 1);
  assert.equal(filterTransactions(rows, { from: "2026-10-01" }).length, 0);
});
test("untrusted markup is escaped", () =>
  assert.equal(escapeHtml('<img src="x">'), "&lt;img src=&quot;x&quot;&gt;"));
test("CSV quotes multiline cells and blocks formulas", () => {
  const value = csv([['=HYPERLINK("bad")', "a,b", "a\nb", '"test"']]);
  assert.ok(value.startsWith("\ufeff"));
  assert.ok(value.includes("'=HYPERLINK"));
  assert.ok(value.includes('"a,b"'));
  assert.ok(value.includes('""test""'));
});
