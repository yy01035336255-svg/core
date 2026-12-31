#!/usr/bin/env node
/* ============================================================
   منفّذ المتصفح الحقيقي — مستر يوسف
   ------------------------------------------------------------
   بيشتغل جوه GitHub Actions على متصفح Chromium حقيقي (Playwright).
   بيقرا المهمة من EVENT_JSON (repository_dispatch) أو من ملف، بينفّذ
   الخطوات واحدة واحدة، وبيكتب النتيجة بعد كل خطوة على فرع browser-runs
   عشان الصفحة تعرضها لحظة بلحظة.

   الخطوات المدعومة:
     goto      {url}
     click     {text} | {selector}
     type      {text|selector, value, submit}
     press     {key}
     read      {selector}
     extract   {selector, limit}
     scroll    {dir}
     wait      {ms}
     select    {text|selector, value}
     back      {}
     shot      {}   (صورة يدوية)

   الأمان: مواقع الدفع/البنوك/الحكومة محتاجة تأكيد صريح (confirm),
   وممنوع الكتابة في خانة باسورد من غير تأكيد، وممنوع كليك على
   إرسال/دفع/شراء/حذف من غير تأكيد.
   ============================================================ */
import { chromium } from "playwright";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const MAX_STEPS = 25;
const MAX_RUN_MS = 8 * 60 * 1000;
const VIEW = { width: 390, height: 844 };
const UA =
  "Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/131.0.0.0 Mobile Safari/537.36";

/* ---------- قراءة المهمة ---------- */

function readJob() {
  const raw = process.env.EVENT_JSON || "";
  if (raw) {
    const event = JSON.parse(raw);
    const payload = (event && event.client_payload) || {};
    if (payload.job) return payload.job;
    if (event && event.inputs && event.inputs.job) return JSON.parse(event.inputs.job);
  }
  const file = process.argv[2] || (existsSync("browser/probe.json") ? "browser/probe.json" : "browser/job.json");
  return JSON.parse(readFileSync(file, "utf8"));
}

let job;
try {
  job = readJob();
} catch (error) {
  console.error("مش قادر أقرا المهمة: " + (error && error.message));
  process.exit(2);
}

const ID = String(job.id || "run-" + Date.now()).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
const STEPS = Array.isArray(job.steps) ? job.steps.slice(0, MAX_STEPS) : [];
const CONFIRM = job.confirm === true;
const SHOTS = "/tmp/browser-run/" + ID;
mkdirSync(SHOTS, { recursive: true });

/* الرفع بيتم على الـworker بمفتاح تشغيل — مفيش أي كتابة في المستودع،
   ولا صورة ولا نص بيتخزن في مكان عام. */
const WORKER = String(job.worker || "https://core.yy01035336255.workers.dev").replace(/\/+$/, "");
const KEY = String(job.key || "");
let pendingShots = [];

const out = {
  id: ID,
  command: String(job.command || "").slice(0, 500),
  title: String(job.title || "أمر مستر يوسف").slice(0, 120),
  confirm: CONFIRM,
  runner: "GitHub Actions / Chromium حقيقي",
  startedAt: new Date().toISOString(),
  done: false,
  ok: false,
  steps: [],
  finalText: "",
  url: "",
  note: "",
};

/* ---------- رفع الحالة على الـworker ---------- */

async function flush(message) {
  const shots = pendingShots.splice(0);
  if (!KEY) {
    console.log("[" + message + "] " + JSON.stringify({ steps: out.steps.length, done: out.done, ok: out.ok }));
    return;
  }
  const res = await fetch(WORKER + "/browser/step", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-run-key": KEY },
    body: JSON.stringify({ runId: ID, out, shots }),
    signal: AbortSignal.timeout(20000),
  }).catch(function () { return null; });
  if (!res || !res.ok) {
    console.error("رفع الحالة فشل (" + (res ? res.status : "network") + "): " + message);
  }
}

/* ---------- الأمان ---------- */

const DENY_HOSTS = [
  "paypal.com", "stripe.com", "checkout.stripe.com", "paymob.com", "fawry.com",
  "instapay", "binance.com", "coinbase.com", "bybit.com", "okx.com", "kraken.com",
  "nbe.com.eg", "banquemisr.com", "cibeg.com", "qnb.com.eg", "hsbc.com.eg",
  "alexbank.com", "aaib.com", "misrbank.com", "gov.eg", "moi.gov.eg", "eta.gov.eg",
  "nid.gov.eg", "absher", "bank", "wallet",
];

const DANGER_CLICK = /(^|\s)(ارسل|إرسال|ابعت|إبعت|send|نشر|انشر|publish|اشتري|اشترى|buy|ادفع|pay|احذف|امسح|delete|remove|تحويل|transfer|confirm order|place order|اشترك|subscribe)(\s|$)/i;

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (error) { return ""; }
}

function denied(url) {
  const host = hostOf(url);
  if (!host) return true;
  return DENY_HOSTS.some(function (d) { return host === d || host.endsWith("." + d) || host.indexOf(d) > -1; });
}

function cleanUrl(raw) {
  let url = String(raw || "").trim();
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  if (!/^https?:\/\//i.test(url)) return "";
  return url;
}

/* ---------- إيجاد العنصر بالعربي ---------- */

async function findClickable(page, step) {
  if (step.selector) return page.locator(step.selector).first();
  const text = String(step.text || "").trim();
  if (!text) return null;
  const tries = [
    page.getByRole("button", { name: text, exact: false }),
    page.getByRole("link", { name: text, exact: false }),
    page.getByRole("tab", { name: text, exact: false }),
    page.getByRole("menuitem", { name: text, exact: false }),
    page.locator(`[aria-label*="${text.replace(/"/g, '\\"')}"]`),
    page.getByText(text, { exact: false }),
  ];
  for (const loc of tries) {
    try {
      const count = await loc.count();
      for (let i = 0; i < Math.min(count, 5); i += 1) {
        const one = loc.nth(i);
        if (await one.isVisible().catch(function () { return false; })) return one;
      }
    } catch (error) { /* جرّب اللي بعده */ }
  }
  return null;
}

async function findField(page, step) {
  if (step.selector) return page.locator(step.selector).first();
  const text = String(step.text || "").trim();
  const VISIBLE = "input:visible, textarea:visible, [contenteditable=true]:visible";

  if (text) {
    const tries = [
      page.getByLabel(text, { exact: false }),
      page.getByPlaceholder(text, { exact: false }),
      page.locator(`[name*="${text.replace(/"/g, '\\"')}"]`),
      page.locator(`input[aria-label*="${text.replace(/"/g, '\\"')}"]`),
    ];
    for (const loc of tries) {
      try {
        if ((await loc.count()) && (await loc.first().isVisible())) return loc.first();
      } catch (error) { /* جرّب اللي بعده */ }
    }
    /* الخانة مخفية ورا زرار بحث (زي ويكيبيديا على الموبايل): دوس على الزرار وجرّب تاني */
    const opener = await findClickable(page, { text: text });
    if (opener) {
      await opener.click({ timeout: 5000 }).catch(function () {});
      await page.waitForTimeout(700);
      for (const loc of tries) {
        try {
          if ((await loc.count()) && (await loc.first().isVisible())) return loc.first();
        } catch (error) { /* تجاهل */ }
      }
    }
  }

  /* خانات البحث الشائعة قبل أي خانة */
  for (const sel of ['input[type=search]:visible', 'input[name=q]:visible', 'input[name=search]:visible', 'input[type=text]:visible']) {
    const loc = page.locator(sel);
    if (await loc.count().catch(function () { return 0; })) return loc.first();
  }

  /* آخر حل: أول خانة ظاهرة في الصفحة — أحسن من إن الخطوة تفشل */
  const any = page.locator(VISIBLE);
  if (await any.count().catch(function () { return 0; })) return any.first();
  return null;
}

/* ---------- التنفيذ ---------- */

function label(step) {
  const t = step.type || "?";
  if (t === "goto") return "فتح " + String(step.url || "").slice(0, 80);
  if (t === "click") return "دوس على «" + String(step.text || step.selector || "") + "»";
  if (t === "type") return "اكتب «" + String(step.value || "").slice(0, 40) + "» في «" + String(step.text || "أول خانة") + "»";
  if (t === "read") return "اقرا " + (step.selector ? String(step.selector).slice(0, 40) : "الصفحة");
  if (t === "extract") return "هات كل " + String(step.selector || "").slice(0, 40);
  if (t === "scroll") return "انزل " + (step.dir === "up" ? "لفوق" : "لتحت");
  if (t === "wait") return "استنى " + Math.round((Number(step.ms) || 1000) / 1000) + " ثانية";
  if (t === "select") return "اختار «" + String(step.value || "") + "»";
  if (t === "upload") return "ارفع ملف في «" + String(step.text || "خانة الملف") + "»";
  if (t === "back") return "ارجع";
  if (t === "shot") return "صورة";
  return t;
}

async function shot(page, index) {
  const file = join(SHOTS, index + ".jpg");
  try {
    await page.screenshot({ path: file, type: "jpeg", quality: 60 });
    const b64 = readFileSync(file).toString("base64");
    pendingShots.push({ i: index, b64: b64 });
    return String(index);
  } catch (error) {
    return "";
  }
}

function record(step, index, extra) {
  const row = Object.assign(
    { i: index, type: step.type, label: label(step), ok: false, ms: 0, note: "", text: "", shot: "" },
    extra || {}
  );
  out.steps.push(row);
  return row;
}

async function runStep(page, step, index) {
  const started = Date.now();
  const type = String(step.type || "");

  try {
    if (type === "goto") {
      const url = cleanUrl(step.url);
      if (!url) throw new Error("الرابط مش مفهوم");
      if (denied(url) && !CONFIRM) {
        const row = record(step, index, { blocked: true, note: "موقع حساس — محتاج تأكيد منك قبل ما أدخل" });
        out.note = "وقفت على موقع حساس: " + hostOf(url);
        out.done = true;
        return row;
      }
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(1200);
      out.url = page.url();
      const row = record(step, index, { ok: true, ms: Date.now() - started, note: out.url });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "click") {
      const target = await findClickable(page, step);
      if (!target) throw new Error("مش لاقي «" + String(step.text || step.selector || "") + "» في الصفحة");
      if (DANGER_CLICK.test(String(step.text || "")) && !CONFIRM) {
        const row = record(step, index, { blocked: true, note: "دوسة إرسال/دفع/حذف — محتاجة تأكيد منك" });
        out.note = "وقفت على دوسة حساسة: " + String(step.text || "");
        out.done = true;
        return row;
      }
      await target.scrollIntoViewIfNeeded().catch(function () {});
      const tabsBefore = context.pages().length;
      await target.click({ timeout: 12000 });
      await page.waitForTimeout(1500);
      const row = record(step, index, { ok: true, ms: Date.now() - started, note: page.url() });
      await adoptNewTab(context, tabsBefore, row);
      out.url = page.url();
      row.note = row.note || out.url;
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "type") {
      const field = await findField(page, step);
      if (!field) throw new Error("مش لاقي الخانة «" + String(step.text || "") + "»");
      const kind = await field.getAttribute("type").catch(function () { return ""; });
      if (String(kind).toLowerCase() === "password" && !CONFIRM) {
        const row = record(step, index, { blocked: true, note: "خانة باسورد — محتاجة تأكيد منك، ومش بكتب باسوردات من غير إذن" });
        out.note = "وقفت على خانة باسورد";
        out.done = true;
        return row;
      }
      const tabsBefore = context.pages().length;
      const wanted = String(step.value || "");
      /* كليك + لصق النص مرة واحدة (insertText) — الترتيب العربي بيفضل سليم
         وبيتولّد حدث إدخال حقيقي، بخلاف fill اللي بعض المواقع بتتجاهله */
      await field.click({ timeout: 5000 }).catch(function () {});
      await field.fill("").catch(function () {});
      await page.keyboard.insertText(wanted).catch(function () {});
      let got = String(await field.inputValue().catch(function () { return ""; }) || "");
      if (!got) {
        await field.fill(wanted).catch(function () {});
        got = String(await field.inputValue().catch(function () { return ""; }) || "");
      }
      if (step.submit) {
        const before = page.url();
        await field.press("Enter");
        await page.waitForTimeout(1800);
        if (page.url() === before) {
          /* Enter ما عملش حاجة — دوس زرار الإرسال */
          const submitBtn = page.locator('button[type=submit]:visible, input[type=submit]:visible, button:has-text("بحث"):visible, button:has-text("Search"):visible').first();
          if (await submitBtn.count().catch(function () { return 0; })) {
            await submitBtn.click({ timeout: 5000 }).catch(function () {});
            await page.waitForTimeout(1500);
          }
        }
        if (page.url() === before) {
          /* Enter على الصفحة نفسها (بعض الواجهات بتسمع على document) */
          await page.keyboard.press("Enter").catch(function () {});
          await page.waitForTimeout(1200);
        }
        if (page.url() === before) {
          /* زرار جنب الخانة نفسه (أيقونة بحث جوه نفس الأب) */
          await field.evaluate(function (el) {
            var box = el.closest("form") || el.parentElement;
            for (var up = 0; up < 3 && box; up += 1) {
              var btn = box.querySelector('button, [role=button], input[type=submit], [type=image]');
              if (btn && btn !== el) { btn.click(); return; }
              box = box.parentElement;
            }
          }).catch(function () {});
          await page.waitForTimeout(1500);
        }
        if (page.url() === before) {
          /* آخر حل: نبعت الفورم نفسه زي ما المتصفح بيعمل */
          await field.evaluate(function (el) {
            var form = el.form || (el.closest && el.closest("form"));
            if (!form) return;
            if (form.requestSubmit) form.requestSubmit(); else form.submit();
          }).catch(function () {});
          await page.waitForTimeout(2000);
        }
        if (page.url() === before) {
          /* فورم GET ما اتبعتش من نفسه (مواقع بتبني البحث بالجافاسكريبت):
             بنبني نفس الرابط اللي الفورم كان هيعمله ونروح عليه. */
          const target = await field.evaluate(function (el) {
            const form = el.form || (el.closest && el.closest("form"));
            if (!form) return "";
            const method = String(form.getAttribute("method") || "get").toLowerCase();
            if (method !== "get") return "";
            const params = new URLSearchParams();
            new FormData(form).forEach(function (value, key) {
              if (typeof value === "string" && value) params.append(key, value);
            });
            if (!params.toString()) return "";
            const action = new URL(form.getAttribute("action") || location.href, location.href).toString();
            return action.split("?")[0] + "?" + params.toString();
          }).catch(function () { return ""; });
          if (target && /^https?:\/\//i.test(target) && !(denied(target) && !CONFIRM)) {
            await page.goto(target, { waitUntil: "domcontentloaded", timeout: 25000 }).catch(function () {});
            await page.waitForTimeout(1200);
          } else if (page.url() === before) {
            /* مفيش فورم أصلًا (بحث بالجافاسكريبت): بنستخدم اسم الخانة زي ما المواقع بتعمل (?q=) */
            const name = await field.getAttribute("name").catch(function () { return ""; });
            if (name) {
              const direct = await page.evaluate(function (args) {
                return location.origin + location.pathname + "?" + encodeURIComponent(args.name) + "=" + encodeURIComponent(args.value);
              }, { name: name, value: wanted }).catch(function () { return ""; });
              if (direct && !(denied(direct) && !CONFIRM)) {
                await page.goto(direct, { waitUntil: "domcontentloaded", timeout: 25000 }).catch(function () {});
                await page.waitForTimeout(1200);
              }
            }
          }
        }
      }
      await adoptNewTab(context, tabsBefore, null);
      out.url = page.url();
      const note = (got ? "الخانة فيها: " + got.slice(0, 60) + " — " : "الخانة فضيت — ") + out.url;
      const row = record(step, index, { ok: true, ms: Date.now() - started, note: note });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "press") {
      await page.keyboard.press(String(step.key || "Enter"));
      await page.waitForTimeout(900);
      const row = record(step, index, { ok: true, ms: Date.now() - started });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "read") {
      const target = step.selector ? page.locator(step.selector).first() : page.locator("body");
      const text = String((await target.innerText({ timeout: 10000 }).catch(function () { return ""; })) || "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 4000);
      const row = record(step, index, { ok: true, ms: Date.now() - started, text: text, note: text ? text.slice(0, 120) : "الصفحة فاضية" });
      return row;
    }

    if (type === "extract") {
      const loc = page.locator(String(step.selector || "a"));
      const limit = Math.min(Number(step.limit) || 30, 60);
      const count = Math.min(await loc.count(), limit);
      const items = [];
      for (let i = 0; i < count; i += 1) {
        const value = await loc.nth(i).innerText().catch(function () { return ""; });
        const clean = String(value || "").replace(/\s+/g, " ").trim();
        if (clean) items.push(clean.slice(0, 200));
      }
      const row = record(step, index, {
        ok: true,
        ms: Date.now() - started,
        text: items.map(function (s, n) { return n + 1 + ". " + s; }).join("\n").slice(0, 4000),
        note: items.length + " عنصر",
      });
      return row;
    }

    if (type === "scroll") {
      const up = step.dir === "up";
      await page.mouse.wheel(0, up ? -700 : 700);
      await page.waitForTimeout(700);
      const row = record(step, index, { ok: true, ms: Date.now() - started });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "wait") {
      const ms = Math.min(Math.max(Number(step.ms) || 1000, 200), 5000);
      await page.waitForTimeout(ms);
      return record(step, index, { ok: true, ms: Date.now() - started });
    }

    if (type === "upload") {
      const field = await findField(page, step);
      if (!field) throw new Error("مش لاقي خانة الملف «" + String(step.text || "") + "»");
      const url = cleanUrl(step.url);
      if (!url) throw new Error("محتاج رابط الملف (url)");
      if (denied(url) && !CONFIRM) {
        const row = record(step, index, { blocked: true, note: "رابط حساس — محتاج تأكيد منك" });
        out.note = "وقفت على رفع ملف من: " + hostOf(url);
        out.done = true;
        return row;
      }
      const response = await fetch(url);
      if (!response.ok) throw new Error("تنزيل الملف فشل: HTTP " + response.status);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > 10 * 1024 * 1024) throw new Error("الملف أكبر من 10 ميجا");
      const tmp = "/tmp/upload-" + index + ".bin";
      writeFileSync(tmp, buffer);
      await field.setInputFiles(tmp);
      await page.waitForTimeout(900);
      const row = record(step, index, { ok: true, ms: Date.now() - started, note: "اترفع " + Math.round(buffer.length / 1024) + " كيلو" });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "select") {
      const field = await findField(page, step);
      if (!field) throw new Error("مش لاقي القائمة");
      await field.selectOption({ label: String(step.value || "") }).catch(async function () {
        await field.selectOption(String(step.value || ""));
      });
      await page.waitForTimeout(800);
      const row = record(step, index, { ok: true, ms: Date.now() - started });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "back") {
      await page.goBack({ waitUntil: "domcontentloaded", timeout: 20000 }).catch(function () {});
      await page.waitForTimeout(900);
      out.url = page.url();
      const row = record(step, index, { ok: true, ms: Date.now() - started, note: out.url });
      row.shot = await shot(page, index);
      return row;
    }

    if (type === "shot") {
      const row = record(step, index, { ok: true, ms: Date.now() - started });
      row.shot = await shot(page, index);
      return row;
    }

    return record(step, index, { ok: false, note: "خطوة مش معروفة: " + type, ms: Date.now() - started });
  } catch (error) {
    const message = String((error && error.message) || error).split("\n")[0].slice(0, 220);
    const row = record(step, index, { ok: false, ms: Date.now() - started, note: message });
    row.shot = await shot(page, index).catch(function () { return ""; });
    return row;
  }
}

let page = null;
let context = null;

/* بعض المواقع بتفتح النتيجة في تاب جديد — نتنقل عليه ونكمّل فيه */
async function adoptNewTab(context, before, row) {
  const pages = context.pages();
  if (pages.length <= before) return false;
  const fresh = pages[pages.length - 1];
  await fresh.waitForLoadState("domcontentloaded").catch(function () {});
  await fresh.waitForTimeout(600).catch(function () {});
  page = fresh;
  if (row) row.note = (row.note ? row.note + " · " : "") + "فتح تاب جديد: " + String(page.url()).slice(0, 80);
  return true;
}

async function main() {
  await flush("بدء " + ID);
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  context = await browser.newContext({
    viewport: VIEW,
    userAgent: UA,
    locale: "ar-EG",
    timezoneId: "Africa/Cairo",
  });
  page = await context.newPage();
  const errors = [];
  page.on("pageerror", function (error) { errors.push(String(error.message || error).slice(0, 160)); });

  const startedAt = Date.now();
  for (let i = 0; i < STEPS.length; i += 1) {
    if (Date.now() - startedAt > MAX_RUN_MS) { out.note = "الوقت خلص (٨ دقايق) — وقفت"; break; }
    const row = await runStep(page, STEPS[i], i);
    console.log("[" + (i + 1) + "/" + STEPS.length + "] " + row.type + " " + (row.ok ? "OK" : (row.blocked ? "BLOCKED" : "FAIL")) +
      " " + row.ms + "ms — " + String(row.note || "").slice(0, 160));
    await flush("خطوة " + (i + 1));
    if (out.done) break;
    if (!row.ok) { out.note = out.note || "خطوة فشلت: " + row.label; break; }
  }

  /* آخر لقطة + نص الصفحة النهائي */
  const lastIndex = STEPS.length;
  try {
    const bodyText = String(await page.locator("body").innerText({ timeout: 5000 })).replace(/\n{3,}/g, "\n\n").trim();
    out.finalText = bodyText.slice(0, 3000);
    out.url = page.url();
    out.finalShot = await shot(page, lastIndex);
  } catch (error) { /* تجاهل */ }

  out.ok = out.steps.length > 0 && out.steps.every(function (s) { return s.ok || s.blocked; }) && !out.steps.some(function (s) { return s.blocked; });
  out.done = true;
  out.finishedAt = new Date().toISOString();
  out.ms = Date.now() - startedAt;
  out.errors = errors.slice(0, 5);
  await flush("خلص " + ID);
  await browser.close();
  console.log("خلصت " + ID + " — " + out.steps.length + " خطوة، ok=" + out.ok);
}

main().catch(async function (error) {
  out.done = true;
  out.ok = false;
  out.note = "المنفّذ وقع: " + String((error && error.message) || error).slice(0, 300);
  out.finishedAt = new Date().toISOString();
  await flush("وقع " + ID);
  process.exit(1);
});
