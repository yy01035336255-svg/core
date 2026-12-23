// بيطبّق طلبات وكيل البناء من طابور build_queue (قراءة بس، مسارات ومحتوى ملفات).
// بيتشغّل جوه GitHub Actions، والفحص بيحصل قبل الدفع: لو الاختبار فشل، مفيش نشر.

import fs from "node:fs";
import path from "node:path";

const SB = "https://jbmhwoxrvcokvsaerlla.supabase.co";
const KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";

const ALLOWED = [/^index\.html$/, /^assets\/[a-z0-9-]+\.(js|css)$/, /^assets\/changelog\.json$/, /^README\.md$/];
const BLOCKED = [/^\.github\//, /^gateway\//, /^automation\//, /\.env/i, /secret/i, /worker/i];

const response = await fetch(SB + "/rest/v1/build_queue?select=id,path,content&order=created_at.asc", {
  headers: { apikey: KEY, Authorization: "Bearer " + KEY, Accept: "application/json" },
});
if (!response.ok) {
  console.log("queue read failed: HTTP " + response.status);
  process.exit(1);
}
const rows = await response.json();
console.log("queued patches: " + rows.length);
if (!rows.length) process.exit(0);

const written = [];
for (const row of rows) {
  const rel = String(row.path || "").replace(/^\/+/, "");
  if (BLOCKED.some((re) => re.test(rel)) || !ALLOWED.some((re) => re.test(rel))) {
    console.log("SKIP (not allowed): " + rel);
    continue;
  }
  const full = path.join(process.cwd(), rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, String(row.content || ""), "utf8");
  written.push(rel + " (" + row.id + ")");
  console.log("wrote " + rel);
}

if (!written.length) {
  console.log("nothing allowed to write");
  process.exit(1);
}
fs.writeFileSync("/tmp/build-written.txt", written.join("\n"), "utf8");
