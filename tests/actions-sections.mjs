/* اختبار أفعال الأقسام الجديدة: بتتسجّل، وبتنفّذ فعلًا، وبتكتب بنفس شكل الشاشة.
   التشغيل: node tests/actions-sections.mjs */
import fs from "node:fs";
import vm from "node:vm";

let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log("PASS " + name);
  else { fail += 1; console.log("FAIL " + name + (extra ? " — " + extra : "")); }
}

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    key: (i) => Array.from(m.keys())[i] ?? null,
    get length() { return m.size; }
  };
}

const calls = [];
let nextRows = [];
globalThis.localStorage = makeStorage();
globalThis.sessionStorage = makeStorage();
globalThis.PH = {};
globalThis.YC = {
  rest: (path, opts) => {
    calls.push({ path, opts });
    if (opts && opts.method) return Promise.resolve([]);
    return Promise.resolve(nextRows);
  }
};

for (const f of ["assets/actions.js", "assets/actions-sections.js"]) {
  vm.runInThisContext(fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
}

const A = globalThis.PH.actions;
ok("actions loaded", !!A && typeof A.run === "function");

/* كل فعل صيدلية مسجّل وجاهز */
["pharmacy.list", "pharmacy.add", "pharmacy.low", "pharmacy.suppliers", "pharmacy.salesToday"]
  .forEach((id) => {
    const a = A.get(id);
    ok("registered " + id, !!a && a.enabled === true, a ? a.reason : "missing");
    ok("arabic section name " + id, !!a && a.sectionName === "الصيدلية", a && a.sectionName);
  });

/* قايمة فاضية */
nextRows = [];
let r = await A.run("pharmacy.list", {});
ok("list empty", r.ok === true && /مفيها/.test(r.text), r.text);

/* قايمة فيها أصناف */
nextRows = [{ id: "a", name: "بنادول", qty: 3, price: 25 }, { id: "b", name: "عسل", qty: 40, price: 90 }];
r = await A.run("pharmacy.list", {});
ok("list two", r.ok === true && /بنادول/.test(r.text) && /عسل/.test(r.text), r.text);

/* أقل من الحد */
r = await A.run("pharmacy.low", { min: 5 });
ok("low filters", r.ok === true && /بنادول/.test(r.text) && !/عسل/.test(r.text), r.text);

/* إضافة صنف جديد → POST على نفس المجموعة */
calls.length = 0;
nextRows = [];
r = await A.run("pharmacy.add", { name: "فول", price: 12, qty: 7, unit: "علبة" });
ok("add new ok", r.ok === true, r.text);
const post = calls.find((c) => c.opts && c.opts.method === "POST");
ok("add POST to pharmacy_items", !!post && post.path === "/rest/v1/pharmacy_items", post && post.path);
const row = post && post.opts.body && post.opts.body[0];
ok("add row shape", !!row && row.name === "فول" && row.price === 12 && row.qty === 7 && row.unit === "علبة" && !!row.id, JSON.stringify(row));

/* صنف موجود → PATCH مش POST */
calls.length = 0;
nextRows = [{ id: "a", name: "فول", qty: 7 }];
r = await A.run("pharmacy.add", { name: "فول", qty: 3 });
ok("add existing merges", r.ok === true && /بقت 10/.test(r.text), r.text);
const patch = calls.find((c) => c.opts && c.opts.method === "PATCH");
ok("add PATCH existing", !!patch && /id=eq\.a/.test(patch.path) && patch.opts.body.qty === 10, patch && patch.path);

/* مبيعات النهاردة */
nextRows = [{ id: "s1", at: "2026-12-28T10:00:00.000Z", total: 100, voided: false },
            { id: "s2", at: "2026-12-28T11:00:00.000Z", total: 50, voided: true }];
r = await A.run("pharmacy.salesToday", {});
ok("sales excludes voided", r.ok === true && /100/.test(r.text) && r.data.total === 100, r.text);

/* الموردين */
nextRows = [{ id: "s", name: "شركة الدواء", phone: "0100" }];
r = await A.run("pharmacy.suppliers", {});
ok("suppliers", r.ok === true && /شركة الدواء/.test(r.text), r.text);


/* ---------- المركز وعدّاد الاستخدام ---------- */
globalThis.CoreSites = {
  list: () => [{ id: "pharmacy", ar: "الصيدلية" }, { id: "hub", ar: "المركز" }],
  isOpen: (id) => { const st = JSON.parse(globalThis.localStorage.getItem("hub.state") || "{}"); return !(st.closed && st.closed[id]); },
  setOpen: (id, open) => {
    const st = JSON.parse(globalThis.localStorage.getItem("hub.state") || "{}");
    st.closed = st.closed || {};
    if (open) delete st.closed[id]; else st.closed[id] = true;
    globalThis.localStorage.setItem("hub.state", JSON.stringify(st));
    return true;
  }
};
let r2 = await A.run("hub.programs", {});
ok("hub.programs lists", r2.ok === true && /الصيدلية/.test(r2.text), r2.text);
r2 = await A.run("hub.toggle", { id: "الصيدلية", open: false });
ok("hub.toggle closes", r2.ok === true && r2.data.open === false, r2.text);
ok("hub.state persisted", /"pharmacy":true/.test(globalThis.localStorage.getItem("hub.state") || ""), globalThis.localStorage.getItem("hub.state"));
r2 = await A.run("hub.toggle", { id: "الصيدلية", open: true });
ok("hub.toggle opens", r2.ok === true && r2.data.open === true, r2.text);
r2 = await A.run("hub.toggle", { id: "مفيش", open: true });
ok("hub.toggle unknown", r2.ok === false, r2.text);

const d = new Date();
const day = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
globalThis.localStorage.setItem("core.usage.v1", JSON.stringify({ days: { [day]: { gemini: { req: 4, total: 900 }, groq: { req: 1, total: 100 } } } }));
r2 = await A.run("usage.today", {});
ok("usage.today sums", r2.ok === true && r2.data.req === 5 && r2.data.total === 1000, r2.text);
globalThis.localStorage.setItem("core.usage.budget", "500");
r2 = await A.run("usage.budget", {});
ok("usage.budget reads", r2.ok === true && r2.data.budget === 500, r2.text);
r2 = await A.run("usage.budget", { amount: 1200 });
ok("usage.budget writes", r2.ok === true && globalThis.localStorage.getItem("core.usage.budget") === "1200", r2.text);


/* ---------- المحتوى وافحص نظامي والإيجنت ---------- */
globalThis.YC.data = globalThis.YC.data || {};
globalThis.YC.data.tenant = () => "t1";
let r3 = await A.run("content.pipe", {});
ok("content.pipe reads defaults", r3.ok === true && /الفكرة/.test(r3.text), r3.text);
r3 = await A.run("content.stage", { stage: "الصوت", on: false });
ok("content.stage writes", r3.ok === true && r3.data.voice === false, r3.text);
ok("content.pipe persisted", /"voice":false/.test(globalThis.localStorage.getItem("t:t1:content.pipe") || ""), globalThis.localStorage.getItem("t:t1:content.pipe"));
r3 = await A.run("content.stage", { stage: "مش_موجود" });
ok("content.stage rejects unknown", r3.ok === false, r3.text);

globalThis.localStorage.setItem("t:t1:syscheck.report.v1", JSON.stringify({ at: "2026-12-28", score: 92, issues: [{}, {}] }));
r3 = await A.run("syscheck.report", {});
ok("syscheck.report reads", r3.ok === true && /92/.test(r3.text) && /2/.test(r3.text), r3.text);
globalThis.localStorage.setItem("t:t1:syscheck.leads.v1", JSON.stringify([{ name: "أحمد" }, { name: "منى" }]));
r3 = await A.run("syscheck.leads", {});
ok("syscheck.leads lists", r3.ok === true && /أحمد/.test(r3.text), r3.text);

globalThis.localStorage.setItem("t:t1:agent.orch.v1", JSON.stringify({ at: "2026-12-28T20:00", tasks: [{}, {}, {}], status: "done" }));
r3 = await A.run("agent.lastRun", {});
ok("agent.lastRun reads", r3.ok === true && /3/.test(r3.text), r3.text);
globalThis.localStorage.setItem("t:t1:agent.orch.history.v1", JSON.stringify([{ at: "a", status: "done" }, { at: "b", status: "failed" }]));
r3 = await A.run("agent.history", {});
ok("agent.history lists", r3.ok === true && /2/.test(r3.text), r3.text);


/* ---------- المخزن · التصدير · الاستوديو · المحرر · الأكاديمية · القواعد ---------- */
["storehouse.state","storehouse.activate","export.list","export.add","studio.projects","editor.projects","academy.progress","rules.list","rules.add"]
  .forEach((id) => { const a = A.get(id); ok("registered " + id, !!a && a.enabled === true, a ? a.reason : "missing"); });

globalThis.localStorage.setItem("t:t1:core.storehouse.v1", JSON.stringify({ active: { pharmacy: true } }));
let r4 = await A.run("storehouse.state", {});
ok("storehouse.state reads", r4.ok === true && /pharmacy/.test(r4.text), r4.text);
r4 = await A.run("storehouse.activate", { id: "noor", active: true });
ok("storehouse.activate adds", r4.ok === true && /"noor":true/.test(globalThis.localStorage.getItem("t:t1:core.storehouse.v1") || ""), globalThis.localStorage.getItem("t:t1:core.storehouse.v1"));

globalThis.localStorage.setItem("t:t1:core.export.items.v1", JSON.stringify([{ name: "عسل", qty: 2, price: 90, total: 180 }]));
r4 = await A.run("export.list", {});
ok("export.list sums", r4.ok === true && /180/.test(r4.text), r4.text);
r4 = await A.run("export.add", { name: "سكر", qty: 3, price: 10 });
ok("export.add computes total", r4.ok === true && r4.data.total === 30, JSON.stringify(r4.data));

globalThis.localStorage.setItem("t:t1:studio.projects.v1", JSON.stringify([{ id: "p1", name: "متجر", updated: "2026-12-28" }]));
r4 = await A.run("studio.projects", {});
ok("studio.projects lists", r4.ok === true && /متجر/.test(r4.text), r4.text);

globalThis.localStorage.setItem("t:t1:mry.editor.v1", JSON.stringify({ projects: [{ id: "e1", name: "موقع", files: [{}, {}] }] }));
r4 = await A.run("editor.projects", {});
ok("editor.projects lists", r4.ok === true && /2 ملف/.test(r4.text), r4.text);

globalThis.localStorage.setItem("t:t1:academy.progress.v1", JSON.stringify({ lessons: { a: true, b: true }, exam: { x: { passed: true }, y: { passed: false } }, name: "يوسف" }));
r4 = await A.run("academy.progress", {});
ok("academy.progress counts", r4.ok === true && r4.data.lessons === 2 && r4.data.passed === 1 && /يوسف/.test(r4.text), r4.text);

globalThis.localStorage.setItem("t:t1:agent.rules.v1", JSON.stringify([{ id: 1, text: "اسأل قبل الحذف", why: "خطر" }]));
r4 = await A.run("rules.list", {});
ok("rules.list reads", r4.ok === true && /اسأل قبل الحذف/.test(r4.text), r4.text);
r4 = await A.run("rules.add", { text: "متبعتش من غير إذن", why: "تمثيل" });
ok("rules.add appends", r4.ok === true && r4.data.id === 2, JSON.stringify(r4.data));
r4 = await A.run("rules.add", { text: "متبعتش من غير إذن" });
ok("rules.add dedupes", r4.ok === true && /موجودة/.test(r4.text), r4.text);

console.log(fail ? "\n" + fail + " FAILED" : "\nALL PASS");
process.exit(fail ? 1 : 0);
