/* اختبار طبقة المزامنة: أي مفتاح قسم بيوصل السيرفر، والسقف بيمنع الصف الكبير
   من غير ما يفشل في صمت.
   التشغيل: node tests/data-api-kv.mjs */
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
globalThis.localStorage = makeStorage();
globalThis.sessionStorage = makeStorage();
globalThis.addEventListener = () => {};
globalThis.YC = {
  rest: (path, opts) => { calls.push({ path, opts }); return Promise.resolve([]); }
};

const src = fs.readFileSync(new URL("../assets/data-api.js", import.meta.url), "utf8");
vm.runInThisContext(src, { filename: "data-api.js" });

const D = globalThis.YC.data;
ok("layer loaded", !!D && !!D.version, D && D.version);

/* المفاتيح اللي كانت بتضيع على الجهاز */
["stock.suppliers", "stock.cost", "stock.discount", "pharmacy.v2",
 "hub.pins.v1", "hub.theme.v1", "files.last", "files.merge", "files.table",
 "content.pipe", "academyAdmin.draft.v1", "agent.orch.v1",
 "agent.orch.history.v1", "almostashar.push.on"
].forEach((k) => ok("isKv(" + k + ")", D.isKv(k) === true));

/* مقدمة متغيّرة */
ok("prefix content.last.abc", D.isKv("content.last.abc") === true);
ok("prefix content.last.", D.isKv("content.last.") === true);

/* ممنوع يتزامن */
["academyAdmin.cache.v1", "core.keys.v1", "path.gh.token", "core.auth.session", "agent.session.v1"]
  .forEach((k) => ok("blocked(" + k + ")", D.isKv(k) === false));

/* الصف الصغير بيتبعت */
calls.length = 0;
const small = await D.kvSet("stock.suppliers", [{ item: "عسل", supplier: "س", price: 90 }], "g");
ok("small kvSet ok", small && small.ok === true, JSON.stringify(small));
ok("small kvSet reached API", calls.length === 1 && /tool_state/.test(calls[0].path), JSON.stringify(calls));

/* الصف الكبير بيترفض بصوت عالي */
calls.length = 0;
const big = await D.kvSet("pharmacy.v2", { blob: "x".repeat(400000) }, "g");
ok("big kvSet refused", big && big.ok === false && big.error === "too_large", JSON.stringify(big));
ok("big kvSet did not hit API", calls.length === 0);
const st = D.status();
ok("status reports skipped", Array.isArray(st.skipped) && st.skipped.indexOf("pharmacy.v2") > -1, JSON.stringify(st.skipped));

console.log(fail ? "\n" + fail + " FAILED" : "\nALL PASS");
process.exit(fail ? 1 : 0);
