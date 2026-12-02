// Run with: npm run test:export   (Node's built-in test runner; no database needed)
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE_SIZE, dropSecretColumns, exportTables, tablesFromOpenApi } from "./data-export.mjs";

function fakeApi(tables) {
  const reads = [];
  return {
    reads,
    async listTables() {
      return Object.keys(tables);
    },
    async readPage(table, from, to) {
      reads.push([table, from, to]);
      return tables[table].slice(from, to + 1);
    },
  };
}

test("exports every table, one file each, with row counts", async () => {
  const api = fakeApi({ visits: [{ id: 1 }, { id: 2 }], people: [{ id: "p", full_name: "Sara" }] });
  const { manifest, files } = await exportTables(api, new Date("2026-12-02T10:00:00Z"));
  assert.deepEqual(manifest.tables.map((t) => [t.name, t.rows]), [["people", 1], ["visits", 2]]);
  assert.deepEqual([...files.keys()], ["tables/people.json", "tables/visits.json"]);
  assert.equal(manifest.exportedAt, "2026-12-02T10:00:00.000Z");
  assert.equal(manifest.source, "coded-quality-system");
});

test("reads a big table page by page until a short page", async () => {
  const many = Array.from({ length: PAGE_SIZE + 5 }, (_, i) => ({ id: i }));
  const api = fakeApi({ feedback: many });
  const { manifest } = await exportTables(api, new Date());
  assert.equal(manifest.tables[0].rows, PAGE_SIZE + 5);
  assert.deepEqual(api.reads, [["feedback", 0, PAGE_SIZE - 1], ["feedback", PAGE_SIZE, 2 * PAGE_SIZE - 1]]);
});

test("drops password, token, secret and hash columns and says so", async () => {
  const api = fakeApi({ people: [{ id: 1, email: "a@b.c", invite_token: "t", password_hash: "x" }] });
  const { manifest, files } = await exportTables(api, new Date());
  assert.deepEqual(files.get("tables/people.json"), [{ id: 1, email: "a@b.c" }]);
  assert.deepEqual(manifest.tables[0].droppedColumns, ["invite_token", "password_hash"]);
});

test("keeps ordinary columns untouched", () => {
  assert.deepEqual(dropSecretColumns([{ a: 1, notes: "n" }]), { rows: [{ a: 1, notes: "n" }], dropped: [] });
});

test("finds the tables in the API's own description", () => {
  assert.deepEqual(tablesFromOpenApi({ definitions: { visits: {}, people: {} } }), ["people", "visits"]);
  assert.deepEqual(tablesFromOpenApi({}), []);
});
