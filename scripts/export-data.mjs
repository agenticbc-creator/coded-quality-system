/**
 * Export all data to a folder of JSON files, for CODED's portal to import.
 *
 * Read-only: it only reads. Columns named like password, token, secret or hash are left out; see
 * scripts/data-export.mjs.
 *
 * Usage:
 *   npm run db:export                          # tables only, to exports/cqs-<date-time>/
 *   npm run db:export -- --with-files          # also copies the private "evidence" files
 *   npm run db:export -- --out ./my-folder     # writes to a folder you choose
 *
 * Needs SUPABASE_SERVICE_ROLE_KEY (Supabase → Project Settings → API) in .env.local or the
 * environment, because row-level security would otherwise hide most rows. NEXT_PUBLIC_SUPABASE_URL
 * is optional; it defaults to the live project, as the app does.
 *
 * The folder holds real names, emails, scores and private notes: share it only with the person
 * importing it, and delete it after.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { exportTables, tablesFromOpenApi } from "./data-export.mjs";

const LIVE_URL = "https://excvjpgpyriqcjnvdjuh.supabase.co";
const EVIDENCE_BUCKET = "evidence";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || LIVE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is not set. It is in Supabase → Project Settings → API.");
  process.exit(1);
}

const now = new Date();
const outIndex = process.argv.indexOf("--out");
const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
const outDir = outIndex >= 0 ? process.argv[outIndex + 1] : path.join("exports", `cqs-${stamp}`);
const withFiles = process.argv.includes("--with-files");

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const api = {
  async listTables() {
    const response = await fetch(`${url}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    if (!response.ok) throw new Error(`Could not list the tables: ${response.status} ${await response.text()}`);
    return tablesFromOpenApi(await response.json());
  },
  async readPage(table, from, to) {
    const { data, error } = await db.from(table).select("*").range(from, to);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    return data;
  },
};

/** Every file path in a storage bucket, walking into folders. */
async function listBucket(prefix) {
  const found = [];
  let offset = 0;
  while (true) {
    const { data, error } = await db.storage.from(EVIDENCE_BUCKET).list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`Could not list ${EVIDENCE_BUCKET}/${prefix}: ${error.message}`);
    for (const item of data) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      // A folder has no id.
      if (item.id === null) {
        for (const inner of await listBucket(itemPath)) found.push(inner);
      } else {
        found.push(itemPath);
      }
    }
    if (data.length < 1000) return found;
    offset += 1000;
  }
}

async function copyEvidence(manifest) {
  for (const filePath of await listBucket("")) {
    const { data, error } = await db.storage.from(EVIDENCE_BUCKET).download(filePath);
    if (error) throw new Error(`Could not download ${filePath}: ${error.message}`);
    const target = path.join(outDir, "files", EVIDENCE_BUCKET, filePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(await data.arrayBuffer()));
    manifest.files.push(`files/${EVIDENCE_BUCKET}/${filePath}`);
  }
}

async function main() {
  const { manifest, files } = await exportTables(api, now);
  fs.mkdirSync(path.join(outDir, "tables"), { recursive: true });
  for (const [file, rows] of files) {
    fs.writeFileSync(path.join(outDir, file), JSON.stringify(rows, null, 2));
  }
  if (withFiles) await copyEvidence(manifest);
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`Exported ${manifest.tables.length} tables to ${outDir}`);
  for (const table of manifest.tables) console.log(`  ${table.name}: ${table.rows} rows`);
  if (withFiles) console.log(`Copied ${manifest.files.length} evidence files`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
