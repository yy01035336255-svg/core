/* بينسخ ملفات الأكاديمية (اللي فوق مجلد desktop) جوه web/ قبل البناء،
   عشان الحزمة تبقى مستقلة ومفيهاش مسارات برّه. */
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, "web");
const SKIP = new Set(["desktop", "node_modules", "release", ".git"]);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

let files = 0, bytes = 0;
for (const entry of fs.readdirSync(SRC, { withFileTypes: true })) {
  if (SKIP.has(entry.name)) continue;
  const from = path.join(SRC, entry.name);
  const to = path.join(OUT, entry.name);
  fs.cpSync(from, to, { recursive: true });
  if (entry.isFile()) { files++; bytes += fs.statSync(from).size; }
  else {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; }
    });
    walk(from);
  }
}
console.log("web/ جاهز: " + files + " ملف · " + Math.round(bytes / 1024) + " كيلوبايت");
