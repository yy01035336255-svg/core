#!/usr/bin/env node
/* ============================================================
 التقرير اليومي — بيتولّد لوحده من غير ما حد يفتح حاجة
 ------------------------------------------------------------
 بيتشغّل من GitHub Actions كل يوم نص الليل بتوقيت القاهرة
 (وكمان يدويًا لو احتجت)، وبيعمل:
 ١) يعدّ المواقع اللي اتبنت في آخر ٢٤ ساعة من تاريخ المستودع.
 ٢) يقرا المراحل من agent/stages.json ويطلّع سطر لكل مرحلة.
 ٣) يحفظ التقرير في reports/daily/latest.json، والـworkflow بيدفعه
    على main مباشرة (ملف بيانات مش كود).
 مفيش اعتماد على Supabase ولا على طابور الأوامر هنا.
 ============================================================ */
import { writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadStages, stageLines } from "./stages.mjs";

const GH = process.env.GH_TOKEN || "";
const REPO = process.env.CORE_REPO || "yy01035336255-svg/core";
const SINCE = new Date(Date.now() - 24 * 3600 * 1000);
const TEXT_ONLY = process.argv.includes("--text-only");

function ar(n) {
  return String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

/* يوم قاهري، مش UTC: التقرير بتاع نص الليل بتوقيت القاهرة */
function cairoDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/* ---------- الأرقام ---------- */

async function sitesBuilt() {
  if (!GH) return { count: 0, names: [] };
  const url = "https://api.github.com/repos/" + REPO + "/commits?path=sites&since=" + SINCE.toISOString() + "&per_page=100";
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + GH, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (!response.ok) return { count: 0, names: [], error: "HTTP " + response.status };
  const commits = await response.json().catch(() => []);
  const names = new Set();
  for (const commit of Array.isArray(commits) ? commits : []) {
    const message = String((commit.commit && commit.commit.message) || "");
    const match = message.match(/studio:\s*([a-z0-9-]+)/i);
    if (match) names.add(match[1]);
  }
  return { count: names.size, names: Array.from(names).slice(0, 6), commits: Array.isArray(commits) ? commits.length : 0 };
}

/* ---------- التقرير ---------- */

export function buildText(sites, stageBlock = [], stages = { stages: [] }) {
  const lines = [];
  lines.push(sites.count ? "مواقع اتبنت في آخر ٢٤ ساعة: " + sites.count + " — " + sites.names.join(" · ") : "مفيش مواقع جديدة اتبنت في آخر ٢٤ ساعة.");
  if (stageBlock.length) {
    lines.push("");
    lines.push(...stageBlock);
  }
  const blocked = (stages.stages || []).filter((stage) => stage.status === "blocked");
  lines.push("");
  lines.push(blocked.length
    ? "محتاج منك: " + blocked.map((stage) => "المرحلة " + ar(stage.n) + " (" + stage.title + ") واقفة").join(" · ")
    : "مفيش حاجة محتاجة منك النهارده.");
  return lines.join("\n");
}

async function main() {
  const sites = await sitesBuilt();
  let stages = { title: "الخطة", stages: [] };
  let stageBlock = [];
  try {
    stages = loadStages();
    stageBlock = stageLines(stages);
  } catch (error) {
    stageBlock = ["المراحل: مقدرتش أقرا agent/stages.json (" + (error && error.message ? error.message : error) + ")"];
  }
  const text = buildText(sites, stageBlock, stages);
  const today = cairoDate();

  if (TEXT_ONLY) {
    console.log("(تجربة) التقرير مطبوع تحت — مفيش حفظ ومفيش دفع.\n");
    console.log(text);
    return;
  }

  const payload = {
    at: new Date().toISOString(),
    date: today,
    sites: sites,
    stages: stages.stages || [],
    text: text,
  };

  mkdirSync("reports/daily", { recursive: true });
  writeFileSync("reports/daily/latest.json", JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log("reports/daily/latest.json اتكتب — تقرير " + today);
  console.log(text);
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((error) => {
    console.log("فشل: " + (error && error.message ? error.message : error));
    process.exit(1);
  });
}
