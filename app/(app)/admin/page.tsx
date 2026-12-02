import Link from "next/link";
import { getMe, has } from "@/lib/session";
import { db } from "@/lib/supabase";
import { Badge, Card, CardTitle, Field, Notice, PageHeader, StatusBadge, Table, btn, cx, input, td } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { Icon } from "@/components/icons";
import { importAvailability, importContracts, importContractors, importSessions, personAdd, programSave, personRoles, qaTemplateSave, runDailyJobs, schemaVersion, scoringTemplateSave, settingsSet } from "@/app/actions";
import { hasServiceKey } from "@/lib/supabase-admin";
import { RubricEditor } from "@/components/rubric-editor";
import { isDemo } from "@/lib/config";
import { SEGMENT, ago, fmtDateTime } from "@/lib/format";

export const metadata = { title: "System" };

const TABS = [["sync", "Data and imports"], ["programs", "Programs"], ["scoring", "Scoring templates"], ["templates", "QA templates"], ["rules", "Rules and drafts"], ["access", "Roles and access"], ["audit", "Audit log"]] as const;
const ROLES = ["segment_owner", "education_principal", "senior_instructor", "education_officer", "operations", "program_coordinator", "education_coordinator", "instructor", "lead_instructor", "ta", "content_creator", "hr", "gm", "system_owner"];

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const me = await getMe();
  const sp = await searchParams;
  const tab = sp.tab ?? "sync";
  const supabase = await db();
  const owner = has(me, "system_owner");

  return (
    <div>
      <PageHeader eyebrow="System owner" title="System"
        sub="Runs the system: sync health, scoring weights and tiers, QA templates and rubric versions, roles and access, and the audit log. Does not approve people or release feedback." />
      <div className="-mx-1 mb-6 flex gap-1 overflow-x-auto px-1">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin?tab=${k}`} className={cx("shrink-0 rounded-lg px-3.5 py-2 text-[13.5px] font-medium", tab === k ? "bg-navy text-white" : "text-ink-600 hover:bg-white")}>{l}</Link>
        ))}
      </div>
      {tab === "sync" && <Sync supabase={supabase} owner={owner} v={await schemaVersion()} />}
      {tab === "programs" && <Programs supabase={supabase} owner={owner} v={await schemaVersion()} />}
      {tab === "scoring" && <Scoring supabase={supabase} />}
      {tab === "templates" && <Templates supabase={supabase} />}
      {tab === "rules" && <Rules supabase={supabase} owner={owner} />}
      {tab === "access" && <Access supabase={supabase} owner={owner} v={await schemaVersion()} q={sp.q?.trim() ?? ""} />}
      {tab === "audit" && <Audit supabase={supabase} />}
    </div>
  );
}

async function Sync({ supabase, owner, v }: { supabase: any; owner: boolean; v: number }) {
  const { data } = await supabase.from("sync_runs").select("*").order("started_at", { ascending: false }).limit(30);
  const latest = ["erpnext", "coded_app", "surveys"].map((s) => (data ?? []).find((r: any) => r.source === s));
  const label: Record<string, string> = { erpnext: "ERPNext (contractors, contracts)", coded_app: "CODED App (attendance, submissions, chat)", surveys: "Surveys (pulse, final)" };
  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-3">
        {latest.map((r: any, i) => (
          <Card key={i}>
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-navy">{label[["erpnext", "coded_app", "surveys"][i]]}</span>
              <span className={cx("h-2.5 w-2.5 rounded-full", !r ? "bg-ink-300" : r.status === "ok" ? "bg-tier1" : r.status === "warning" ? "bg-tier3" : "bg-tier4")} />
            </div>
            <div className="mt-2 tabular-nums text-[22px] font-semibold text-navy">{r?.records ?? "—"}</div>
            <div className="text-[12.5px] text-ink-500">records · last run {r ? ago(r.finished_at) : "never"}</div>
            {r?.message && <div className="mt-2 text-[12.5px] text-ink-600">{r.message}</div>}
          </Card>
        ))}
      </div>
      <Card>
        <CardTitle icon="refresh" sub="Daily pull, 24/72 reminders and escalations, approval reminders after 3 working days, visit and plan reminders, pulse triggers and JD checklist ticks. After migration 0009 the database runs them every day at 06:00 Kuwait; notification emails follow at 07:00 once email is set up.">Daily jobs</CardTitle>
        <Notice tone="brand">{isDemo() ? "This deployment runs on sample data." : "There is no live feed from ERPNext or the CODED App yet."} Until Portal v2 feeds this system, contractors, contracts, unavailable dates and the timetable come in through the CSV imports below; each import is listed here as a sync run.</Notice>
        {owner && <ActionForm action={runDailyJobs} className="mt-4"><Submit icon="refresh">Run daily jobs now</Submit></ActionForm>}
      </Card>
      {owner && (
        <Card>
          <CardTitle icon="download" sub="Downloads every table as one file, for CODED's portal to import into its QA & Shadowing module. Evidence files are listed with links that work for 7 days. Columns named like password, token, secret or hash are left out. The file holds real people's data and private notes: send it privately and delete it after.">Export data</CardTitle>
          {!hasServiceKey() && <Notice tone="amber" title="One setting first">Add SUPABASE_SERVICE_ROLE_KEY in Vercel (Supabase → Project Settings → API) and redeploy. Without it most rows are hidden from the export.</Notice>}
          {hasServiceKey() && <a href="/api/export" download className={btn("secondary", "sm")}><Icon name="download" className="h-4 w-4" />Export data</a>}
        </Card>
      )}
      <Card pad={false} className="px-5 pb-2 pt-4">
        <Table head={["Source", "Status", "Records", "Message", "When"]}>
          {(data ?? []).map((r: any) => (
            <tr key={r.id}><td className={td}>{r.source}</td><td className={td}><Badge tone={r.status === "ok" ? "green" : r.status === "warning" ? "amber" : "red"}>{r.status}</Badge></td><td className={`${td} tabular-nums`}>{r.records}</td><td className={td}>{r.message}</td><td className={td}>{fmtDateTime(r.started_at)}</td></tr>
          ))}
        </Table>
      </Card>
      {owner && v >= 10 && (
        <Card>
          <CardTitle icon="database" sub="Until Portal v2 feeds this system, records can come in as CSV exports. Use this only on a database CODED has agreed may hold real records.">Import from CSV</CardTitle>
          {isDemo() && <Notice tone="amber" title="Real people's data">This deployment holds sample data. Clear it (supabase/live/1_clear_sample_data.sql) and turn demo sign-in off before importing real records.</Notice>}
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <ActionForm action={importContractors} className="space-y-2">
              <div className="text-[14px] font-bold text-ink">Contractors (ERPNext Supplier export)</div>
              <p className="label-mono">erp_supplier_id, full_name, email, arabic_name, home_segment, role, service_category, instructor_level, contractor_status, cleared_to_teach</p>
              <input type="file" name="file" accept=".csv,text/csv" className={input} />
              <textarea name="csv" rows={3} className={input} placeholder={"erp_supplier_id,full_name,email,home_segment\nSUP-0001,First Last,first@example.com,pro"} />
              <p className="text-[12px] text-ink-500">Matched on erp_supplier_id, then on email. New rows are added as instructors (role "ta" for TAs). cleared_to_teach = yes marks someone CODED has already approved; everyone else goes through the approval pipeline. Up to 2,000 rows.</p>
              <Submit size="sm" variant="secondary" icon="upload">Import contractors</Submit>
            </ActionForm>
            <ActionForm action={importSessions} className="space-y-2">
              <div className="text-[14px] font-bold text-ink">Timetable (CODED App sessions)</div>
              <p className="label-mono">cohort, classroom, starts_at, topic, attendance_logged_at</p>
              <input type="file" name="file" accept=".csv,text/csv" className={input} />
              <textarea name="csv" rows={3} className={input} placeholder={"cohort,classroom,starts_at,topic\nFull Stack — Cohort 1,Classroom A,2026-11-08T09:00:00+03:00,Intro to APIs"} />
              <p className="text-[12px] text-ink-500">Sessions already in the timetable are skipped. Visit booking uses the timetable to keep class visits on teaching days.</p>
              <Submit size="sm" variant="secondary" icon="upload">Import sessions</Submit>
            </ActionForm>
            {v >= 11 && (
              <ActionForm action={importContracts} className="space-y-2">
                <div className="text-[14px] font-bold text-ink">Contracts (ERPNext)</div>
                <p className="label-mono">contract_id, erp_supplier_id, role, segment, program, cohort, status, start_date, end_date, rate_type, rate, signed_at</p>
                <input type="file" name="file" accept=".csv,text/csv" className={input} />
                <textarea name="csv" rows={3} className={input} placeholder={"contract_id,erp_supplier_id,role,segment,status,start_date,end_date\nCON-0001,SUP-0001,Instructor,pro,Active,2026-11-01,2027-02-28"} />
                <p className="text-[12px] text-ink-500">Import contractors first. Program and cohort are optional names. Only someone with an Active contract can be staffed on a classroom.</p>
                <Submit size="sm" variant="secondary" icon="upload">Import contracts</Submit>
              </ActionForm>
            )}
            {v >= 11 && (
              <ActionForm action={importAvailability} className="space-y-2">
                <div className="text-[14px] font-bold text-ink">Unavailable dates (ERPNext)</div>
                <p className="label-mono">erp_supplier_id, from_date, to_date, note</p>
                <input type="file" name="file" accept=".csv,text/csv" className={input} />
                <textarea name="csv" rows={3} className={input} placeholder={"erp_supplier_id,from_date,to_date,note\nSUP-0001,2026-12-20,2026-12-24,Leave"} />
                <p className="text-[12px] text-ink-500">Visit booking refuses an observer on these dates.</p>
                <Submit size="sm" variant="secondary" icon="upload">Import unavailable dates</Submit>
              </ActionForm>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

async function Programs({ supabase, owner, v }: { supabase: any; owner: boolean; v: number }) {
  const { data } = await supabase.from("programs").select("*, cohorts(id)").order("name");
  const TYPE: Record<string, string> = { short: "Short (workshop)", long: "Long", bootcamp: "Bootcamp" };
  const form = (p?: any) => (
    <ActionForm action={programSave} resetOnSuccess={!p} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_90px_90px_auto] lg:items-end">
      {p && <input type="hidden" name="id" value={p.id} />}
      <Field label="Program"><input name="name" required defaultValue={p?.name} className={input} /></Field>
      <Field label="Product (optional)"><input name="product" defaultValue={p?.product ?? ""} className={input} /></Field>
      <Field label="Segment"><select name="segment" defaultValue={p?.segment_id ?? "pro"} className={input}>{Object.entries(SEGMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Type"><select name="type" defaultValue={p?.program_type ?? "bootcamp"} className={input}>{Object.entries(TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Weeks"><input type="number" name="weeks" min={1} max={104} defaultValue={p?.duration_weeks ?? 12} className={input} /></Field>
      <Field label="Sessions / wk"><input type="number" name="sessions" min={1} max={14} defaultValue={p?.sessions_per_week ?? 5} className={input} /></Field>
      <Submit size="sm" variant={p ? "secondary" : "primary"}>{p ? "Save" : "Add program"}</Submit>
    </ActionForm>
  );
  return (
    <div className="space-y-4">
      <Notice tone="brand">Programs come from Portal v2 once it feeds this system. Until then add them here; the type sets the default QA plan and the weeks set its length. Segment owners can add programs in their own segment.</Notice>
      {v >= 11 && owner && <Card><CardTitle icon="plus">Add a program</CardTitle>{form()}</Card>}
      {(data ?? []).length === 0 ? <Card><p className="text-[13.5px] text-ink-500">No programs yet.</p></Card> : (data ?? []).map((p: any) => (
        <Card key={p.id}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><b className="text-[15px] text-navy">{p.name}</b><span className="text-[12.5px] text-ink-500">{SEGMENT[p.segment_id]} · {TYPE[p.program_type]} · {p.cohorts?.length ?? 0} {p.cohorts?.length === 1 ? "cohort" : "cohorts"}</span></div>
          {v >= 11 && owner ? form(p) : null}
        </Card>
      ))}
    </div>
  );
}

async function Scoring({ supabase }: { supabase: any }) {
  const { data } = await supabase.from("scoring_templates").select("*").order("created_at", { ascending: false });
  const active = (data ?? []).filter((t: any) => t.active);
  return (
    <div className="space-y-6">
      <Notice tone="amber" title="Sign-off">Changes to weights by anyone other than the Education Principal are saved as drafts for their sign-off (PRD assumption). Every change is versioned and logged.</Notice>
      {active.map((t: any) => (
        <Card key={t.id}>
          <CardTitle icon="chart" sub={`${t.scope_type === "default" ? "Applies when no segment, product or program template is set" : `${t.scope_type}: ${t.scope_id}`} · version ${t.version}`} right={<StatusBadge status={t.status} />}>{t.name}</CardTitle>
          <ActionForm action={scoringTemplateSave} className="space-y-4">
            <input type="hidden" name="id" value={t.id} /><input type="hidden" name="name" value={t.name} /><input type="hidden" name="scope_type" value={t.scope_type} /><input type="hidden" name="scope_id" value={t.scope_id ?? ""} />
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="QA observation %"><input name="qa" type="number" defaultValue={t.weights.qa} className={input} /></Field>
              <Field label="Operations QA %"><input name="ops" type="number" defaultValue={t.weights.ops} className={input} /></Field>
              <Field label="Classroom 360° %"><input name="r360" type="number" defaultValue={t.weights.r360} className={input} /></Field>
              <Field label="Accountability %"><input name="acc" type="number" defaultValue={t.weights.acc} className={input} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Gate: education QA visits (min)"><input name="min_edu_qa" type="number" defaultValue={t.gates.min_edu_qa} className={input} /></Field>
              <Field label="Gate: 360° reviewers (min)"><input name="min_360_reviewers" type="number" defaultValue={t.gates.min_360_reviewers} className={input} /></Field>
              <Field label="Gate: operations QA visits (min)"><input name="min_ops_qa" type="number" defaultValue={t.gates.min_ops_qa} className={input} /></Field>
            </div>
            <Submit size="sm">Save as version {t.version + 1}</Submit>
          </ActionForm>
        </Card>
      ))}
      <Card>
        <CardTitle icon="plus" sub="Weights can be set per segment, product or program; the most specific one wins">Add a scoring template</CardTitle>
        <ActionForm action={scoringTemplateSave} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Name"><input name="name" required className={input} /></Field>
            <Field label="Scope"><select name="scope_type" className={input}><option value="segment">Segment</option><option value="product">Product</option><option value="program">Program (id)</option></select></Field>
            <Field label="Scope value" hint="kids / youth / pro, a product name, or a program id"><input name="scope_id" required className={input} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-7">
            {[["qa", 50], ["ops", 20], ["r360", 20], ["acc", 10], ["min_edu_qa", 1], ["min_360_reviewers", 3], ["min_ops_qa", 0]].map(([k, v]) => <Field key={k} label={String(k)}><input name={String(k)} type="number" defaultValue={Number(v)} className={input} /></Field>)}
          </div>
          <Submit size="sm" variant="secondary">Create</Submit>
        </ActionForm>
      </Card>
    </div>
  );
}

async function Templates({ supabase }: { supabase: any }) {
  const { data } = await supabase.from("qa_templates").select("*").order("key").order("version", { ascending: false });
  return (
    <div className="space-y-4">
      <Notice tone="draft" title="Drafts for the Education team">Every rubric except the CCTP mock class and the education QA structure was drafted for this build and needs sign-off. Saving creates a new version; old versions are retired, never deleted.</Notice>
      {(data ?? []).map((t: any) => (
        <Card key={t.id} className={t.status === "retired" ? "opacity-60" : ""}>
          <CardTitle icon="clipboard" sub={`${t.kind.replace("_", " ")} · scores: ${t.subjects.join(", ") || "checklist only"} · v${t.version}${t.is_special ? " · master class / challenge" : ""}`} right={<StatusBadge status={t.status} />}>{t.name}</CardTitle>
          {t.kind !== "shadowing" ? (
            <div className="grid gap-4 md:grid-cols-3">
              {Object.entries(t.rubric as Record<string, any>).map(([role, r]) => (
                <div key={role} className="rounded-lg border border-line p-3">
                  <div className="mb-2 text-[13px] font-semibold text-navy">{r.label ?? role}</div>
                  {r.sections?.map((s: any) => (
                    <div key={s.key} className="mb-2 last:mb-0">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">{s.label} · {s.items.reduce((a: number, i: any) => a + i.max, 0)}</div>
                      {s.items.map((i: any) => <div key={i.key} className="flex justify-between gap-2 text-[12.5px]"><span>{i.label}</span><span className="tabular-nums text-ink-500">{i.max}</span></div>)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : <ul className="grid gap-1 text-[13px] sm:grid-cols-2">{t.rubric.checklist.map((c: any) => <li key={c.key}>• {c.label}</li>)}</ul>}
          {t.status !== "retired" && (
            <details className="mt-3">
              <summary className="cursor-pointer text-[13px] font-medium text-brand">Edit as a new version</summary>
              <ActionForm action={qaTemplateSave} className="mt-3 space-y-3">
                <input type="hidden" name="key" value={t.key} /><input type="hidden" name="kind" value={t.kind} /><input type="hidden" name="focus" value={t.focus} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name"><input name="name" defaultValue={t.name} className={input} /></Field>
                  <Field label="Subjects scored (comma separated)"><input name="subjects" defaultValue={t.subjects.join(", ")} className={input} /></Field>
                </div>
                <div><span className="mb-1.5 block text-[13px] font-semibold text-ink-600">{t.kind === "shadowing" ? "Checklist" : "Rubric"}</span><RubricEditor initial={t.rubric} kind={t.kind} /></div>
                <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="special" defaultChecked={t.is_special} /> Master class or challenge template</label>
                <Submit size="sm">Save version {t.version + 1}</Submit>
              </ActionForm>
            </details>
          )}
        </Card>
      ))}
    </div>
  );
}

async function Rules({ supabase, owner }: { supabase: any; owner: boolean }) {
  const { data } = await supabase.from("settings").select("*").order("status").order("key");
  return (
    <div className="space-y-3">
      <Notice tone="brand">Every rule the system enforces. <b>From Notion</b> means it is in CODED&apos;s frameworks; <b>Decided 25 Oct</b> is from the PRD decisions; <b>Assumption</b> answers an open PRD question; <b>Draft for review</b> was written for this build.</Notice>
      {(data ?? []).map((s: any) => (
        <Card key={s.key}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold text-navy">{s.label}</div>
              {s.note && <p className="mt-0.5 text-[13px] text-ink-500">{s.note}</p>}
            </div>
            <StatusBadge status={s.status} />
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-[13px] text-brand">Value{owner ? " · edit" : ""}</summary>
            {owner ? (
              <ActionForm action={settingsSet} className="mt-2 space-y-2">
                <input type="hidden" name="key" value={s.key} />
                <textarea name="value" rows={Math.min(14, JSON.stringify(s.value, null, 2).split("\n").length + 1)} defaultValue={JSON.stringify(s.value, null, 2)} className={`${input} tabular-nums text-[12.5px]`} />
                <div className="flex items-center gap-2"><select name="status" defaultValue={s.status} className={`${input} w-auto`}><option value="from_notion">From Notion</option><option value="decided">Decided</option><option value="default">Assumption</option><option value="draft_review">Draft for review</option></select><Submit size="sm">Save</Submit></div>
              </ActionForm>
            ) : <pre className="mt-2 overflow-x-auto rounded-lg bg-canvas p-3 text-[12.5px]">{JSON.stringify(s.value, null, 2)}</pre>}
          </details>
        </Card>
      ))}
    </div>
  );
}

// Staff roles: holders are listed by default; anyone else (instructors, TAs) is found by search.
const STAFF_ROLES = ROLES.filter((r) => !["instructor", "ta"].includes(r));
async function Access({ supabase, owner, v, q }: { supabase: any; owner: boolean; v: number; q: string }) {
  const term = q.replace(/[%_,()]/g, " ").trim();
  let query = supabase.from("people").select("*").order("full_name");
  query = term ? query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,erp_supplier_id.ilike.%${term}%`) : query.overlaps("roles", STAFF_ROLES);
  const { data } = await query.limit(60);
  return (
    <div className="space-y-3">
      <Notice tone="brand">Roles decide what each person sees (row-level security in the database). Changes are logged.</Notice>
      {owner && v >= 10 && (
        <Card>
          <CardTitle icon="user-plus" sub="Adds the record and, when the service key is set, emails an invite. On first sign-in the account links to this record by email.">Add a person</CardTitle>
          <ActionForm action={personAdd} resetOnSuccess className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name"><input name="full_name" required className={input} /></Field>
              <Field label="Arabic name (optional)"><input name="arabic_name" dir="rtl" className={input} /></Field>
              <Field label="Work email"><input name="email" type="email" required className={input} /></Field>
              <Field label="Home segment"><select name="segment" className={input}><option value="">None</option>{Object.entries(SEGMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROLES.map((r) => <label key={r} className="flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-1 text-[12.5px] ring-1 ring-line"><input type="checkbox" name="roles" value={r} /> {r.replace(/_/g, " ")}</label>)}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[13px]">
              <span className="text-ink-500">Owns segments:</span>
              {Object.entries(SEGMENT).map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="owned" value={k} /> {l}</label>)}
              <label className="flex items-center gap-1.5"><input type="checkbox" name="full_timer" /> Full-timer</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" name="invite" defaultChecked /> Send the invite email</label>
            </div>
            {!hasServiceKey() && <p className="text-[12.5px] text-tier3">Invite emails are off until SUPABASE_SERVICE_ROLE_KEY is set in Vercel. The record is still added; send the invite from Supabase for now.</p>}
            <Submit size="sm" icon="plus">Add person</Submit>
          </ActionForm>
        </Card>
      )}
      <form action="/admin" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="access" />
        <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-ink-600">Find a person</span>
          <input name="q" defaultValue={q} placeholder="Name, email or ERPNext ID" className="h-10 w-72 rounded-xl border border-line bg-white px-3 text-[14px]" /></label>
        <button className="h-10 rounded-full bg-navy px-4 text-[13.5px] font-semibold text-white">Search</button>
        {q && <Link href="/admin?tab=access" className="h-10 px-2 text-[13.5px] font-medium leading-10 text-brand">Clear</Link>}
        <span className="ml-auto self-center text-[13px] text-ink-500">
          {q ? `${(data ?? []).length} found${(data ?? []).length === 60 ? " (first 60)" : ""}` : "Showing people with a staff role. Search to give a role to an instructor or TA."}
        </span>
      </form>
      {(data ?? []).length === 0 && <p className="text-[13.5px] text-ink-500">{q ? "Nobody matches." : "Nobody has a staff role yet."}</p>}
      {(data ?? []).map((p: any) => (
        <Card key={p.id}>
          <ActionForm action={personRoles}>
            <input type="hidden" name="person" value={p.id} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><div className="text-[14.5px] font-semibold text-navy">{p.full_name}</div><div className="text-[12.5px] text-ink-500">{p.email}{p.erp_supplier_id ? ` · ${p.erp_supplier_id}` : ""}</div></div>
              <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="full_timer" defaultChecked={p.is_full_timer} disabled={!owner} /> Full-timer</label>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ROLES.map((r) => (
                <label key={r} className="flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-1 text-[12.5px] ring-1 ring-line">
                  <input type="checkbox" name="roles" value={r} defaultChecked={p.roles.includes(r)} disabled={!owner} /> {r.replace(/_/g, " ")}
                </label>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-500">Owns segments:
              {Object.entries(SEGMENT).map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="owned" value={k} defaultChecked={p.owned_segments.includes(k)} disabled={!owner} /> {v}</label>)}
              {owner && <span className="ml-auto"><Submit size="sm" variant="secondary">Save access</Submit></span>}
            </div>
          </ActionForm>
        </Card>
      ))}
    </div>
  );
}

async function Audit({ supabase }: { supabase: any }) {
  const { data } = await supabase.from("audit_log").select("*, actor:people(full_name)").order("at", { ascending: false }).limit(150);
  return (
    <Card pad={false} className="px-5 pb-2 pt-4">
      <CardTitle icon="shield" sub="Who did what, when, with which version. 360° review scores are never logged against the reviewer.">Audit log</CardTitle>
      <Table head={["When", "Who", "Action", "Entity", "Details"]}>
        {(data ?? []).map((a: any) => (
          <tr key={a.id}>
            <td className={`${td} whitespace-nowrap`}>{fmtDateTime(a.at)}</td>
            <td className={td}>{a.actor?.full_name ?? <span className="flex items-center gap-1 text-ink-500"><Icon name="settings" className="h-3.5 w-3.5" /> System</span>}</td>
            <td className={`${td} tabular-nums text-[12.5px]`}>{a.action}</td>
            <td className={td}>{a.entity}</td>
            <td className={`${td} max-w-[320px] truncate tabular-nums text-[12px] text-ink-500`}>{a.data ? JSON.stringify(a.data) : ""}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

