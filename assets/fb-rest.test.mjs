/* اختبارات وحدة لـ assets/fb-rest.js — بدون شبكة وبدون Firebase.
   بنقارن النسخة المعدّلة (بترفع limit/orderBy للاستعلام + إعادة قراءة عند النقص)
   بالنسخة الحالية على main (اللي بتقص في الذاكرة بس) على نفس البيانات.
   التشغيل: node fb-rest.test.mjs */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("./fb-rest.js", import.meta.url), "utf8");

/* نبني "النسخة القديمة" من نفس الملف: نشيل بلوك الضغط وبلوك إعادة القراءة */
const PUSH_START = "    /* الحد والترتيب على السيرفر";
const PUSH_END = "    /* الكاش أولًا.";
const FB_START = "    /* FB_PUSH_FALLBACK_BEGIN";
const FB_END = "    /* FB_PUSH_FALLBACK_END */";
function cut(src, a, b) {
  const i = src.indexOf(a), j = src.indexOf(b);
  if (i < 0 || j < 0 || j < i) throw new Error("مش لاقي البلوك: " + a.slice(0, 40));
  return src.slice(0, i) + src.slice(j);
}
let LEGACY_SRC = cut(SRC, PUSH_START, PUSH_END);
LEGACY_SRC = cut(LEGACY_SRC, FB_START, FB_END);
LEGACY_SRC = LEGACY_SRC.replace("    if (params.limit) rows = rows.slice(0, lim);",
  "    var lim = params.limit ? Math.floor(Number(params.limit)) : 0;\n    if (params.limit) rows = rows.slice(0, lim);");
if (LEGACY_SRC.indexOf("pushLimit") > -1 || LEGACY_SRC.indexOf("if (pushOrder") > -1) throw new Error("نسخة المقارنة لسه فيها كود الضغط");

/* ---------- بيانات وهمية ---------- */
function freshData() {
  return {
    watch_tasks: [
      { __id: "t1", id: "t1", title: "أ", created_at: "2027-01-01" },
      { __id: "t2", id: "t2", title: "ب", created_at: "2027-01-03" },
      { __id: "t3", id: "t3", title: "ج", created_at: "2027-01-02" },
      { __id: "t4", id: "t4", title: "د", created_at: "2027-01-05" },
      { __id: "t5", id: "t5", title: "ه", created_at: "2027-01-04" },
    ],
    page_watch: [
      { __id: "p1", id: "p1", kind: "page_watch", created_at: "2027-01-01" },
      { __id: "p2", id: "p2", kind: "page_watch", created_at: "2027-01-04" },
      { __id: "p3", id: "p3", kind: "page_watch", created_at: "2027-01-02" },
      { __id: "p4", id: "p4", kind: "other", created_at: "2027-01-03" },
    ],
    pharmacy: [
      { __id: "m1", id: "m1", name: "أ", stock: 1 },
      { __id: "m2", id: "m2", name: "ب", stock: 2 },
      { __id: "m3", id: "m3", name: "ج", stock: 3 },
      { __id: "m4", id: "m4", stock: 4 },
      { __id: "m5", id: "m5", name: "د", stock: 5 },
    ],
    kb_docs: [
      { __id: "d1", id: "d1", title: "doc x", n: 1 },
      { __id: "d2", id: "d2", title: "doc y", n: 2 },
      { __id: "d3", id: "d3", title: "doc xz", n: 3 },
    ],
  };
}
let DATA = freshData();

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
      log.push({ table: ref.table, ops: ops.map((o) => o.t + (o.col ? ":" + o.col : "") + (o.n !== undefined ? ":" + o.n : "")) });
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

function load(src, log, opts = {}) {
  const host = opts.host || "localhost";
  const sandbox = { window: { YC_CONFIG: { firebase: { apiKey: "x" } } }, console, setTimeout, Promise, location: { hostname: host } };
  if (opts.seam !== false) { sandbox.window.__YC_TEST__ = true; sandbox.window.YC_FB_MODS = makeMods(log); }
  else { sandbox.window.__YC_TEST__ = true; sandbox.window.YC_FB_MODS = makeMods(log); } /* نفس الحقن، والفرق في الـhost */
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: "fb-rest.js" });
  return sandbox.window.YC.rest;
}

let pass = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fails.push(name + (extra ? " — " + extra : "")); console.log("✗ " + name + (extra ? " — " + extra : "")); }
}
function eq(name, x, y) {
  const sx = JSON.stringify(x), sy = JSON.stringify(y);
  ok(name, sx === sy, sx === sy ? "" : "new=" + sx.slice(0, 240) + " old=" + sy.slice(0, 240));
}
const lastOps = (log) => log[log.length - 1].ops;

const run = async () => {
  /* 1) limit يوصل للاستعلام */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/watch_tasks?select=id,title&limit=2");
    ok("limit وصل للاستعلام", lastOps(log).indexOf("limit:2") > -1, JSON.stringify(log));
  }
  /* 2) orderBy على حقل واحد بدون فلتر */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/watch_tasks?order=created_at.desc&limit=3");
    const ops = lastOps(log);
    ok("orderBy اتبعت (حقل واحد بدون فلتر)", ops.indexOf("orderBy:created_at") > -1, JSON.stringify(ops));
    ok("limit اتبعت مع orderBy", ops.indexOf("limit:3") > -1, JSON.stringify(ops));
  }
  /* 3) فلتر + ترتيب: مفيش ضغط خالص (فهرس مركب) */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/page_watch?kind=eq.page_watch&order=created_at.desc&limit=2");
    const ops = lastOps(log);
    ok("فلتر + ترتيب: مفيش orderBy على الاستعلام", ops.filter((o) => o.indexOf("orderBy") === 0).length === 0, JSON.stringify(ops));
    ok("فلتر + ترتيب: مفيش limit على الاستعلام", ops.indexOf("limit:2") === -1, JSON.stringify(ops));
  }
  /* 4) ترتيب مركب: مفيش ضغط */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/watch_tasks?order=created_at.desc,title.asc&limit=2");
    const ops = lastOps(log);
    ok("ترتيب مركب: مفيش orderBy", ops.filter((o) => o.indexOf("orderBy") === 0).length === 0, JSON.stringify(ops));
    ok("ترتيب مركب: مفيش limit", ops.indexOf("limit:2") === -1, JSON.stringify(ops));
  }
  /* 5) فلتر في الذاكرة (ilike) بيمنع limit */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/kb_docs?title=ilike.%25x%25&limit=1");
    ok("ilike: مفيش limit على الاستعلام", lastOps(log).indexOf("limit:1") === -1, JSON.stringify(log));
  }
  /* 6) offset بيمنع limit */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/watch_tasks?offset=1&limit=2");
    ok("offset: مفيش limit على الاستعلام", lastOps(log).indexOf("limit:2") === -1, JSON.stringify(log));
  }
  /* 7) من غير limit خالص */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/watch_tasks?select=id");
    ok("بدون limit: الاستعلام زي ما هو", lastOps(log).length === 0, JSON.stringify(log));
  }
  /* 8) limit عشري */
  {
    const log = [];
    await load(SRC, log)("/rest/v1/watch_tasks?limit=2.7");
    ok("limit عشري 2.7 اتحول 2", lastOps(log).indexOf("limit:2") > -1, JSON.stringify(log));
  }
  /* 9) مستند مالوش حقل الترتيب: إعادة قراءة بدون ضغط والنتيجة مطابقة */
  {
    DATA = freshData();
    DATA.watch_tasks.push({ __id: "t6", id: "t6", title: "و" }); /* بدون created_at */
    const logN = [], logO = [];
    const q = "/rest/v1/watch_tasks?select=id,title&order=created_at.desc&limit=6";
    const n = await load(SRC, logN)(q);
    const o = await load(LEGACY_SRC, logO)(q);
    eq("صف مالوش الحقل: النتيجة مطابقة للأصل", n, o);
    ok("صف مالوش الحقل: حصلت إعادة قراءة بدون ضغط", logN.length === 2 && logN[1].ops.length === 0, JSON.stringify(logN));
    DATA = freshData();
  }
  /* 9ب) ترتيب تصاعدي مع صف مالوش الحقل: مفيش orderBy على السيرفر والنتيجة مطابقة */
  {
    DATA = freshData();
    const logN = [], logO = [];
    const q = "/rest/v1/pharmacy?order=name.asc&limit=3";
    const n = await load(SRC, logN)(q);
    const o = await load(LEGACY_SRC, logO)(q);
    ok("تصاعدي: مفيش orderBy على الاستعلام", lastOps(logN).filter((x) => x.indexOf("orderBy") === 0).length === 0, JSON.stringify(logN));
    eq("تصاعدي مع صف بدون الحقل: النتيجة مطابقة للأصل", n, o);
    ok("تصاعدي: الصف بدون الاسم أول واحد زي الأصل", JSON.stringify(n[0]) === JSON.stringify({ id: "m4", stock: 4 }), JSON.stringify(n));
  }
  /* 9ج) limit=0 و limit=abc بيرجّعوا فاضي زي الأصل */
  {
    DATA = freshData();
    const z = await load(SRC, [])("/rest/v1/watch_tasks?limit=0");
    const zl = await load(LEGACY_SRC, [])("/rest/v1/watch_tasks?limit=0");
    ok("limit=0 بيرجّع فاضي", Array.isArray(z) && z.length === 0, JSON.stringify(z));
    eq("limit=0 مطابق للأصل", z, zl);
    const a = await load(SRC, [])("/rest/v1/watch_tasks?limit=abc");
    const al = await load(LEGACY_SRC, [])("/rest/v1/watch_tasks?limit=abc");
    ok("limit=abc بيرجّع فاضي", Array.isArray(a) && a.length === 0, JSON.stringify(a));
    eq("limit=abc مطابق للأصل", a, al);
  }
  /* 10) فتحة الاختبار مقفولة بره localhost */
  {
    const log = [];
    let rejected = false;
    try { await load(SRC, log, { host: "mr-youssef.pages.dev" })("/rest/v1/watch_tasks?limit=1"); }
    catch (e) { rejected = true; }
    ok("YC_FB_MODS مقفولة بره localhost", rejected && log.length === 0, "rejected=" + rejected + " fakeCalls=" + log.length);
  }

  /* ---------- تكافؤ النتيجة قبل/بعد ---------- */
  DATA = freshData();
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
    "/rest/v1/page_watch?kind=eq.page_watch&order=created_at.desc&limit=2",
    "/rest/v1/page_watch?kind=eq.page_watch&limit=2",
    "/rest/v1/pharmacy?order=name.asc&limit=3",
    "/rest/v1/pharmacy?order=name.desc&limit=3",
    "/rest/v1/watch_tasks?limit=0",
    "/rest/v1/watch_tasks?limit=abc",
    "/rest/v1/watch_tasks",
  ];
  for (const q of CASES) {
    const n = await load(SRC, [])(q);
    const o = await load(LEGACY_SRC, [])(q);
    eq("نفس النتيجة: " + q.replace("/rest/v1/", ""), n, o);
  }

  console.log("\nنتيجة: " + pass + " نجح، " + fails.length + " فشل");
  if (fails.length) { console.log(fails.map((f) => " - " + f).join("\n")); process.exit(1); }
};

run().catch((e) => { console.error("خطأ في التشغيل:", e); process.exit(2); });
