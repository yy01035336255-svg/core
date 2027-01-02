/* اختبارات وحدة لـ assets/fb-rest.js — بدون شبكة وبدون Firebase.
   بنقارن النسخة المعدّلة (بترفع limit/orderBy للاستعلام) بالنسخة الحالية على main
   (اللي بتقص في الذاكرة بس) على نفس البيانات، ونتأكد إن النتيجة متطابقة.
   التشغيل: node fb-rest.test.mjs */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("./fb-rest.js", import.meta.url), "utf8");

/* نشيل بلوك الضغط من الكود عشان نبني "النسخة القديمة" بنفس الملف */
const PUSH_START = "    var memFilters = filters.some(";
const PUSH_END = "    /* الكاش أولًا.";
const a = SRC.indexOf(PUSH_START);
const b = SRC.indexOf(PUSH_END);
if (a < 0 || b < 0 || b < a) throw new Error("مش لاقي بلوك الضغط في الكود");
const LEGACY_SRC = SRC.slice(0, a) + SRC.slice(b);

/* ---------- بيانات وهمية ---------- */
const DATA = {
  watch_tasks: [
    { __id: "t1", id: "t1", title: "أ", created_at: "2027-01-01" },
    { __id: "t2", id: "t2", title: "ب", created_at: "2027-01-03" },
    { __id: "t3", id: "t3", title: "ج", created_at: "2027-01-02" },
    { __id: "t4", id: "t4", title: "د", created_at: "2027-01-05" },
    { __id: "t5", id: "t5", title: "ه", created_at: "2027-01-04" },
  ],
  kb_docs: [
    { __id: "d1", id: "d1", title: "doc x", n: 1 },
    { __id: "d2", id: "d2", title: "doc y", n: 2 },
    { __id: "d3", id: "d3", title: "doc xz", n: 3 },
  ],
};

function cmp(x, y) { return x === y ? 0 : (x > y ? 1 : -1); }

function applyWhere(row, o) {
  const v = row[o.col];
  switch (o.op) {
    case "==": return v === o.val;
    case "!=": return v !== o.val;
    case ">": return v > o.val;
    case ">=": return v >= o.val;
    case "<": return v < o.val;
    case "<=": return v <= o.val;
    case "in": return Array.isArray(o.val) && o.val.indexOf(v) > -1;
    default: return true;
  }
}

/* SDK وهمي بيحاكي دلالات فايرستور: orderBy بيستبعد اللي مالوش الحقل، limit بيقص على السيرفر */
function makeMods(log) {
  const fs = {
    collection(db, table) { return { table, ops: [] }; },
    query(ref, op) { return { table: ref.table, ops: (ref.ops || []).concat([op]) }; },
    where(col, op, val) { return { t: "where", col, op, val }; },
    orderBy(col, dir) { return { t: "orderBy", col, dir }; },
    limit(n) { return { t: "limit", n }; },
    async getDocs(ref) {
      const ops = ref.ops || [];
      log.push({ table: ref.table, ops: ops.map((o) => o.t + (o.col ? ":" + o.col : "") + (o.n ? ":" + o.n : "")) });
      let docs = (DATA[ref.table] || []).map((d) => ({ ...d }));
      for (const o of ops) if (o.t === "where") docs = docs.filter((d) => applyWhere(d, o));
      const ob = ops.filter((o) => o.t === "orderBy");
      if (ob.length) {
        const { col, dir } = ob[0];
        docs = docs.filter((d) => d[col] !== undefined && d[col] !== null);
        docs.sort((x, y) => cmp(x[col], y[col]) * (dir === "desc" ? -1 : 1));
      } else {
        docs.sort((x, y) => cmp(x.__id, y.__id));
      }
      const lm = ops.find((o) => o.t === "limit");
      if (lm) docs = docs.slice(0, lm.n);
      return {
        forEach(cb) {
          for (const d of docs) {
            const row = { ...d };
            delete row.__id;
            cb({ id: d.__id, data: () => row });
          }
        },
      };
    },
    getFirestore() { return { fake: true }; },
    doc() { return {}; },
    async setDoc() {},
    async deleteDoc() {},
  };
  return { app: { getApps: () => [{}], initializeApp: () => ({}) }, auth: { getAuth: () => ({ authStateReady: async () => {}, currentUser: {} }) }, fs };
}

function load(src, log) {
  const sandbox = { window: { YC_CONFIG: { firebase: { apiKey: "x" } } }, console, setTimeout, Promise };
  sandbox.window.YC_FB_MODS = makeMods(log);
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: "fb-rest.js" });
  return sandbox.window.YC.rest;
}

/* ---------- إطار اختبار صغير ---------- */
let pass = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fails.push(name + (extra ? " — " + extra : "")); console.log("✗ " + name + (extra ? " — " + extra : "")); }
}
function eq(name, x, y) {
  const sx = JSON.stringify(x), sy = JSON.stringify(y);
  ok(name, sx === sy, sx === sy ? "" : "new=" + sx.slice(0, 220) + " old=" + sy.slice(0, 220));
}

const run = async () => {
  /* 1) limit يوصل للاستعلام */
  {
    const log = [];
    const rest = load(SRC, log);
    await rest("/rest/v1/watch_tasks?select=id,title&limit=2");
    const ops = log[log.length - 1].ops;
    ok("limit وصل للاستعلام", ops.indexOf("limit:2") > -1, JSON.stringify(ops));
  }
  /* 2) orderBy على حقل واحد بيتبعت مع limit */
  {
    const log = [];
    const rest = load(SRC, log);
    await rest("/rest/v1/watch_tasks?order=created_at.desc&limit=3");
    const ops = log[log.length - 1].ops;
    ok("orderBy اتبعت للترتيب على حقل واحد", ops.indexOf("orderBy:created_at") > -1, JSON.stringify(ops));
    ok("limit اتبعت مع orderBy", ops.indexOf("limit:3") > -1, JSON.stringify(ops));
  }
  /* 3) الترتيب المركب: مفيش orderBy ومفيش limit */
  {
    const log = [];
    const rest = load(SRC, log);
    await rest("/rest/v1/watch_tasks?order=created_at.desc,title.asc&limit=2");
    const ops = log[log.length - 1].ops;
    ok("ترتيب مركب: مفيش orderBy", ops.filter((o) => o.indexOf("orderBy") === 0).length === 0, JSON.stringify(ops));
    ok("ترتيب مركب: مفيش limit على الاستعلام", ops.indexOf("limit:2") === -1, JSON.stringify(ops));
  }
  /* 4) فلتر في الذاكرة (ilike) بيمنع limit */
  {
    const log = [];
    const rest = load(SRC, log);
    await rest("/rest/v1/kb_docs?title=ilike.%25x%25&limit=1");
    const ops = log[log.length - 1].ops;
    ok("ilike: مفيش limit على الاستعلام", ops.indexOf("limit:1") === -1, JSON.stringify(ops));
  }
  /* 5) offset بيمنع limit */
  {
    const log = [];
    const rest = load(SRC, log);
    await rest("/rest/v1/watch_tasks?offset=1&limit=2");
    const ops = log[log.length - 1].ops;
    ok("offset: مفيش limit على الاستعلام", ops.indexOf("limit:2") === -1, JSON.stringify(ops));
  }
  /* 6) من غير limit خالص: مفيش أي ضغط */
  {
    const log = [];
    const rest = load(SRC, log);
    await rest("/rest/v1/watch_tasks?select=id");
    const ops = log[log.length - 1].ops;
    ok("بدون limit: الاستعلام زي ما هو", ops.length === 0, JSON.stringify(ops));
  }

  /* ---------- تكافؤ النتيجة قبل/بعد ---------- */
  const CASES = [
    "/rest/v1/watch_tasks?select=id,title&order=created_at.desc&limit=3",
    "/rest/v1/watch_tasks?select=id,title&order=created_at.asc&limit=4",
    "/rest/v1/watch_tasks?limit=2",
    "/rest/v1/watch_tasks?limit=50",
    "/rest/v1/watch_tasks?order=created_at.desc&limit=5",
    "/rest/v1/watch_tasks?order=created_at.desc,title.asc&limit=2",
    "/rest/v1/watch_tasks?offset=1&limit=2&order=created_at.desc",
    "/rest/v1/kb_docs?title=ilike.%25x%25&limit=2",
    "/rest/v1/kb_docs?select=id&n=gte.2&limit=1",
    "/rest/v1/watch_tasks",
  ];
  for (const q of CASES) {
    const logN = [], logO = [];
    const restN = load(SRC, logN), restO = load(LEGACY_SRC, logO);
    const n = await restN(q), o = await restO(q);
    eq("نفس النتيجة: " + q.replace("/rest/v1/", ""), n, o);
  }

  /* 7) حالة معروفة الفرق: مستند مالوش حقل الترتيب + limit أكبر من عدد اللي عندهم الحقل.
     الفرق ده مقصود ومسجّل: orderBy في فايرستور بيستبعد المستندات اللي مالها الحقل. */
  {
    DATA.watch_tasks.push({ __id: "t6", id: "t6", title: "و" }); // بدون created_at
    const logN = [], logO = [];
    const q = "/rest/v1/watch_tasks?select=id&order=created_at.desc&limit=6";
    const n = await load(SRC, logN)(q), o = await load(LEGACY_SRC, logO)(q);
    ok("مستند بدون حقل الترتيب: الفرق معروف ومقصود (orderBy بيستبعد)", JSON.stringify(n) !== JSON.stringify(o),
      "new=" + JSON.stringify(n) + " old=" + JSON.stringify(o));
    DATA.watch_tasks.pop();
  }

  console.log("\nنتيجة: " + pass + " نجح، " + fails.length + " فشل");
  if (fails.length) { console.log(fails.map((f) => " - " + f).join("\n")); process.exit(1); }
};

run().catch((e) => { console.error("خطأ في التشغيل:", e); process.exit(2); });
