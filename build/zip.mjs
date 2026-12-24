#!/usr/bin/env node
/* ============================================================
   زيب المنصة — مستر يوسف
   ------------------------------------------------------------
   بيلف مجلد dist كله ويطلّع ملف ZIP واحد (dist/platform.zip)
   بيتنزّل من لينك واحد وبيشتغل بعد الفك: تفتح index.html وخلاص.
   الزيب بدون ضغط (store) — بيشتغل على أي فاكك، والمساحة قريبة من الأصل.
   الاستخدام: node build/zip.mjs  (أو بيندرج تلقائي من build/pack.mjs)
   ============================================================ */
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function walk(dir, base, out) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, base, out);
    else out.push({ full, name: relative(base, full).split(sep).join("/"), size: st.size });
  }
  return out;
}

function zipFiles(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const f of files) {
    const data = readFileSync(f.full);
    const nameBytes = Buffer.from(f.name, "utf8");
    const crc = crc32(data);

    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);
    locals.push(local, data);

    const cen = Buffer.alloc(46 + nameBytes.length);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBytes.length, 28);
    cen.writeUInt32LE(offset, 42);
    nameBytes.copy(cen, 46);
    centrals.push(cen);

    offset += local.length + data.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, centralBuf, end]);
}

export function zipDist(distDir) {
  const files = walk(distDir, distDir, []).filter((f) => !/platform\.zip$/.test(f.name));
  files.sort((a, b) => (a.name < b.name ? -1 : 1));
  const buf = zipFiles(files);
  const out = join(distDir, "platform.zip");
  writeFileSync(out, buf);
  const meta = {
    at: new Date().toISOString(),
    files: files.length,
    bytes: buf.length,
    unzipped: files.reduce((n, f) => n + f.size, 0),
    link: "platform.zip"
  };
  writeFileSync(join(distDir, "platform.json"), JSON.stringify(meta, null, 2) + "\n");
  return meta;
}

if (process.argv[1] && process.argv[1].endsWith("zip.mjs")) {
  const dist = join(root, "dist");
  const meta = zipDist(dist);
  console.log("زيب المنصة جاهز: " + meta.files + " ملف، " + (meta.bytes / 1048576).toFixed(2) + " ميجا");
}
