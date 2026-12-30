#!/usr/bin/env node
/* ============================================================
   بناء سجل المهارات — skills/build.mjs
   ------------------------------------------------------------
   بيقرا كل مصدر مهارات في المنصة (من مكانه الأصلي، مش من نسخة تانية)
   وبيضيف الكتالوج المتجمّع، ويطلع ملف واحد: skills/data/registry.json

   المصادر:
     ١. assets/agent.js                 أفعال الإيجنت (TOOLS.*)
     ٢. workers/core/tool-registry.ts   أدوات الـworker (مصدر الحقيقة)
     ٣. assets/tools-registry.js        كروت اللوحة (CORE_TOOLS)
     ٤. index.html                      أقسام اللوحة (sec-*)
     ٥. shared/shell.js                 قدرات مسجّلة (CoreSkills)
     ٦. skills/data/catalog.json        المتجمّع من كتالوجات عامة

   الحالة:
     شغالة        = ليها مكان بيفتح، أو فحصها نجح آخر مرة
     محتاجة ربط   = شغالة بس محتاجة مفتاح/تسجيل من حسابك
     متجمّعة      = اتجمعت من كتالوج، لسه مش مربوطة
     معطّلة       = مربوطة وفحصها فشل
   التشغيل: node skills/build.mjs
   ============================================================ */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const DATA = join(HERE, "data");


/* ---------- التصنيفات الخمسة اللي طلبها، بالترتيب ---------- */
const CATS = [
  { prio: 1, name: "البرمجة", re: /code|coding|developer|program|sdk|librar|framework|\bgit\b|github|database|\bsql\b|\bcli\b|compil|devops|docker|kubernetes|\bnpm\b|python|javascript|typescript|\bphp\b|\bruby\b|backend|frontend|\bweb\b|api client|\bjson\b|\bnode\b|\bjava\b|\bgo\b|rust|terminal|regex/i },
  { prio: 2, name: "الذكاء الاصطناعي", re: /\bai\b|artificial intelligence|machine learning|\bml\b|deep learning|\bllm\b|gpt|openai|hugging|neural|\bnlp\b|vision|dataset|embedding|model|transformer|inference|training|prompt|anthropic|gemini|groq|whisper|stable diffusion|text-to/i },
  { prio: 3, name: "البحث", re: /search|research|scholar|arxiv|paper|wikipedia|crawl|scrap|knowledge|index|serp|academic|library|book|archive|dataset/i },
  { prio: 4, name: "الأمن السيبراني", re: /security|cyber|pentest|penetration|\bcve\b|vuln|malware|threat|osint|shodan|exploit|firewall|hack|forensic|siem|scanner|password|encrypt|\bhash\b|\bauth|privacy|virus|phish/i },
  { prio: 5, name: "المحتوى", re: /content|writ|blog|image|photo|video|audio|music|\btts\b|speech|translat|design|font|generat|\bseo\b|podcast|stream|quote|joke|emoji|art\b/i },
  { prio: 6, name: "السوشيال ميديا", re: /social|instagram|tiktok|twitter|\bx\b|facebook|linkedin|youtube|reddit|telegram|whatsapp|discord|mastodon|bluesky|hashtag|reel|shorts|posting|publish|engagement|follower|influenc/i }
];
function classify(name, desc, orig) {
  const hay = (name + " " + desc + " " + orig).replace(/\s+/g, " ");
  for (const c of CATS) if (c.re.test(hay)) return { cat: c.name, prio: c.prio };
  return { cat: "أخرى", prio: 7 };
}

const ST = { WORKING: "شغالة", NEEDS: "محتاجة ربط", COLLECTED: "متجمّعة", BROKEN: "معطّلة" };

function read(rel) {
  const p = join(ROOT, rel);
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}
function slug(s) {
  return String(s || "").toLowerCase().trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60);
}
function oneLine(s, max = 120) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

/* ---------- ١) أفعال الإيجنت ---------- */
function agentActions() {
  const src = read("assets/agent.js");
  const out = [];
  const re = /^  TOOLS\.([A-Za-z0-9_]+)\s*=\s*\{/gm;
  let m;
  while ((m = re.exec(src))) {
    const key = m[1];
    const block = src.slice(m.index, m.index + 900);
    const title = (block.match(/title:\s*"([^"]+)"/) || [])[1] || key;
    const example = (block.match(/example:\s*"([^"]+)"/) || [])[1] || "";
    out.push({
      id: "agent:" + key, name: oneLine(title, 60),
      desc: example ? "أمر جاهز: «" + oneLine(example, 60) + "»" : "فعل جوّه الإيجنت.",
      cat: "الإيجنت", layer: "إيجنت", status: ST.WORKING,
      why: "مسجّل في خريطة أفعال الإيجنت (assets/agent.js).",
      href: "../", hrefLabel: "افتح اللوحة", auth: "—", source: "assets/agent.js"
    });
  }
  return out;
}

/* ---------- ٢) أدوات الـworker ---------- */
function workerTools() {
  const src = read("workers/core/tool-registry.ts");
  const out = [];
  const re = /\{\s*id:\s*\d+,\s*name:\s*"([^"]+)",\s*category:\s*"([^"]+)"[\s\S]*?auth:\s*"([^"]+)",\s*cost:\s*"([^"]+)",\s*quality:\s*\d+,\s*latency_ms:\s*\d+,\s*runtime:\s*"([^"]+)"\s*\}/g;
  let m;
  while ((m = re.exec(src))) {
    const [, name, category, auth, cost, runtime] = m;
    let status = ST.WORKING, why = "";
    if (runtime === "worker") why = "بتتنفّذ جوّه الـworker — شغالة من غير مفتاح.";
    else if (runtime === "actions") why = "بتتنفّذ في GitHub Actions — شغالة.";
    else if (auth === "none" && cost === "free") { status = ST.BROKEN; why = "مسجّلة بس مفيش مسار تنفيذ (runtime = none)."; }
    else { status = ST.NEEDS; why = "محتاجة " + (auth === "oauth" ? "تسجيل دخول" : auth === "service_account" ? "حساب خدمة" : "مفتاح") + "."; }
    if (cost === "paid") { status = ST.NEEDS; why = "مدفوعة — مش هتتشغّل."; }
    out.push({
      id: "tool:" + slug(name), name: oneLine(name, 60),
      desc: "أداة في سجل الأدوات: " + oneLine(category, 40) + ".",
      cat: "أدوات الـworker", layer: "worker", status, why,
      href: "../", hrefLabel: "افتح اللوحة", auth, cost, source: "workers/core/tool-registry.ts"
    });
  }
  return out;
}

/* ---------- ٣) كروت اللوحة ---------- */
function dashboardCards() {
  const src = read("assets/tools-registry.js");
  const out = [];
  const re = /\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*desc:\s*"([^"]+)",\s*group:\s*"([^"]+)"(?:,\s*(view|path):\s*"([^"]+)")?\s*\}/g;
  let m;
  while ((m = re.exec(src))) {
    const [, id, name, desc, group, kind, dest] = m;
    const href = kind === "path" ? "../" + dest : "../";
    out.push({
      id: "card:" + id, name: oneLine(name, 60), desc: oneLine(desc, 110),
      cat: oneLine(group, 40), layer: "لوحة",
      status: ST.WORKING,
      why: kind === "path" ? "صفحة مستقلة: " + dest : "قسم جوّه اللوحة.",
      href, hrefLabel: kind === "path" ? "افتح الصفحة" : "افتح اللوحة",
      auth: "—", source: "assets/tools-registry.js"
    });
  }
  return out;
}

/* ---------- ٤) أقسام اللوحة ---------- */
function dashboardSections() {
  const src = read("index.html");
  const out = [];
  const seen = new Set();
  const re = /<section[^>]*id="sec-([a-z0-9-]+)"[^>]*>([\s\S]{0,600}?)<h2[^>]*>([\s\S]*?)<\/h2>/g;
  let m;
  while ((m = re.exec(src))) {
    const [, id, , rawTitle] = m;
    if (id.startsWith("group-") || seen.has(id)) continue;
    seen.add(id);
    const title = oneLine(rawTitle.replace(/<[^>]+>/g, ""), 60);
    if (!title) continue;
    out.push({
      id: "sec:" + id, name: title, desc: "شاشة جوّه اللوحة.",
      cat: "شاشات اللوحة", layer: "لوحة", status: ST.WORKING,
      why: "موجودة في index.html (sec-" + id + ").",
      href: "../", hrefLabel: "افتح اللوحة", auth: "—", source: "index.html"
    });
  }
  return out;
}

/* ---------- ٥) قدرات مسجّلة ---------- */
function shellSkills() {
  const src = read("shared/shell.js") + "\n" + ["stock", "operations", "books"].map(d => read(d + "/index.html")).join("\n");
  const out = [];
  const seen = new Set();
  const re = /CoreSkills\.register\(\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*icon:\s*"[^"]*",\s*href:\s*"([^"]+)",\s*group:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(src))) {
    const [, id, name, href, group] = m;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id: "cap:" + id, name: oneLine(name, 60), desc: "قدرة مسجّلة في طبقة القدرات.",
      cat: oneLine(group, 40), layer: "قدرات", status: ST.WORKING,
      why: "مسجّلة بـCoreSkills.register.", href: "../" + href.replace(/^\.\.\//, ""),
      hrefLabel: "افتح", auth: "—", source: "shared/shell.js"
    });
  }
  return out;
}

/* ---------- ٦) المتجمّع ---------- */
function collected(catalog) {
  if (!catalog) return [];
  const wiredList = catalog.wired || [];
  const wiredById = new Map(wiredList.map(w => [w.id, w]));
  const out = [];

  /* المهارات المربوطة بتدخل السجل بنفسها — مش لازم تكون في كتالوج،
     وهي الوحيدة اللي بتاخد زرار «شغّل» لأنها الوحيدة اللي فحصها حقيقي. */
  for (const w of wiredList) {
    const k = w.cat5 ? { cat: w.cat5, prio: w.prio5 || 7 } : classify(w.name, w.desc, w.cat);
    const ok = !!(w.check && w.check.ok);
    out.push({
      id: w.id, name: oneLine(w.name, 60), desc: oneLine(w.desc, 90),
      cat: k.cat, prio: k.prio, layer: "مربوطة",
      status: ok ? ST.WORKING : ST.BROKEN,
      why: ok ? "مربوطة ومجانية ومن غير مفتاح — آخر فحص نجح (" + w.check.ms + " ms)." : "مربوطة بس آخر فحص فشل.",
      href: w.url, hrefLabel: "افتح الـAPI",
      run: { url: w.url }, auth: "—"
    });
  }

  for (const it of (catalog.items || [])) {
    if (wiredById.has(it.id)) continue;
    if (it.broken) continue;
    let status = ST.COLLECTED, why = "متجمّعة من " + (it.source || "كتالوج") + " — لسه مش مربوطة.", href = it.url, hrefLabel = "افتح الموقع", run = null;
    if (it.kind === "model" || (it.auth && it.auth !== "—" && it.auth !== "No" && it.auth !== "none")) {
      status = ST.NEEDS;
      why = "محتاجة مفتاح/تسجيل من حسابك — مش هتتشغّل من غير كده.";
    }
    const w = wiredById.get(it.id);
    if (w) {
      const ok = w.check && w.check.ok;
      status = ok ? ST.WORKING : ST.BROKEN;
      why = ok
        ? "مربوطة ومجانية ومن غير مفتاح — آخر فحص نجح (" + w.check.ms + " ms)."
        : "مربوطة بس آخر فحص فشل" + (w.check && w.check.code ? " (HTTP " + w.check.code + ")" : "") + ".";
      run = { url: w.url };
      href = w.url; hrefLabel = "افتح الـAPI";
    }
    const k = classify(it.name, it.desc, it.cat);
    out.push({
      id: it.id, name: oneLine(it.name, 60), desc: oneLine(it.desc, 90),
      cat: k.cat, prio: k.prio, layer: "كتالوج",
      status, href, run, auth: it.auth || "—"
    });
  }
  return out;
}

function main() {
  const catFile = join(DATA, "catalog.json");
  const catalog = existsSync(catFile) ? JSON.parse(readFileSync(catFile, "utf8")) : null;

  const all = [
    ...dashboardCards(),
    ...dashboardSections(),
    ...agentActions(),
    ...workerTools(),
    ...shellSkills(),
    ...collected(catalog)
  ];

  /* شيل التكرار بالـid، وأي اسم متكرر جوّه نفس الطبقة */
  const byId = new Map();
  const byNameLayer = new Set();
  for (const s of all) {
    if (!s.id) continue;
    const key = slug(s.name) + "|" + s.layer;
    if (byNameLayer.has(key)) continue;
    byNameLayer.add(key);
    if (!byId.has(s.id)) byId.set(s.id, s);
  }
  const skills = Array.from(byId.values()).map(s => ({
    id: s.id, name: s.name, desc: oneLine(s.desc, 90), cat: s.cat,
    prio: s.prio == null ? 0 : s.prio, layer: s.layer,
    status: s.status, why: s.why ? oneLine(s.why, 80) : "", href: s.href, hrefLabel: s.hrefLabel,
    run: s.run || null, auth: s.auth || "—"
  }));

  const totals = { all: skills.length, working: 0, needs: 0, collected: 0, broken: 0 };
  const byLayer = {};
  const byCat = {};
  const byPrio = {};
  for (const s of skills) {
    if (s.status === ST.WORKING) totals.working++;
    else if (s.status === ST.NEEDS) totals.needs++;
    else if (s.status === ST.COLLECTED) totals.collected++;
    else totals.broken++;
    byLayer[s.layer] = (byLayer[s.layer] || 0) + 1;
    byCat[s.cat] = (byCat[s.cat] || 0) + 1;
    if (s.prio != null) byPrio[s.prio] = (byPrio[s.prio] || 0) + 1;
  }

  const registry = {
    version: 1,
    generated: new Date().toISOString(),
    note: "ملف مولّد — متعدّلش بإيدك. المصدر: node skills/build.mjs",
    sources: catalog ? catalog.sources : [],
    harvest: catalog ? { generated: catalog.generated, log: catalog.log } : null,
    totals, byLayer, byPrio,
    categories: Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]).map(name => ({ name, count: byCat[name] })),
    skills: skills.sort((a, b) => a.name.localeCompare(b.name, "ar"))
  };

  writeFileSync(join(DATA, "registry.json"), JSON.stringify(registry, null, 1) + "\n");
  console.log("الإجمالي: " + totals.all + " · شغالة: " + totals.working + " · محتاجة ربط: " + totals.needs + " · متجمّعة: " + totals.collected + " · معطّلة: " + totals.broken);
  console.log("الطبقات: " + JSON.stringify(byLayer));
}
main();
