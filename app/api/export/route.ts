import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { adminDb, hasServiceKey } from "@/lib/supabase-admin";
import { SUPABASE_URL } from "@/lib/config";
import { exportDocument, exportFileName, exportTables, tablesFromOpenApi, type ExportApi, type Row } from "@/scripts/data-export.mjs";

export const dynamic = "force-dynamic";
// Reading every table can take a while.
export const maxDuration = 60;

const EVIDENCE_BUCKET = "evidence";
/** How long the links to evidence files in the export keep working: 7 days. */
const EVIDENCE_LINK_SECONDS = 7 * 24 * 60 * 60;

/**
 * GET /api/export: every table as one JSON file, for CODED's portal to import. The system owner
 * only; read-only. Evidence files are listed with links that work for 7 days.
 */
export async function GET() {
  const supabase = await db();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: me } = await supabase.from("people").select("roles").eq("auth_user_id", auth.user.id).maybeSingle();
  if (!me || !(me.roles ?? []).includes("system_owner")) {
    return NextResponse.json({ error: "Only the system owner can export data." }, { status: 403 });
  }
  if (!hasServiceKey()) {
    return NextResponse.json(
      { error: "Add SUPABASE_SERVICE_ROLE_KEY in Vercel (Supabase → Project Settings → API), redeploy, then try again." },
      { status: 409 },
    );
  }

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  const service = adminDb();
  const api: ExportApi = {
    async listTables() {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      if (!response.ok) throw new Error(`Could not list the tables: ${response.status}`);
      return tablesFromOpenApi(await response.json());
    },
    async readPage(table, from, to) {
      const { data, error } = await service.from(table).select("*").range(from, to);
      if (error) throw new Error(`Could not read ${table}: ${error.message}`);
      return data as Row[];
    },
  };

  const now = new Date();
  const result = await exportTables(api, now);
  result.manifest.files = await evidenceLinks(service);

  // Streamed one table at a time, so a large export isn't held as a single string.
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of exportDocument(result)) controller.enqueue(encoder.encode(piece));
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(now)}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Every evidence file, with a link the importer can download it from for the next 7 days. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function evidenceLinks(service: any): Promise<{ path: string; url: string }[]> {
  const paths = await listBucket(service, "");
  const links: { path: string; url: string }[] = [];
  for (let start = 0; start < paths.length; start += 100) {
    const batch = paths.slice(start, start + 100);
    const { data, error } = await service.storage.from(EVIDENCE_BUCKET).createSignedUrls(batch, EVIDENCE_LINK_SECONDS);
    if (error) throw new Error(`Could not link the evidence files: ${error.message}`);
    for (const item of data ?? []) {
      if (item.signedUrl) links.push({ path: `${EVIDENCE_BUCKET}/${item.path}`, url: item.signedUrl });
    }
  }
  return links;
}

/** Every file path in the evidence bucket, walking into folders (a folder has no id). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function listBucket(service: any, prefix: string): Promise<string[]> {
  const found: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await service.storage.from(EVIDENCE_BUCKET).list(prefix, { limit: 1000, offset });
    // A project without the bucket has no evidence to list.
    if (error) return found;
    for (const item of data ?? []) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) found.push(...(await listBucket(service, itemPath)));
      else found.push(itemPath);
    }
    if ((data ?? []).length < 1000) return found;
    offset += 1000;
  }
}
