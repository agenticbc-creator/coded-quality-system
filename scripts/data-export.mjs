/**
 * Read-only data export: every table the Supabase API exposes, one JSON file per table, plus a
 * manifest. Made so CODED's portal can import this system's data (people, cohorts, visits,
 * scores, feedback, plans, approvals) into its QA & Shadowing module.
 *
 * Nothing secret leaves: any column whose name says password, token, secret or hash is dropped
 * from every row. Supabase keeps sign-in accounts in its own `auth` schema, which is not read.
 *
 * The database is reached through the `api` object, so this file can be tested without one.
 */

/** Rows per request. Supabase returns at most 1000 at a time. */
export const PAGE_SIZE = 1000;

/** A column is dropped when its name contains one of these words. */
const SECRET_COLUMN = /password|token|secret|hash/i;

/**
 * @param {{ listTables: () => Promise<string[]>, readPage: (table: string, from: number, to: number) => Promise<object[]> }} api
 * @param {Date} now
 */
export async function exportTables(api, now) {
  const files = new Map();
  const tables = [];
  const names = (await api.listTables()).slice().sort();
  for (const name of names) {
    const rows = await readAll(api, name);
    const cleaned = dropSecretColumns(rows);
    const file = `tables/${name}.json`;
    files.set(file, cleaned.rows);
    tables.push({ name, rows: cleaned.rows.length, file, droppedColumns: cleaned.dropped });
  }
  const manifest = {
    source: "coded-quality-system",
    formatVersion: 1,
    exportedAt: now.toISOString(),
    tables,
    files: [],
  };
  return { manifest, files };
}

async function readAll(api, table) {
  const all = [];
  let from = 0;
  while (true) {
    const page = await api.readPage(table, from, from + PAGE_SIZE - 1);
    for (const row of page) all.push(row);
    if (page.length < PAGE_SIZE) return all;
    from += PAGE_SIZE;
  }
}

/** The rows without their secret columns, and the names of the columns that were dropped. */
export function dropSecretColumns(rows) {
  const dropped = new Set();
  const cleaned = [];
  for (const row of rows) {
    const kept = {};
    for (const [column, value] of Object.entries(row)) {
      if (SECRET_COLUMN.test(column)) {
        dropped.add(column);
        continue;
      }
      kept[column] = value;
    }
    cleaned.push(kept);
  }
  return { rows: cleaned, dropped: [...dropped].sort() };
}

/** Table names from the Supabase API's own description of itself (PostgREST's OpenAPI document). */
export function tablesFromOpenApi(document) {
  return Object.keys(document.definitions || {}).sort();
}
