import { providerOf } from "../workers/core/social/adapters.ts";
import { safeRequest } from "../workers/core/automation-fetch.ts";

const json = async (url, init = {}) => {
  try {
    const res = await safeRequest(url, { method: init.method || "GET", headers: init.headers || {}, body: init.body });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return { ok: res.ok, status: res.status, body: body == null ? { raw: String(text).slice(0, 200) } : body, text, headers: res.headers };
  } catch (error) {
    return { ok: false, status: 0, body: { error: "network", message: String(error && error.message || error) }, text: "", headers: { get: () => null } };
  }
};

const topic = process.argv[2] || "test-topic";
const provider = providerOf("ntfy", "topic");
console.log("provider?", Boolean(provider));
try {
  const res = await provider.check({ creds: { topic }, meta: {}, post: { title: "", caption: "hi" }, live: false, json, bytes: async () => ({}) });
  console.log("check:", JSON.stringify(res).slice(0, 400));
} catch (error) {
  console.log("THREW:", String(error && error.stack || error).slice(0, 800));
}
