#!/usr/bin/env node
/* ============================================================
   تجميع المهارات من كتالوجات عامة — skills/harvest.mjs
   ------------------------------------------------------------
   بيسحب من مصادر عامة (من غير أي مفتاح ومن غير scraping لموقع بيمنع):
     • public-apis على GitHub  (الكتالوج الأساسي، ١٤٠٠+ API مجاني)
     • npm registry            (مكتبات ليها صلة، محدودة العدد)
     • مزوّدين الموديلات اللي عندهم مستوى مجاني (من assets/providers.js)
   بيفحص المهارات المربوطة فعلًا (data/wired.json) بنداء حقيقي، وبيسجّل
   النتيجة والزمن. اللي فحصه فشل بيتعلّم «معطّلة» مش «شغالة».
   الناتج: skills/data/catalog.json  (مصدر واحد للكتالوج)
   التشغيل: node skills/harvest.mjs
   ============================================================ */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const DATA = join(HERE, "data");

const PUBLIC_APIS = "https://raw.githubusercontent.com/public-apis/public-apis/master/README.md";
const NPM_SEARCH = "https://registry.npmjs.org/-/v1/search";
const NPM_TERMS = ["free api", "public api client", "ocr", "translate", "weather api", "currency api", "qr code", "pdf text"];
const NPM_PER_TERM = 5;
const PROBE_TIMEOUT_MS = 9000;

function slug(s) {
  return String(s || "").toLowerCase().trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60);
}
function oneLine(s, max = 120) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}
async function getText(url, ms = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "core-skills-harvest/1" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.text();
  } finally { clearTimeout(timer); }
}

/* ---------- ١) public-apis ---------- */
function parsePublicApis(md) {
  const out = [];
  let cat = "";
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("### ")) { cat = line.slice(4).trim(); continue; }
    if (line.startsWith("## ")) { cat = ""; continue; }
    if (!line.startsWith("|")) continue;
    if (/^\|\s*:?-{2,}/.test(line)) continue;           /* سطر الفواصل */
    const cells = line.split("|").slice(1, -1).map(c => c.trim());
    if (cells.length < 5) continue;                      /* جداول مش كتالوج */
    const m = cells[0].match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (!m) continue;
    const name = m[1].replace(/\*\*/g, "").trim();
    const link = m[2].trim();
    const auth = cells[2].replace(/`/g, "").trim();
    const https = /^yes$/i.test(cells[3].trim());
    const cors = cells[4].replace(/`/g, "").trim();
    if (!name || !link || !/^https?:/i.test(link)) continue;
    out.push({
      id: "pa:" + slug(name),
      name: oneLine(name, 60),
      desc: oneLine(cells[1], 140),
      cat: cat || "متفرقات",
      url: link,
      auth: auth || "—",
      https, cors: /^yes$/i.test(cors) ? "yes" : (cors === "No" ? "no" : cors),
      source: "public-apis",
      kind: "api",
      free: true
    });
  }
  return out;
}


/* ---------- ١ب) قوائم awesome على جيت هاب ---------- */
const AWESOME = [
  { id: "awesome-selfhosted", name: "awesome-selfhosted", url: "https://raw.githubusercontent.com/awesome-selfhosted/awesome-selfhosted/master/README.md", cap: 500 },
  { id: "awesome-deep-learning", name: "awesome-deep-learning", url: "https://raw.githubusercontent.com/ChristosChristofidis/awesome-deep-learning/master/README.md", cap: 250 },
  { id: "awesome-pentest", name: "awesome-pentest", url: "https://raw.githubusercontent.com/enaqx/awesome-pentest/master/README.md", cap: 250 },
  { id: "awesome-sysadmin", name: "awesome-sysadmin", url: "https://raw.githubusercontent.com/awesome-foss/awesome-sysadmin/master/README.md", cap: 250 }
];

function parseAwesome(md, src, cap) {
  const out = [];
  const seen = new Set();
  let cat = "";
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    const h = line.match(/^#{2,4}\s+(.+)$/);
    if (h) { cat = h[1].replace(/[*_`]/g, "").trim(); continue; }
    const m = line.match(/^[-*+]\s+\[([^\]]{2,80})\]\(([^)\s]+)\)\s*(?:[-–—:]\s*(.{0,160}))?/);
    if (!m) continue;
    const name = m[1].replace(/[*_`]/g, "").trim();
    const url = m[2].trim();
    if (!name || !/^https?:/i.test(url)) continue;
    const key = slug(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: src.id + ":" + key,
      name: oneLine(name, 60),
      desc: oneLine(m[3] || ("من " + src.name + (cat ? " · " + cat : "")), 140),
      cat: cat || "متفرقات",
      url,
      auth: "—", https: true, cors: "—",
      source: src.id, kind: "tool", free: true
    });
    if (out.length >= cap) break;
  }
  return out;
}

/* ---------- ٢) npm ---------- */
async function npmCatalog() {
  const out = [];
  for (const term of NPM_TERMS) {
    try {
      const url = NPM_SEARCH + "?text=" + encodeURIComponent(term) + "&size=" + NPM_PER_TERM;
      const json = JSON.parse(await getText(url, 15000));
      for (const o of (json.objects || [])) {
        const p = o.package || {};
        if (!p.name) continue;
        out.push({
          id: "npm:" + p.name,
          name: oneLine(p.name, 60),
          desc: oneLine(p.description || "مكتبة على npm", 140),
          cat: "مكتبات npm",
          url: "https://www.npmjs.com/package/" + p.name,
          auth: "—", https: true, cors: "—",
          source: "npm", kind: "library", free: true
        });
      }
    } catch (e) {
      out.push({ id: "npm:err:" + slug(term), name: "npm — " + term, desc: "السحب فشل: " + e.message, cat: "مكتبات npm", url: "https://www.npmjs.com/", auth: "—", source: "npm", kind: "library", free: true, broken: true });
    }
  }
  return out;
}

/* ---------- ٣) مزوّدين الموديلات — بنقرا سلسلة المزوّدين من اللوحة نفسها ---------- */
function providerCatalog() {
  const file = join(ROOT, "assets/providers.js");
  if (!existsSync(file)) return [];
  const src = readFileSync(file, "utf8");
  const out = [];
  const re = /\{\s*id:\s*"([a-z0-9-]+)",\s*name:\s*"([^"]+)"[\s\S]{0,600}?(?:keyUrl:\s*"([^"]+)")?/g;
  const chain = src.slice(src.indexOf("var CHAIN"));
  const blockRe = /\{\s*id:\s*"([a-z0-9-]+)",\s*name:\s*"([^"]+)"/g;
  let m;
  while ((m = blockRe.exec(chain))) {
    const id = m[1], name = m[2];
    const tail = chain.slice(m.index, m.index + 900);
    const keyUrl = (tail.match(/keyUrl:\s*"([^"]+)"/) || [])[1] || "";
    out.push({
      id: "provider:" + id,
      name: oneLine(name, 60),
      desc: "موديل بمستوى مجاني — بيتشغّل بمفتاح من حسابك.",
      cat: "موديلات ذكاء",
      url: keyUrl || "https://github.com/yy01035336255-svg/core",
      auth: "api_key", https: true, cors: "yes",
      source: "platform-providers", kind: "model", free: true
    });
  }
  return out;
}

/* ---------- ٤) فحص المهارات المربوطة ---------- */
/* 200 + جسم بيقول إنه فشل = فشل. نفس القاعدة اللي في sandbox.html. */
function bodyFails(text) {
  const t = String(text || "");
  if (/deprecated/i.test(t.slice(0, 4000))) return "deprecated";
  try {
    const j = JSON.parse(t);
    if (j && typeof j === "object" && !Array.isArray(j)) {
      if (j.success === false || j.ok === false) return "success:false";
      if (j.error && j.error !== false && j.error !== 0 && j.error !== "") return "error";
      if (typeof j.status === "string") {
        if (/^(success|ok|done)$/i.test(j.status)) return "";
        if (/error|fail/i.test(j.status)) return "status:" + j.status;
      }
      if (typeof j.status === "string" && /not[_ ]?found|denied|invalid|unknown/i.test(j.status)) return "status:" + j.status;
      if (typeof j.result === "string" && /^(error|fail|failed)$/i.test(j.result)) return "result:" + j.result;
      if (typeof j.statusCode === "number" && j.statusCode >= 400) return "statusCode:" + j.statusCode;
    }
  } catch (e) {}
  if (/^\s*(error|deprecated|not found)/i.test(t)) return "body";
  return "";
}

async function probe(url) {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "core-skills-probe/1", Accept: "application/json,*/*" } });
    const body = await r.text();
    const flag = r.ok ? bodyFails(body) : "";
    return { ok: r.ok && !flag, code: r.status, ms: Date.now() - started, bytes: body.length, bodyFlag: flag };
  } catch (e) {
    return { ok: false, code: 0, ms: Date.now() - started, error: String(e.message || e).slice(0, 120) };
  } finally { clearTimeout(timer); }
}

async function main() {
  const started = new Date().toISOString();
  const log = [];

  let pa = [];
  try {
    const md = await getText(PUBLIC_APIS, 30000);
    pa = parsePublicApis(md);
    log.push("public-apis: " + pa.length + " مدخل");
  } catch (e) {
    log.push("public-apis فشل: " + e.message);
  }

  const awesomeItems = [];
  for (const src of AWESOME) {
    try {
      const md = await getText(src.url, 30000);
      const got = parseAwesome(md, src, src.cap);
      awesomeItems.push(...got);
      log.push(src.id + ": " + got.length + " مدخل");
    } catch (e) {
      log.push(src.id + " فشل: " + e.message);
    }
  }

  const npm = await npmCatalog();
  log.push("npm: " + npm.filter(x => !x.broken).length + " مدخل");

  const prov = providerCatalog();
  log.push("موديلات: " + prov.length + " مزوّد");

  const wiredFile = join(HERE, "data/wired.json");
  const wired = existsSync(wiredFile) ? (JSON.parse(readFileSync(wiredFile, "utf8")).items || []) : [];
  const checks = {};
  for (const w of wired) {
    const r = await probe(w.url);
    checks[w.id] = { ...r, at: new Date().toISOString() };
  }
  const okCount = Object.values(checks).filter(c => c.ok).length;
  log.push("فحص المربوط: " + okCount + "/" + wired.length + " شغال");

  /* دمج من غير تكرار: نفس الاسم من أكتر من مصدر = مدخل واحد */
  const byKey = new Map();
  for (const e of [...pa, ...awesomeItems, ...npm, ...prov]) {
    const key = slug(e.name);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, e);
  }

  const catalog = {
    version: 1,
    generated: started,
    sources: [
      { id: "public-apis", name: "public-apis (GitHub)", url: "https://github.com/public-apis/public-apis", count: pa.length },
      { id: "awesome", name: "قوائم awesome (GitHub)", url: "https://github.com/topics/awesome", count: awesomeItems.length },
      { id: "npm", name: "npm registry", url: "https://www.npmjs.com/", count: npm.filter(x => !x.broken).length },
      { id: "platform-providers", name: "مزوّدين اللوحة", url: "../assets/providers.js", count: prov.length }
    ],
    wired: wired.map(w => ({ id: w.id, name: w.name, cat: w.cat, cat5: w.cat5 || "", prio5: w.prio5 || 0, desc: w.desc, url: w.url, check: checks[w.id] || null })),
    items: Array.from(byKey.values()),
    log
  };
  writeFileSync(join(DATA, "catalog.json"), JSON.stringify(catalog, null, 1) + "\n");
  console.log(log.join("\n"));
  console.log("الإجمالي بعد شيل التكرار: " + catalog.items.length);
}
main().catch(e => { console.error(e); process.exit(1); });
