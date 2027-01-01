// المستشار — الفحص المجدول في الخلفية.
// ------------------------------------------------------------------
// بيشتغل من الـcron بتاع worker «core» (كل دقيقة). الـworker بيقرا الصفحات
// من السيرفر مباشرة، فمفيش CORS ولا وسيط، ومواقع .gov.eg بتتقرا عادي.
//
// المعدّل: كل ٦ ساعات لكل بند. التوزيع: كل بند له دقيقة ثابتة في الساعة
// (من بصمة معرّفه) وله إزاحة ساعات، فمش كل البنود بتتفحص في نفس اللحظة.
//
// الكتابة في مجموعات المستشار بس:
//   almostashar_watch  ·  almostashar_alerts  ·  almostashar_push
// مفيش أي لمس لـ watch_reports أو push_subs.

import { listDocs, createDoc, patchDoc, getDoc } from "../_shared/fsquery.ts";
import { queryArrayContains, queryFieldGte } from "../_shared/db.ts";
import { nowISO } from "../_shared/db.ts";
import { sendOne } from "../push/index.ts";
import { safeFetch, stripHtml } from "../_shared/net.ts";

const EVERY_HOURS = 6;
const MAX_PER_RUN = 4;

async function readPage(url: string): Promise<string> {
  const result = await safeFetch(url);
  if (!result.response.ok) throw new Error("HTTP " + result.response.status);
  if (!result.text) throw new Error("empty_or_too_large");
  return stripHtml(result.text);
}

function scopedText(text: string, words: string[]): string {
  if (!words.length) return text;
  const parts = text.split(/(?<=[\.\!\?؟\|])\s+/);
  const hits = parts.filter((part) => {
    const low = part.toLowerCase();
    return words.some((word) => low.includes(word.toLowerCase()));
  });
  return hits.join(" ").slice(0, 30000);
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* دقيقة ثابتة في الساعة لكل بند — عشان التوزيع */
function slotOf(id: string): number {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum = (sum * 31 + id.charCodeAt(i)) % 3600;
  return sum;
}

/* المفاتيح اللي بنخزّنها على المستند: كل دقيقة في اليوم ممكن يكون مستحق فيها.
   slotOf(id) ثابت للـid، فالاستحقاق بيتكرر كل EVERY_HOURS ساعة عند نفس الدقيقة.
   بنخزّنها في حقل واحد (مصفوفة) عشان الفحص يسأل بـarray-contains على حقل واحد
   بدل ما يمسح كل المستندات كل دقيقة. */
const DUE_KEYS = "due_keys";
const STATE_COLL = "almostashar_state";
/* كاش الراية في ذاكرة النسخة — ١٠ دقايق */
const READY_TTL_MS = 10 * 60 * 1000;
const readyCache: { value: boolean | null; at: number } = { value: null, at: 0 };
const READY_DOC = "slots_ready";

function hhmm(hour: number, minute: number): string {
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function dueKeysOf(id: string): string[] {
  const slot = slotOf(id);
  const blocks = 24 / EVERY_HOURS;
  const block = Math.floor(slot / 60) % blocks;
  const minute = slot % 60;
  const keys: string[] = [];
  for (let hour = 0; hour < 24; hour++) {
    if (Math.floor(hour / EVERY_HOURS) === block) keys.push(hhmm(hour, minute));
  }
  return keys;
}

function due(row: Record<string, any>, now: Date): boolean {
  if (row.active === false || row.archived) return false;
  const id = String(row.id || "");
  const slot = slotOf(id);
  const minuteOfHour = now.getUTCMinutes();
  const hourBlock = Math.floor(now.getUTCHours() / EVERY_HOURS);
  if (minuteOfHour !== slot % 60) return false;
  if (hourBlock !== Math.floor(slot / 60) % (24 / EVERY_HOURS)) return false;
  const last = row.checked_at ? Date.parse(String(row.checked_at)) : 0;
  return !last || (now.getTime() - last) > (EVERY_HOURS - 1) * 3600 * 1000;
}

function freshSentences(before: string, after: string): string {
  const oldSet = new Set(String(before || "").split(/(?<=[\.\!\?؟\|])\s+/).map((s) => s.trim()).filter(Boolean));
  const fresh = String(after || "").split(/(?<=[\.\!\?؟\|])\s+/).map((s) => s.trim())
    .filter((s) => s.length > 12 && !oldSet.has(s));
  return (fresh.length ? fresh.join(" ") : after).slice(0, 500);
}

/** بيعدّي على البنود المستحقة ويحدّثها. بيرجّع ملخص. */
export async function runAlmostasharChecks(env: any, max = MAX_PER_RUN): Promise<{ due: number; checked: number; changed: number }> {
  const now = new Date();
  /* كل بند بيتفحص مرة كل ٦ ساعات، فالجرانولارية الدقيقة مش لازمة: بنشتغل
     كل ٥ دقايق بدل كل دقيقة. أقصى تأخير للفحص ٥ دقايق بدل دقيقة، والتكلفة
     بتنزل لخُمسها (الاستعلام الدقيقي كان 1,440 قراءة في اليوم لوحده). */
  if (now.getUTCMinutes() % 5 !== 0) return { due: 0, checked: 0, changed: 0 };
  const current = hhmm(now.getUTCHours(), now.getUTCMinutes());
  let rows: Record<string, any>[] = [];
  /* راية «البذور خلصت» بتتقرا من فايربيس مرة كل ١٠ دقايق بدل كل دقيقة.
     النداء كل دقيقة كان بيكلّف 1,440 قراءة في اليوم لوحده من غير أي فايدة —
     الراية بتتغيّر مرة واحدة في عمر المشروع. لو النسخة دي شايفة قيمة قديمة،
     أسوأ حاجة إنها تروح مسار المسحة الكاملة (صحّ بس أغلى)، أو تفتكر إنها جاهزة
     وهي لسه — وده مش بيحصل لأن القيمة بتتحول من false لـtrue مرة واحدة. */
  let ready = false;
  const cached = readyCache.value;
  const fresh = cached !== null && (Date.now() - Number(readyCache.at || 0)) < READY_TTL_MS;
  if (fresh) {
    ready = cached === true;
  } else {
    try {
      const flag = await getDoc(env, STATE_COLL, READY_DOC);
      ready = !!(flag && flag.ready === true);
      readyCache.value = ready;
      readyCache.at = Date.now();
    } catch { ready = false; }
  }

  if (ready) {
    /* المسار الرخيص: المستندات المستحقة في الدقيقة دي بس (array-contains على حقل واحد).
       مرة كل ساعة بنعمل مسحة كاملة عشان نلتقط أي مستند جديد لسه من غير مفاتيح
       ونكتب له مفاتيحه — كده أي إضافة جديدة بتتصحّح لوحدها. */
    if (now.getUTCMinutes() === 0) {
      rows = await listDocs(env, "almostashar_watch", { max: 500 });
      let fixed = 0;
      for (const row of rows) {
        if (row && Array.isArray(row[DUE_KEYS])) continue;
        const id = String(row && row.id || "");
        if (!id || fixed >= 25) continue;
        try { await patchDoc(env, "almostashar_watch", id, { [DUE_KEYS]: dueKeysOf(id) }); fixed++; } catch { /* مش حرج */ }
      }
    } else {
      rows = await queryArrayContains(env, "almostashar_watch", DUE_KEYS, current, { limit: 100 });
    }
  } else {
    /* قبل ما البذور تكتمل: مسحة كاملة + نكتب المفاتيح الناقصة على دفعات صغيرة،
       ولما المسحة تخلص من غير ولا مستند ناقص بنعلّم إننا جاهزين. */
    rows = await listDocs(env, "almostashar_watch", { max: 500 });
    let fixed = 0;
    let missing = 0;
    for (const row of rows) {
      if (!row) continue;
      const id = String(row.id || "");
      if (!id) continue;
      if (Array.isArray(row[DUE_KEYS])) continue;
      missing++;
      if (fixed >= 25) continue;
      try { await patchDoc(env, "almostashar_watch", id, { [DUE_KEYS]: dueKeysOf(id) }); fixed++; } catch { /* مش حرج */ }
    }
    if (!missing) {
      try { await patchDoc(env, STATE_COLL, READY_DOC, { ready: true, at: nowISO() }); readyCache.value = true; readyCache.at = Date.now(); } catch { /* نحاول تاني */ }
    }
  }

  if (!rows.length) return { due: 0, checked: 0, changed: 0 };
  const dueRows = rows.filter((row) => due(row, now)).slice(0, max);
  let checked = 0;
  let changed = 0;

  for (const row of dueRows) {
    const id = String(row.id || "");
    const url = String(row.url || "");
    if (!id || !/^https?:\/\//i.test(url)) continue;
    checked++;
    try {
      const words = String(row.words || "").split(/[,،]/).map((w) => w.trim()).filter(Boolean);
      const full = await readPage(url);
      const scoped = scopedText(full, words);
      const target = scoped.length > 40 ? scoped : full;
      const hash = await sha256Hex(target);

      if (!row.hash) {
        await patchDoc(env, "almostashar_watch", id, { hash, snapshot: target.slice(0, 20000), checked_at: nowISO(), state: "stable", size: target.length });
        continue;
      }
      if (row.hash === hash) {
        await patchDoc(env, "almostashar_watch", id, { checked_at: nowISO(), state: "stable" });
        continue;
      }

      const delta = freshSentences(String(row.snapshot || ""), target);
      const body = "اتغيّر في الصفحة. أحدث جزء:\n" + (delta || "(الصفحة اتغيّرت من غير نص جديد واضح)");
      const stamp = nowISO();
      await patchDoc(env, "almostashar_watch", id, {
        hash, snapshot: target.slice(0, 20000), checked_at: stamp, changed_at: stamp, state: "changed", size: target.length,
      });
      await createDoc(env, "almostashar_alerts", {
        item_id: id,
        title: String(row.title || "بند"),
        kind: String(row.kind || "gov"),
        url,
        body: body.slice(0, 1200),
        created_at: stamp,
        read: false,
        user_id: String(env.OWNER_APP_UID || ""),
      });
      changed++;
    } catch (error) {
      try { await patchDoc(env, "almostashar_watch", id, { checked_at: nowISO(), state: "fail" }); } catch { /* الفحص مش حرج */ }
    }
  }
  return { due: dueRows.length, checked, changed };
}

/** بيبعت إشعار لكل تنبيه جديد لسه ما اتبعتش، من مجموعة اشتراك المستشار. */
export async function sendAlmostasharPushes(env: any): Promise<{ sent: number; failed: number; subs: number }> {
  if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) return { sent: 0, failed: 0, subs: 0 };
  /* بوابة رخيصة الأول: فيه تنبيهات جديدة في آخر ٢٤ ساعة أصلًا؟
     قبل كده كنا بنقرا كل الاشتراكات (٢٠٠) وكل التنبيهات (٢٠٠) كل ٥ دقايق
     = لحد ٤٠٠ قراءة × ٢٨٨ دورة في اليوم، حتى لو مفيش أي تنبيه جديد. */
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  let fresh: Record<string, any>[] = [];
  try { fresh = await queryFieldGte(env, "almostashar_alerts", "created_at", since, { limit: 5 }); }
  catch { fresh = [{ __fallback: true }]; }
  if (!fresh.length) return { sent: 0, failed: 0, subs: 0 };
  const alerts = fresh
    .filter((row) => !row.pushed)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .slice(0, 5);
  if (!alerts.length) return { sent: 0, failed: 0, subs: 0 };
  const subs = await listDocs(env, "almostashar_push", { max: 200 });
  if (!subs.length) return { sent: 0, failed: 0, subs: 0 };

  let sent = 0;
  let failed = 0;
  for (const alert of alerts) {
    for (const sub of subs) {
      const report = { title: "المستشار — " + String(alert.title || ""), body: String(alert.body || "").replace(/\s+/g, " ").slice(0, 160), id: String(alert.id || "") };
      try {
        const outcome = await sendOne(env, sub, report);
        if (outcome.ok) sent++; else failed++;
      } catch { failed++; }
    }
    try { await patchDoc(env, "almostashar_alerts", String(alert.id), { pushed: true }); } catch { /* السجل مش حرج */ }
  }
  return { sent, failed, subs: subs.length };
}
