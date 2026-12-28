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

import { listDocs, createDoc, patchDoc } from "../_shared/fsquery.ts";
import { nowISO } from "../_shared/db.ts";
import { sendOne } from "../push/index.ts";

const EVERY_HOURS = 6;
const MAX_BYTES = 900_000;
const FETCH_TIMEOUT_MS = 15000;
const MAX_PER_RUN = 4;

function stripHtml(html: string): string {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function readPage(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "almostashar-monitor/1.0 (+dashboard)",
        "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
        "Accept-Language": "ar,en;q=0.8",
      },
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const length = Number(response.headers.get("content-length") || 0);
    if (length > MAX_BYTES) throw new Error("too_big");
    const raw = (await response.text()).slice(0, MAX_BYTES);
    return stripHtml(raw);
  } finally {
    clearTimeout(timer);
  }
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
  const rows = await listDocs(env, "almostashar_watch", { max: 500 });
  if (!rows.length) return { due: 0, checked: 0, changed: 0 };
  const now = new Date();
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
  const subs = await listDocs(env, "almostashar_push", { max: 200 });
  if (!subs.length) return { sent: 0, failed: 0, subs: 0 };
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const alerts = (await listDocs(env, "almostashar_alerts", { max: 200 }))
    .filter((row) => String(row.created_at || "") >= since && !row.pushed)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .slice(0, 5);
  if (!alerts.length) return { sent: 0, failed: 0, subs: subs.length };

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
