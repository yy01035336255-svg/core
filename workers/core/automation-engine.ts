// API الأتمتة — محرك التنفيذ على الـWorker.
// POST /automation  {action:"types"|"ping"|"save"|"list"|"get"|"delete"|"run"|"runs"|"run_get"|"schedule"|"template"}
// كل المسارات بجلسة صاحبها: التوكن في الهيدر (Authorization: Bearer <Firebase ID token>).
// مفيش أي مفتاح بيرجع في أي رد: المحرك بيشمّع المفاتيح قبل ما يسجّل أي مخرج.

import { json, preflight } from "../_shared/http.ts";
import { createDoc, patchDoc, getDoc, deleteDoc, listDocs } from "../_shared/fsquery.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { docIdOf, nowISO, putDoc, queryEq } from "../_shared/db.ts";
import { runWorkflow, validateWorkflow, normalizeWorkflow, ENGINE_VERSION, DEFAULT_LIMITS } from "../../automation/engine/engine.js";
import { CORE_NODES } from "../../automation/engine/nodes-core.js";
import { registryFromNodes } from "../../automation/engine/bridge.js";
import { SERVER_NODES } from "../../automation/engine/server-nodes.js";
import { NODES, catalog } from "../../automation/nodes/index.js";
import { safeRequest } from "./automation-fetch.ts";
import { agentPaused, moneyLockHit, savedSecrets } from "./permissions.ts";

export interface AutoCtx { uid: string; ip: string }

const WORKFLOWS = "automation_workflows";
const RUNS = "automation_runs";
const MAX_BODY = 300_000;
const MAX_WORKFLOW_CHARS = 200_000;
const MAX_RUN_DOC = 220_000;
const CAIRO = "Africa/Cairo";

/* السجل الكامل: عُقد الكانفاس اللي بتنفع على السيرفر + عُقد المحرك + بدائل code/ai.
   عقدة http هي عقدة الكانفاس نفسها، بتشتغل فوق النداء الآمن (منع العناوين الداخلية). */
const REGISTRY: Record<string, any> = {
  ...CORE_NODES,
  /* كل عُقد المكتبة — وctx.http بيتبعت لكل عقدة عشان X/لينكدإن/تيك توك */
  ...registryFromNodes(NODES),
  ...SERVER_NODES,
};

/* أنواع العُقد بالشكل اللي الواجهة بترسم بيه */
function uiTypes() {
  return catalog().map((node: any) => ({
    type: node.id,
    label: node.name,
    icon: node.icon || "",
    desc: node.description || "",
    group: node.group,
    color: node.color,
    ports: (node.outputs || []).map((port: any) => ({ id: port.id, label: port.label })),
    fields: (node.fields || []).map((field: any) => ({
      key: field.key, label: field.label, type: field.type,
      options: field.options || null, def: field.default === undefined ? null : field.default,
      required: Boolean(field.required), placeholder: field.placeholder || "", help: field.help || "",
      showIf: field.showIf || null,
    })),
    requiresKey: Boolean(node.requiresKey),
    server: Object.prototype.hasOwnProperty.call(REGISTRY, node.id),
  }));
}

function fail(code: string, message: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return json({ ok: false, error: code, message, ...extra }, status);
}

/* سجل التشغيل بالشكل اللي الواجهة بتقراه: nodes كائن بمفتاح كل عقدة */
function uiRun(run: any) {
  const nodes: Record<string, any> = {};
  for (const node of run.nodes || []) {
    const status = node.status === "success" ? "ok" : node.status === "skipped" ? "skipped" : "failed";
    nodes[node.node_id] = {
      node_id: node.node_id,
      name: node.name,
      type: node.type,
      status,
      output: node.output === undefined ? null : node.output,
      error: node.error ? node.error.message : null,
      error_code: node.error ? node.error.code : null,
      ms: node.duration_ms,
      attempts: node.attempts,
      port: node.port,
      at: node.started_at,
    };
  }
  return {
    id: run.id,
    workflow_id: run.workflow_id,
    workflow_name: run.workflow_name,
    status: run.status,
    started_at: run.started_at,
    finished_at: run.finished_at,
    duration_ms: run.duration_ms,
    nodes,
    output: run.output === undefined ? null : run.output,
    notes: run.notes || [],
    edges_taken: run.edges_taken || [],
    error: run.error || null,
    summary: run.summary || null,
    engine: run.engine || ENGINE_VERSION,
  };
}



/* ---------- الوصول للووركفلوات بمعرّف المستند الحقيقي ----------
   المستندات القديمة اتكتبت بمعرّف تلقائي من فايرستور (row.id مختلف عن معرّف المستند)،
   فكانت تظهر في list وترجع 404 في get/delete. الدوال دي بتحلّ المعرّف وبتصلّح القديم. */
async function ownedDocs(env: any, uid: string): Promise<Array<{ docId: string; row: Record<string, any> }>> {
  const out: Array<{ docId: string; row: Record<string, any> }> = [];
  let token: string | undefined;
  do {
    const query = "/" + WORKFLOWS + "?pageSize=300" + (token ? "&pageToken=" + encodeURIComponent(token) : "");
    const data = await fsJson(env, query);
    for (const doc of data.documents || []) {
      const row = docToRow(doc);
      if (String(row.user_id || "") !== uid) continue;
      out.push({ docId: String(doc.name || "").split("/").pop() || "", row });
    }
    token = data.nextPageToken;
  } while (token && out.length < 500);
  return out;
}

async function resolveWorkflow(env: any, uid: string, id: string) {
  const wanted = docIdOf(id);
  const docs = await ownedDocs(env, uid);
  const exact = docs.find((item) => item.docId === wanted);
  if (exact) return exact;
  const legacy = docs.find((item) => String(item.row.id || "") === String(id) || String(item.row.id || "") === wanted);
  if (!legacy || !legacy.docId) return null;
  const fixed = { ...legacy.row, id: wanted };
  await putDoc(env, WORKFLOWS, wanted, fixed);
  try { await deleteDoc(env, WORKFLOWS, legacy.docId); } catch { /* مش حرج */ }
  return { docId: wanted, row: fixed };
}

/* نسخة واحدة لكل ووركفلو — النسخ القديمة اللي اتكتبت بمعرّف تلقائي بتتشال من العرض */
function uniqueWorkflows(rows: Record<string, any>[]) {
  const byKey = new Map<string, Record<string, any>>();
  for (const row of rows) {
    const key = String(row.id || "");
    const current = byKey.get(key);
    if (!current || String(row.updated_at || "") > String(current.updated_at || "")) byKey.set(key, row);
  }
  return Array.from(byKey.values());
}


/* القائمة: بتصلّح المستندات القديمة (معرّف تلقائي) وبتشيل التكرار */
async function listWorkflows(env: any, uid: string) {
  const docs = await ownedDocs(env, uid);
  const best = new Map<string, { docId: string; row: Record<string, any> }>();
  for (const item of docs) {
    const logical = docIdOf(String(item.row.id || item.docId));
    const isExact = item.docId === logical;
    const current = best.get(logical);
    if (!current || (isExact && current.docId !== logical)) best.set(logical, item);
  }
  /* ترحيل القديم لمعرّف المستند الصح، وشيل القديم */
  for (const [logical, item] of Array.from(best.entries())) {
    if (item.docId === logical) continue;
    try {
      await putDoc(env, WORKFLOWS, logical, { ...item.row, id: logical });
      await deleteDoc(env, WORKFLOWS, item.docId);
      item.docId = logical;
      item.row = { ...item.row, id: logical };
    } catch { /* لو الترحيل فشل، بنعرضه زي ما هو */ }
  }
  return Array.from(best.values())
    .sort((a, b) => String(b.row.updated_at || "").localeCompare(String(a.row.updated_at || "")))
    .slice(0, 60)
    .map((item) => ({
      id: item.row.id || item.docId,
      name: item.row.name,
      updated_at: item.row.updated_at,
      node_count: item.row.node_count,
      schedule: item.row.schedule || null,
    }));
}

function summarizeRun(run: any) {
  return {
    id: run.id, workflow_id: run.workflow_id, workflow_name: run.workflow_name,
    status: run.status, started_at: run.started_at, finished_at: run.finished_at,
    duration_ms: run.duration_ms, summary: run.summary || null, error: run.error || null,
  };
}

function trimRunForStorage(run: any) {
  let body = JSON.stringify(run);
  if (body.length <= MAX_RUN_DOC) return run;
  const trimmed = { ...run, output: null, notes: (run.notes || []).slice(0, 40) };
  trimmed.nodes = (run.nodes || []).map((node: any) => ({
    ...node,
    output: node.output == null ? null : { note: "المخرج كبير — اتقص في السجل. شوفه في رد التشغيل." },
  }));
  body = JSON.stringify(trimmed);
  if (body.length <= MAX_RUN_DOC) return trimmed;
  return { ...trimmed, nodes: trimmed.nodes.map((node: any) => ({ ...node, output: null })) };
}

/* ---------- الجدولة ---------- */
function cairoNow(now = new Date()): { h: number; mi: number; dow: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO, hour12: false, hour: "2-digit", minute: "2-digit", weekday: "short",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  const days: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { h: Number(get("hour")) % 24, mi: Number(get("minute")), dow: days[get("weekday")] ?? 0 };
}

/** ميعاد التشغيل الجاي (ISO) من {every, at_time, weekday} — بتوقيت القاهرة. */
export function nextDueAt(schedule: Record<string, any>, now = new Date()): string {
  const every = String(schedule.every || "hourly");
  if (every === "hourly") {
    const next = new Date(now.getTime());
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return next.toISOString();
  }
  const at = /^(\d{1,2}):(\d{2})$/.exec(String(schedule.at_time || "09:00")) || ["", "9", "0"];
  const targetH = Math.min(23, Math.max(0, Number(at[1])));
  const targetM = Math.min(59, Math.max(0, Number(at[2])));
  const local = cairoNow(now);
  const targetDow = every === "weekly" ? Math.min(6, Math.max(0, Number(schedule.weekday ?? 0))) : null;

  let minutesAhead = (targetH - local.h) * 60 + (targetM - local.mi);
  if (minutesAhead <= 0) minutesAhead += 24 * 60;
  if (targetDow !== null) {
    const daysAhead = (targetDow - local.dow + 7) % 7;
    if (daysAhead > 0) minutesAhead += daysAhead * 24 * 60;
  }
  return new Date(now.getTime() + minutesAhead * 60 * 1000).toISOString();
}

async function executeAndStore(env: any, uid: string, workflowId: string, source: any, input: Record<string, any>) {
  /* مفاتيح المستخدم المحفوظة في صفحة «المفاتيح» بتروح للعُقد كـctx.secrets.
     من غير السطر ده كل عقدة محتاجة مفتاح (فيسبوك/X/تيك توك/يوتيوب…) بتفشل. */
  let secrets: Record<string, string> = {};
  try { secrets = await savedSecrets(env); } catch { secrets = {}; }

  const run = await runWorkflow(source, {
    input, workflowId, registry: REGISTRY, fetchImpl: safeRequest, env: secrets,
    limits: { maxRunMs: 40000 },
  });
  const stored = trimRunForStorage(run);
  let runDocId = "";
  try {
    const created = await createDoc(env, RUNS, {
      user_id: uid,
      workflow_id: workflowId,
      workflow_name: run.workflow_name,
      status: run.status,
      started_at: run.started_at,
      finished_at: run.finished_at,
      duration_ms: run.duration_ms,
      summary: run.summary,
      error: run.error,
      nodes: (stored.nodes || []).map((node: any) => ({
        node_id: node.node_id, name: node.name, type: node.type, status: node.status,
        attempts: node.attempts, duration_ms: node.duration_ms, port: node.port,
        error: node.error || null,
      })),
      notes: stored.notes,
      input: stored.input,
      output: stored.output,
      engine: ENGINE_VERSION,
      trigger: input && input.__scheduled ? "schedule" : "manual",
    });
    runDocId = String(created.id || "");
  } catch (error) {
    run.notes.push({ node_id: "", at: nowISO(), message: "تحذير: سجل التشغيل مش اتكتب في قاعدة البيانات (" + String((error as Error).message).slice(0, 80) + ")." });
  }
  return { run, runDocId };
}

/** بينده من الـcron كل دقيقة: بيشغّل الووركفلوهات اللي ميعادها جه (اتنين كتير في الدقيقة). */
export async function runDueAutomations(env: any): Promise<number> {
  /* الوكيل موقوف من صفحة الصلاحيات؟ مفيش تشغيل مجدول خالص. */
  if (await agentPaused(env)) return 0;
  const now = Date.now();
  let rows: Record<string, any>[] = [];
  /* كنا بنقرا كل الـworkflows كل دقيقة (لحد ٤٠٠ مستند). الأتمتة بتشتغل
     على المفّعل بس أصلًا، فنسأل فايربيس عن المفعّل بدل ما نمسح الكل.
     استعلام على حقل واحد — مش محتاج فهرس مركّب. */
  try { rows = await queryEq(env, WORKFLOWS, "schedule.enabled", true, { limit: 400 }); } catch { return 0; }
  const due = rows.filter((row) => {
    const schedule = row.schedule;
    return schedule && schedule.enabled === true && schedule.next_due_at && Date.parse(String(schedule.next_due_at)) <= now;
  }).slice(0, 2);

  let ran = 0;
  for (const row of due) {
    const id = String(row.id || "");
    if (!id) continue;
    const next = nextDueAt(row.schedule || {}, new Date());
    try {
      await patchDoc(env, WORKFLOWS, id, { schedule: { ...row.schedule, next_due_at: next, last_run_at: nowISO() } });
    } catch { /* لو الحفظ فشل، بنكمّل — التشغيل أهم */ }
    try {
      await executeAndStore(env, String(row.user_id || ""), id, row, { __scheduled: true, at: nowISO() });
      ran += 1;
    } catch { /* تشغيل فاشل مش بيوقف اللي بعده */ }
  }
  return ran;
}

export default async function automationEngine(req: Request, env: any, ctx: AutoCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (!ctx.uid) return fail("sign_in_required", "لازم تسجّل دخولك الأول.", 401);

  const url = new URL(req.url);
  const sub = (url.pathname.replace(/^\/+/, "").split("/")[2] || "").toLowerCase();

  if (req.method === "GET") {
    if (sub === "runs") {
      const rows = await listDocs(env, RUNS, { where: { user_id: ctx.uid }, order: { field: "started_at", desc: true }, limit: 20 });
      return json({ ok: true, runs: rows.map(summarizeRun) });
    }
    if (sub === "list") {
      return json({ ok: true, workflows: await listWorkflows(env, ctx.uid) });
    }
    if (sub && sub !== "ping" && sub !== "types") return fail("method_not_allowed", "استخدم POST للأمر ده.", 405);
    return json({
      ok: true, engine: ENGINE_VERSION, worker: "core", route: "automation",
      limits: DEFAULT_LIMITS, types: uiTypes(),
      node_types: Object.keys(REGISTRY),
      actions: ["types", "ping", "save", "list", "get", "delete", "run", "runs", "run_get", "schedule", "template"],
    });
  }

  if (req.method !== "POST") return fail("method_not_allowed", "الطريقة دي مش مدعومة — استخدم POST.", 405);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail("body_too_big", "الطلب كبير أوي — قلّل حجم الووركفلو.", 413);
  let body: Record<string, any> = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { return fail("bad_json", "الجسم مش JSON صح.", 400); }
  const action = String(body.action || "ping");

  if (action === "ping") {
    return json({ ok: true, engine: ENGINE_VERSION, uid: ctx.uid, node_types: Object.keys(REGISTRY), limits: DEFAULT_LIMITS });
  }

  if (action === "types") return json({ ok: true, types: uiTypes() });

  if (action === "template") return json({ ok: true, workflow: DEMO_WORKFLOW });

  /* ---------- حفظ ---------- */
  if (action === "save") {
    const incoming = body.workflow && typeof body.workflow === "object" ? body.workflow : body;
    const text = JSON.stringify(incoming);
    if (text.length > MAX_WORKFLOW_CHARS) return fail("workflow_too_big", "الووركفلو أكبر من ٢٠٠ كيلو — قسّمه.", 413);

    const wf = normalizeWorkflow(incoming);
    const check = validateWorkflow(wf);
    if (!check.ok) return fail("invalid_workflow", check.errors[0].message, 400, { errors: check.errors });

    const id = docIdOf(String(body.id || wf.id || ("wf_" + Date.now().toString(36))));
    const existing = await getDoc(env, WORKFLOWS, id);
    if (existing && String(existing.user_id) !== ctx.uid) return fail("not_found", "الووركفلو ده مش بتاعك.", 404);

    const row: Record<string, any> = {
      user_id: ctx.uid,
      name: wf.name,
      nodes: wf.nodes,
      edges: wf.edges,
      settings: wf.settings,
      entry: wf.entry,
      node_count: wf.nodes.length,
      updated_at: nowISO(),
    };
    /* بنكتب بمعرّف محدد — createDoc بيولّد معرّف تلقائي، فالقراءة بعدها كانت بترجع 404 */
    if (existing) {
      if (existing.schedule) row.schedule = existing.schedule;
      if (existing.created_at) row.created_at = existing.created_at;
      await putDoc(env, WORKFLOWS, id, { ...row, id });
    } else {
      await putDoc(env, WORKFLOWS, id, { ...row, id, created_at: nowISO() });
    }
    return json({ ok: true, id, workflow: { id, name: wf.name, node_count: wf.nodes.length, updated_at: row.updated_at } }, existing ? 200 : 201);
  }

  /* ---------- قائمة / قراءة / حذف ---------- */
  if (action === "list") {
    return json({ ok: true, workflows: await listWorkflows(env, ctx.uid) });
  }

  if (action === "get") {
    const found = await resolveWorkflow(env, ctx.uid, String(body.id || ""));
    if (!found) return fail("not_found", "الووركفلو مش موجود.", 404);
    return json({ ok: true, workflow: found.row });
  }

  if (action === "delete") {
    const found = await resolveWorkflow(env, ctx.uid, String(body.id || ""));
    if (!found) return fail("not_found", "الووركفلو مش موجود.", 404);
    await deleteDoc(env, WORKFLOWS, found.docId);
    return json({ ok: true, deleted: found.row.id || found.docId });
  }

  /* ---------- تشغيل ---------- */
  if (action === "run") {
    /* زرار الإيقاف الكلي: حالة على السيرفر، مش إعداد في المتصفح. */
    if (await agentPaused(env)) {
      return fail("agent_paused", "الوكيل موقوف من صفحة الصلاحيات — شغّله الأول.", 423);
    }
    let source: any = null;
    let workflowId = "";
    if (body.workflow && typeof body.workflow === "object") {
      source = body.workflow;
      workflowId = String(body.id || source.id || "draft");
    } else {
      const requested = String(body.id || body.workflow_id || "");
      if (!requested) return fail("missing_id", "محتاج معرّف الووركفلو أو الووركفلو نفسه.", 400);
      const found = await resolveWorkflow(env, ctx.uid, requested);
      if (!found) return fail("not_found", "الووركفلو مش موجود.", 404);
      workflowId = found.docId;
      source = found.row;
    }

    const check = validateWorkflow(source);
    if (!check.ok) return fail("invalid_workflow", check.errors[0].message, 400, { errors: check.errors });

    const input = body.input && typeof body.input === "object" ? body.input : {};
    if (JSON.stringify(input).length > 50_000) return fail("input_too_big", "بيانات الدخل أكبر من ٥٠ كيلو.", 413);

    /* القفل المالي: ثابت في الكود — أي إجراء فيه دفع أو استلام فلوس بيقف هنا. */
    const money = moneyLockHit(source, input);
    if (money) {
      return fail("money_approval_required", "الإجراء ده فيه فلوس، فلازم موافقة مستر يوسف قبل التنفيذ. القفل ده ثابت مش إعداد.", 402, { lock: "fixed", reason: money });
    }

    const { run, runDocId } = await executeAndStore(env, ctx.uid, workflowId, source, input);
    return json({ ok: run.status !== "failed", run: uiRun(run), run_id: runDocId || run.id, saved: Boolean(runDocId) });
  }

  /* ---------- سجل التشغيل ---------- */
  if (action === "runs") {
    const limit = Math.max(1, Math.min(Number(body.limit || 20), 50));
    const where: Record<string, unknown> = { user_id: ctx.uid };
    const workflowId = body.id || body.workflow_id;
    if (workflowId) where.workflow_id = docIdOf(String(workflowId));
    const rows = await listDocs(env, RUNS, { where, order: { field: "started_at", desc: true }, limit });
    return json({ ok: true, runs: rows.map(summarizeRun) });
  }

  if (action === "run_get") {
    const id = docIdOf(String(body.run_id || body.id || ""));
    const row = await getDoc(env, RUNS, id);
    if (!row || String(row.user_id) !== ctx.uid) return fail("not_found", "سجل التشغيل مش موجود.", 404);
    return json({ ok: true, run: row });
  }

  /* ---------- جدولة ---------- */
  if (action === "schedule") {
    const found = await resolveWorkflow(env, ctx.uid, String(body.id || ""));
    if (!found) return fail("not_found", "الووركفلو مش موجود.", 404);
    const id = found.docId;
    const row = found.row;

    const enabled = body.enabled !== false;
    const every = ["hourly", "daily", "weekly"].indexOf(String(body.every || "")) > -1 ? String(body.every) : "daily";
    const at_time = /^\d{1,2}:\d{2}$/.test(String(body.at_time || "")) ? String(body.at_time) : "09:00";
    const weekday = Number.isInteger(Number(body.weekday)) ? Math.min(6, Math.max(0, Number(body.weekday))) : 0;

    const schedule = {
      enabled, every, at_time, weekday, timezone: CAIRO,
      next_due_at: enabled ? nextDueAt({ every, at_time, weekday }) : null,
      updated_at: nowISO(),
    };
    await patchDoc(env, WORKFLOWS, id, { schedule });
    return json({ ok: true, schedule });
  }

  return fail("unknown_action", "الأمر «" + action + "» مش معروف.", 400, {
    actions: ["types", "ping", "save", "list", "get", "delete", "run", "runs", "run_get", "schedule", "template"],
  });
}

/* ووركفلو جاهز للتجربة: طلب حقيقي + شرط بيفرّع مسارين */
const DEMO_WORKFLOW = {
  name: "تجربة: طلب + شرط + فرعين",
  nodes: [
    { id: "start", type: "trigger", name: "المُشغِّل", params: { mode: "manual" } },
    { id: "fetch", type: "http", name: "هات IP", params: { method: "GET", url: "https://api.ipify.org?format=json", bodyType: "none" }, retry: { max: 1, backoff_ms: 500 } },
    { id: "is_ok", type: "condition", name: "الطلب نجح؟", params: { combinator: "and", conditions: [{ left: "input.status", op: "eq", right: "200" }] } },
    { id: "good", type: "transform", name: "اختار الـIP", params: { mode: "pick", paths: "json.ip" } },
    { id: "bad", type: "text.template", name: "رسالة فشل", params: { template: "الطلب رجع بحالة {{input.status}}" } },
  ],
  edges: [
    { from: "start", to: "fetch", port: "main" },
    { from: "fetch", to: "is_ok", port: "main" },
    { from: "is_ok", to: "good", port: "true" },
    { from: "is_ok", to: "bad", port: "false" },
  ],
};
