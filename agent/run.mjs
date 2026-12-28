#!/usr/bin/env node
/* ============================================================
   متقاعد (٢٨/١٢/٢٠٢٦) — الملف ده مش بيتنفذ تلقائيًا.
   الجدولة في .github/workflows/agent-run.yml اتعطلت، والمنصة بقت على Firestore.
   البديل: تاب 🧠 الأوركستراتور في /agent/ وصفحة /commands/.
   الكود متساب زي ما هو للرجوع، ومش بيشتغل من نفسه.
   ============================================================ */
/* ============================================================
   إيجنت مستر يوسف — مشغّل الإيجنت (سيرفر)
   ------------------------------------------------------------
   ده المسار الوحيد اللي الإيجنت بيشتغل منه. كل أمر بيعدّي على:
     ١) حساب الإيجنت على المنصة (Supabase) — جلسة خاصة بيه، مش جلسة المستخدم.
     ٢) زرار الإيقاف (agent_switch) — لو مقفول، الأمر بيترفض وبيتسجل.
     ٣) مراجعة قبل أي حفظ (review) — والنتيجة بتتسجل في اللوحة.
   الاستخدام:
     node agent/run.mjs --command "status"
     node agent/run.mjs --queue            (بينفّذ أوامر الطابور)
   ============================================================ */
import { createHash } from "node:crypto";

const SB_URL = (process.env.SB_URL || "https://jbmhwoxrvcokvsaerlla.supabase.co").replace(/\/+$/, "");
const SB_KEY = process.env.SB_KEY || "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
const EMAIL = process.env.AGENT_EMAIL || "";
const PASS = process.env.AGENT_PASSWORD || "";
const PAT = process.env.AGENT_PAT || "";
// مفيش مستودع افتراضي: لو APP_REPO مش متظبط، الإيجنت بيرفض أي قراءة أو كتابة
// بدل ما يقع على مستودع تاني بالغلط (حصلت مرة وكتبت في مستودع نور الإسلام).
const APP = String(process.env.APP_REPO || "").trim();
const CORE = process.env.CORE_REPO || "yy01035336255-svg/core";
const NO_APP = () => ({ ok: false, note: "APP_REPO مش متظبط — الإيجنت مش هيقرأ ولا يكتب في أي مستودع. ظبط APP_REPO في agent-run.yml (المتوقع: yy01035336255-svg/core)" });

let TOKEN = "";

const out = (line) => console.log(line);

/* ---------- سوبابيز: حساب الإيجنت ---------- */

async function signIn() {
  if (!EMAIL || !PASS) throw new Error("مفيش بيانات حساب الإيجنت (AGENT_EMAIL / AGENT_PASSWORD)");
  const response = await fetch(SB_URL + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASS }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.access_token) {
    throw new Error("دخول حساب الإيجنت فشل: " + (data && (data.error_description || data.msg) || response.status));
  }
  TOKEN = data.access_token;
  return data.user;
}

async function sb(path, options = {}) {
  const response = await fetch(SB_URL + "/rest/v1" + path, {
    method: options.method || "GET",
    headers: {
      apikey: SB_KEY,
      Authorization: "Bearer " + TOKEN,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (error) { data = text; }
  return { ok: response.ok, status: response.status, data };
}

async function log(tool, ok, note, ms = 0, source = "agent") {
  const clean = String(note == null ? "" : note).slice(0, 400);
  const result = await sb("/agent_logs", {
    method: "POST",
    prefer: "return=minimal",
    body: [{ tool: String(tool).slice(0, 60), ok: !!ok, note: clean, ms: Number(ms) || 0, source }],
  });
  out((ok ? "OK   " : "FAIL ") + tool + " — " + clean);
  return result.ok;
}

/* ---------- زرار الإيقاف ---------- */

async function switchState() {
  const result = await sb("/agent_switch?id=eq.main&select=enabled,updated_at,paused_until");
  if (!result.ok || !Array.isArray(result.data) || !result.data.length) {
    // لو الزرار نفسه مش مقروء، الإيجنت بيقف — الأمان قبل الشغل
    return { enabled: false, reason: "زرار الإيقاف مش مقروء (" + result.status + ")" };
  }
  const row = result.data[0];
  const until = row.paused_until ? new Date(row.paused_until) : null;
  const paused = !!(until && until.getTime() > Date.now());
  const left = paused ? Math.ceil((until.getTime() - Date.now()) / 60000) : 0;
  return {
    enabled: row.enabled === true && !paused,
    at: row.updated_at,
    pausedUntil: row.paused_until || null,
    reason: paused ? "موقوف لحد " + until.toISOString().slice(0, 16).replace("T", " ") + " (فاضل " + left + " دقيقة)" : "",
  };
}

/* ---------- جيت هاب ---------- */

async function gh(path, options = {}) {
  if (!PAT) throw new Error("مفيش مفتاح الإيجنت (AGENT_PAT)");
  const response = await fetch("https://api.github.com" + path, {
    method: options.method || "GET",
    headers: {
      Authorization: "Bearer " + PAT,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "core-agent",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (error) { data = { raw: text.slice(0, 300) }; }
  return { ok: response.ok, status: response.status, data };
}

async function ghFile(path, ref = "main") {
  const result = await gh("/repos/" + APP + "/contents/" + encodeURI(path) + "?ref=" + ref);
  if (!result.ok) return null;
  const content = Buffer.from(String(result.data.content || ""), "base64").toString("utf8");
  return { sha: result.data.sha, size: result.data.size, content };
}

/* ---------- المراجعة قبل الحفظ ---------- */

const ALLOWED = [".dart", ".yaml", ".yml", ".md", ".json", ".xml", ".kt", ".gradle", ".properties", ".html", ".css", ".js", ".txt"];
const SECRETS = [/ghp_[A-Za-z0-9]{20,}/, /sk-[A-Za-z0-9]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, new RegExp("service" + "_role")];

function review(path, content, previous) {
  const reasons = [];
  const clean = String(content || "");
  if (!clean.trim()) reasons.push("المحتوى فاضي");
  if (clean.length > 900000) reasons.push("المحتوى أكبر من ٩٠٠ كيلو");
  if (path.startsWith("/") || path.includes("..")) reasons.push("مسار غير مسموح");
  if (!ALLOWED.some((ext) => path.toLowerCase().endsWith(ext))) reasons.push("نوع الملف مش في القائمة المسموحة");
  if (/^\.git\//.test(path)) reasons.push("ممنوع لمس .git");
  SECRETS.forEach((re) => { if (re.test(clean)) reasons.push("فيه حاجة شكلها مفتاح سرّي"); });
  if (previous && previous.content === clean) reasons.push("مفيش أي تغيير عن النسخة الحالية");
  const diff = previous ? clean.length - previous.content.length : clean.length;
  return {
    ok: reasons.length === 0,
    reasons,
    path,
    size: clean.length,
    delta: diff,
    sha: createHash("sha256").update(clean).digest("hex").slice(0, 12),
    at: new Date().toISOString(),
  };
}

/* ---------- الأوامر ---------- */

async function cmdStatus() {
  if (!APP) return NO_APP();
  const repo = await gh("/repos/" + APP);
  const runs = await gh("/repos/" + APP + "/actions/runs?per_page=1");
  const rel = await gh("/repos/" + APP + "/releases/latest");
  const run = (runs.data && runs.data.workflow_runs && runs.data.workflow_runs[0]) || null;
  const asset = (rel.data && rel.data.assets && rel.data.assets[0]) || null;
  const parts = [
    "المستودع: " + (repo.ok ? (repo.data.private ? "خاص" : "عام") + " · " + repo.data.default_branch : "مش مقروء"),
    run ? "آخر بناء: " + run.name + " — " + run.status + (run.conclusion ? "/" + run.conclusion : "") : "مفيش بناء",
    asset ? "آخر APK: " + asset.name + " (" + Math.round(asset.size / 1048576) + " ميجا)" : "مفيش APK منشور",
  ];
  return { ok: true, note: parts.join(" · "), data: { run: run && run.html_url, apk: asset && asset.browser_download_url } };
}

async function cmdList(path) {
  if (!APP) return NO_APP();
  const target = String(path || "").replace(/^\/+/, "");
  const result = await gh("/repos/" + APP + "/contents/" + encodeURI(target));
  if (!result.ok) return { ok: false, note: "المسار مش موجود (" + result.status + ")" };
  const items = (Array.isArray(result.data) ? result.data : []).map((i) => (i.type === "dir" ? i.name + "/" : i.name));
  return { ok: true, note: target + ": " + items.slice(0, 20).join(" · ") + (items.length > 20 ? " … (" + items.length + ")" : ""), data: items };
}

async function cmdRead(path) {
  if (!APP) return NO_APP();
  const file = await ghFile(String(path || ""));
  if (!file) return { ok: false, note: "الملف مش موجود: " + path };
  return { ok: true, note: path + " · " + file.size + " بايت · " + file.sha.slice(0, 7) + " · " + file.content.slice(0, 180).replace(/\s+/g, " "), data: file };
}

async function cmdWrite(path, base64, message) {
  if (!APP) return NO_APP();
  const target = String(path || "").replace(/^\/+/, "");
  if (!target) return { ok: false, note: "مفيش مسار" };
  const content = Buffer.from(String(base64 || ""), "base64").toString("utf8");
  const previous = await ghFile(target);
  const verdict = review(target, content, previous);
  // القواعد الأول (حاجز أمان)، وبعدها رأي الموديل لو متظبط
  let modelVerdict = { ok: null, note: "القواعد رفضت — الموديل ماتسألش" };
  if (verdict.ok) modelVerdict = await askModel(target, content, previous);
  const passed = verdict.ok && modelVerdict.ok !== false;
  const reviewNote = (verdict.ok ? "القواعد عدّت" : "القواعد رفضت: " + verdict.reasons.join("، ")) +
    " · الموديل: " + (modelVerdict.ok === null ? modelVerdict.note : (modelVerdict.ok ? "موافق — " : "رافض — ") + modelVerdict.note);
  await log("review", passed, reviewNote + " · " + target + " · " + verdict.size + " بايت", 0);
  if (!passed) return { ok: false, note: "اترفض قبل الحفظ — " + (verdict.ok ? "الموديل رفض: " + modelVerdict.note : verdict.reasons.join("، ")) };
  const body = {
    message: (message || ("agent: تحديث " + target)) + " [skip ci]",
    content: Buffer.from(content, "utf8").toString("base64"),
    branch: "main",
  };
  if (previous) body.sha = previous.sha;
  const result = await gh("/repos/" + APP + "/contents/" + encodeURI(target), { method: "PUT", body });
  if (!result.ok) return { ok: false, note: "الرفع فشل (" + result.status + "): " + JSON.stringify(result.data).slice(0, 160) };
  const sha = (result.data && result.data.commit && result.data.commit.sha) || "";
  return { ok: true, note: "اتحفظ بعد المراجعة · commit " + sha.slice(0, 7), data: { commit: sha, url: result.data && result.data.commit && result.data.commit.html_url } };
}

/* الأسرار: بتتحفظ في agent_secret بس (RLS) — عمرها ما بتتكتب في المتصفح */
async function cmdSecret(action, name, base64) {
  const clean = String(name || "").trim();
  if (!clean) return { ok: false, note: "اكتب اسم السر" };
  if (action === "del" || action === "delete") {
    const result = await sb("/agent_secret?name=eq." + encodeURIComponent(clean), { method: "DELETE", prefer: "return=minimal" });
    return result.ok ? { ok: true, note: "اتشال من agent_secret: " + clean } : { ok: false, note: "فشل الحذف (" + result.status + ")" };
  }
  if (action !== "set") return { ok: false, note: "الأمر: secret set|del <الاسم> [base64]" };
  const value = Buffer.from(String(base64 || ""), "base64").toString("utf8");
  if (!value.trim()) return { ok: false, note: "القيمة فاضية" };
  const result = await sb("/agent_secret?on_conflict=name", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: [{ name: clean, value }],
  });
  return result.ok
    ? { ok: true, note: "اتحفظ في agent_secret: " + clean + " (" + value.length + " حرف)" }
    : { ok: false, note: "فشل الحفظ (" + result.status + ")" };
}

/* تعديل جراحي: بتدور على نص قديم مرة واحدة بس وتبدله — مفيد للملفات الكبيرة */
async function cmdPatch(path, oldB64, newB64) {
  if (!APP) return NO_APP();
  const target = String(path || "").replace(/^\/+/, "");
  const before = Buffer.from(String(oldB64 || ""), "base64").toString("utf8");
  const after = Buffer.from(String(newB64 || ""), "base64").toString("utf8");
  if (!before) return { ok: false, note: "لازم النص القديم" };
  const file = await ghFile(target);
  if (!file) return { ok: false, note: "الملف مش موجود: " + target };
  const hits = file.content.split(before).length - 1;
  if (hits !== 1) return { ok: false, note: "النص القديم اتلقى " + hits + " مرة — لازم مرة واحدة بالظبط" };
  const next = file.content.replace(before, after);
  return cmdWrite(target, Buffer.from(next, "utf8").toString("base64"), "agent: patch " + target);
}

async function cmdBuild() {
  const dispatch = await gh("/repos/" + CORE + "/actions/workflows/noor-build.yml/dispatches", {
    method: "POST",
    body: { ref: "main", inputs: { reason: "طلب من الإيجنت" } },
  });
  if (!dispatch.ok) return { ok: false, note: "طلب البناء مرفوض (" + dispatch.status + ")" };
  return { ok: true, note: "طلب البناء اتبعت — بيتنفّذ على مستودع المنصة (عام) وبيحط الـAPK في المستودع الخاص" };
}

async function cmdApk() {
  const rel = await gh("/repos/" + APP + "/releases/latest");
  if (!rel.ok) return { ok: false, note: "مفيش إصدار منشور (" + rel.status + ")" };
  const asset = (rel.data.assets || [])[0];
  if (!asset) return { ok: false, note: "الإصدار " + rel.data.tag_name + " مفيهوش ملف" };
  return { ok: true, note: "APK: " + asset.name + " · " + Math.round(asset.size / 1048576) + " ميجا · " + asset.created_at, data: { url: asset.browser_download_url, tag: rel.data.tag_name } };
}



/* ---------- مراجعة بموديل حقيقي (والقواعد حاجز أمان تحته) ---------- */

async function modelSettings() {
  const result = await sb("/agent_secret?select=name,value&name=in.(model_url,model_key,model_name)");
  const rows = Array.isArray(result.data) ? result.data : [];
  const map = {};
  rows.forEach((row) => { map[row.name] = row.value; });
  return {
    url: map.model_url || "https://api.groq.com/openai/v1/chat/completions",
    key: map.model_key || "",
    model: map.model_name || "llama-3.3-70b-versatile",
  };
}

async function askModel(path, content, previous) {
  const cfg = await modelSettings();
  if (!cfg.key) return { ok: null, note: "موديل مش متظبط (مفيش مفتاح مراجعة) — المراجعة بالقواعد بس" };
  const before = previous ? previous.content : "";
  const diff = "--- قبل\n" + before.slice(0, 1200) + "\n+++ بعد\n" + content.slice(0, 2000);
  const prompt = "راجع التغيير ده في الملف " + path + " في تطبيق فلاتر إسلامي. " +
    "قول رأيك بصراحة: هل التغيير سليم ومفيهوش خطر (كود ضار، حذف بيانات، أسرار، كسر للتطبيق)؟ " +
    "رد بـ JSON بس بالشكل: {\"ok\": true/false, \"reason\": \"سطر واحد بالعربي\"}";
  const timer = new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), 20000));
  try {
    const response = await Promise.race([
      fetch(cfg.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
        body: JSON.stringify({ model: cfg.model, temperature: 0, messages: [{ role: "user", content: prompt + "\n\n" + diff }] }),
      }),
      timer,
    ]);
    if (response && response.timeout) return { ok: null, note: "الموديل اتأخر — المراجعة بالقواعد بس" };
    if (!response.ok) return { ok: null, note: "الموديل رفض الطلب (HTTP " + response.status + ") — المراجعة بالقواعد بس" };
    const data = await response.json();
    const text = ((((data.choices || [])[0] || {}).message || {}).content || "").trim();
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return { ok: null, note: "رد الموديل مش مفهوم — المراجعة بالقواعد بس" };
    const verdict = JSON.parse(match[0]);
    return { ok: verdict.ok === true, note: String(verdict.reason || "").slice(0, 200), model: cfg.model };
  } catch (error) {
    return { ok: null, note: "الموديل مش رادّ (" + (error && error.message ? error.message : error) + ") — المراجعة بالقواعد بس" };
  }
}

/* ---------- إشعار المستخدم ---------- */

const OWNER = process.env.OWNER_UID || "239d4a93-00e1-4363-b561-aac117eab53d";

async function notify(results) {
  if (!results.length) return false;
  const okCount = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).map((r) => r.command);
  const lines = results.slice(0, 6).map((r) => (r.ok ? "✓ " : "✗ ") + r.command);
  const body = "دفعة من " + results.length + " أمر — " + okCount + " تم" +
    (failed.length ? " · فشل: " + failed.join(", ") : "") + " · " + lines.join(" · ");
  const result = await sb("/watch_reports", {
    method: "POST",
    prefer: "return=minimal",
    body: [{ user_id: OWNER, title: "الإيجنت خلّص " + results.length + " أمر", kind: "agent", body: body.slice(0, 300) }],
  });
  out((result.ok ? "OK   " : "FAIL ") + "notify — " + body.slice(0, 120));
  return result.ok;
}


/* ---------- إلغاء أي run شغال لما الزرار يتقفل ---------- */

async function cancelRunning() {
  const list = await gh("/repos/" + CORE + "/actions/runs?status=in_progress&per_page=20");
  const runs = (list.data && list.data.workflow_runs) || [];
  const mine = String(process.env.GITHUB_RUN_ID || "");
  const cancelled = [];
  for (const run of runs) {
    if (String(run.id) === mine) continue;
    if (run.name !== "noor-build" && run.name !== "agent-run") continue;
    const result = await gh("/repos/" + CORE + "/actions/runs/" + run.id + "/cancel", { method: "POST" });
    cancelled.push(run.name + "#" + run.id + (result.ok ? " ✓" : " ✗"));
  }
  return cancelled;
}

/* ---------- التنفيذ ---------- */

/* مهلة لكل أمر: لو الأداة علّقت، الأمر بيفشل ويتسجل بدل ما يوقف الطابور كله */
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve({ ok: false, note: "عدّت المهلة (" + Math.round(ms / 1000) + " ثانية)" }), ms)),
  ]);
}

function parse(text) {
  const clean = String(text || "").trim();
  const [head, ...rest] = clean.split(/\s+/);
  const command = (head || "").toLowerCase();
  if (command === "write") {
    // write <path> <base64> [رسالة]
    return { command, path: rest[0], base64: rest[1], message: rest.slice(2).join(" ") };
  }
  if (command === "patch") {
    // patch <path> <old_base64> <new_base64>
    return { command, path: rest[0], oldB64: rest[1], newB64: rest[2] };
  }
  if (command === "secret") {
    // secret set|del <name> [base64]
    return { command, action: (rest[0] || "").toLowerCase(), name: rest[1], base64: rest[2] };
  }
  return { command, arg: rest.join(" ") };
}

async function execute(text) {
  const started = Date.now();
  const parsed = parse(text);
  let result;
  try {
    if (parsed.command === "status") result = await cmdStatus();
    else if (parsed.command === "list") result = await cmdList(parsed.arg);
    else if (parsed.command === "read") result = await cmdRead(parsed.arg);
    else if (parsed.command === "write") result = await cmdWrite(parsed.path, parsed.base64, parsed.message);
    else if (parsed.command === "secret") result = await cmdSecret(parsed.action, parsed.name, parsed.base64);
    else if (parsed.command === "patch") result = await cmdPatch(parsed.path, parsed.oldB64, parsed.newB64);
    else if (parsed.command === "build") result = await cmdBuild();
    else if (parsed.command === "apk") result = await cmdApk();
    else result = { ok: false, note: "أمر غير معروف: " + parsed.command };
  } catch (error) {
    result = { ok: false, note: "خطأ: " + (error && error.message ? error.message : error) };
  }
  const ms = Date.now() - started;
  await log(parsed.command || "unknown", result.ok, ((parsed.command === "secret" ? (parsed.action + " " + (parsed.name || "")) : (parsed.arg || parsed.path)) || "") + " · " + result.note, ms);
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const commandIndex = args.indexOf("--command");
  const single = commandIndex >= 0 ? args[commandIndex + 1] : "";
  const useQueue = args.includes("--queue");

  const user = await signIn();
  out("حساب الإيجنت: " + user.email + " (" + user.id + ")");

  // ١) الزرار الأول: لو مقفول، بنلغي أي run شغال وبنرفض أي أمر
  const gate = await switchState();
  if (!gate.enabled) {
    let waiting = [];
    if (useQueue && !single) {
      const pending = await sb("/agent_queue?status=eq.queued&order=id.asc&limit=5&select=id,command,note");
      waiting = Array.isArray(pending.data) ? pending.data : [];
    }
    const killed = await cancelRunning();
    if (killed.length) out("اتلغى: " + killed.join(" · "));
    if (single || waiting.length || killed.length) {
      const what = single || waiting.map(function (row) { return row.command; }).join(" | ");
      await log("blocked", false, "الإيجنت مقفول — الأمر اترفض: " + String(what).slice(0, 120) +
        (killed.length ? " · ألغيت " + killed.join("، ") : "") + (gate.reason ? " (" + gate.reason + ")" : ""), 0);
      for (const row of waiting) {
        await sb("/agent_queue?id=eq." + row.id, { method: "PATCH", prefer: "return=minimal", body: { status: "rejected", note: "الإيجنت مقفول" } });
      }
      process.exit(3);
    }
    out("مقفول — مفيش شغل في الطابور.");
    process.exit(0);
  }

  // ٢) أمر واحد
  if (single) {
    const result = await execute(single);
    await notify([{ command: single.split(/\s+/)[0], ok: result.ok }]);
    process.exit(result.ok ? 0 : 1);
  }

  // ٣) الطابور
  if (!useQueue) { out("مفيش أمر. استخدم --command أو --queue"); process.exit(0); }

  const pending = await sb("/agent_queue?status=eq.queued&order=id.asc&limit=5&select=id,command,note");
  const rows = Array.isArray(pending.data) ? pending.data : [];
  if (!rows.length) { out("الطابور فاضي"); return; }

  const done = [];
  for (const row of rows) {
    const again = await switchState();
    if (!again.enabled) {
      await log("blocked", false, "الإيجنت مقفول — الأمر اترفض: " + String(row.command).slice(0, 100), 0);
      await sb("/agent_queue?id=eq." + row.id, { method: "PATCH", prefer: "return=minimal", body: { status: "rejected", note: "الإيجنت مقفول" } });
      done.push({ command: row.command, ok: false });
      continue;
    }
    await sb("/agent_queue?id=eq." + row.id, { method: "PATCH", prefer: "return=minimal", body: { status: "running" } });
    // كل أمر له مهلة، ولو فشل بيتعاد لوحده (مرتين كحد أقصى) — وكل محاولة بتتسجل
    const result = await withTimeout(execute(row.command), 90000);
    const attempt = Number((String(row.note || "").match(/محاولة\s*(\d+)/) || [])[1] || 0) + 1;
    const retry = !result.ok && attempt < 3;
    await sb("/agent_queue?id=eq." + row.id, {
      method: "PATCH",
      prefer: "return=minimal",
      body: {
        status: result.ok ? "done" : (retry ? "queued" : "failed"),
        note: "محاولة " + attempt + " · " + String(result.note || "").slice(0, 260),
      },
    });
    if (retry) {
      await log("retry", false, "الأمر هيتعاد (محاولة " + (attempt + 1) + "): " + String(row.command).slice(0, 80), 0);
    }
    done.push({ command: row.command, ok: result.ok });
  }
  await notify(done);
}

main().catch(async (error) => {
  out("فشل: " + (error && error.message ? error.message : error));
  try { await log("error", false, String(error && error.message || error).slice(0, 300)); } catch (e) {}
  process.exit(1);
});
