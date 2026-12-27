/* ============================================================
   محرك تنفيذ الأتمتة — مستر يوسف
   ------------------------------------------------------------
   بياخد ووركفلو (عُقد + وصلات)، يبدأ من الـtrigger، يمشي عقدة
   عقدة، يمرّر المخرج من عقدة لللي بعدها، ويسجّل نتيجة كل عقدة
   (نجح/فشل، المخرج، المدة، الخطأ، عدد المحاولات).

   قواعد ثابتة:
   - مفيش eval ولا new Function ولا import ديناميكي — البيانات بس.
   - ممنوع أي عنوان داخلي (127.0.0.1 / 169.254.169.254 / *.local).
   - أي مفتاح أو توكن بيتشال من أي مخرج قبل ما يتسجّل.
   - حدود على حجم المخرج، عدد العُقد، وعدد الخطوات.
   الملف ده بيشتغل زي ما هو في المتصفح وفي الـWorker.
   ============================================================ */

export const ENGINE_VERSION = "1.0.0";

export const DEFAULT_LIMITS = {
  maxNodes: 100,        // أقصى عدد عُقد في الووركفلو
  maxSteps: 200,        // أقصى عدد خطوات تنفيذ (بيمنع اللف المفتوح)
  maxNodeMs: 20000,     // أقصى وقت لعقدة واحدة
  maxRunMs: 45000,      // أقصى وقت للتشغيل كله
  maxOutputChars: 100000, // أقصى حجم لمخرج عقدة واحدة
  maxTotalChars: 400000,  // أقصى حجم لكل المخرجات في التشغيل
  maxRetries: 3,        // أقصى عدد محاولات إضافية للعقدة
  maxLoopItems: 20,     // أقصى عدد عناصر بتلف عليها عقدة loop في التشغيل الواحد
  maxBackoffMs: 5000,
};

/* ------------------------------------------------------------
   خطأ المحرك — الرسالة بالعربي وواضحة للمستخدم
   ------------------------------------------------------------ */
export class EngineError extends Error {
  constructor(message, code = "engine_error", extra = {}) {
    super(message);
    this.name = "EngineError";
    this.code = code;
    this.extra = extra;
  }
}

const nowISO = () => new Date().toISOString();
const safeString = (value, max = 400) => String(value == null ? "" : value).slice(0, max);

/* ------------------------------------------------------------
   الأمان: فحص الروابط قبل أي نداء شبكة
   ------------------------------------------------------------ */
const BLOCKED_PORTS = ["", "80", "443", "8080", "8443"];

/* الـworker مابيقدرش ينده نفسه — النداء الذاتي بيرجع 404 مضلّل، فبنقولها بالعربي */
export const SELF_HOSTS = ["core.yy01035336255.workers.dev"];

export function blockedIp(ip) {
  const v = String(ip || "").trim().toLowerCase();
  if (!v) return true;
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.indexOf(":") > -1) {
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true;
    if (v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return blockedIp(v.slice(7));
    return false;
  }
  return true;
}

export function blockedHost(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan")) return true;
  if (h === "metadata" || h === "metadata.google.internal") return true;
  if (/^[\d.]+$/.test(h) || h.indexOf(":") > -1) return blockedIp(h);
  return false;
}

/** بيرجّع الرابط لو سليم، وبيرمي EngineError لو ممنوع. */
export function checkUrl(value) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) throw new EngineError("العقدة محتاجة رابط (url) وانت مكتبتهوش.", "bad_url");
  if (raw.length > 1000) throw new EngineError("الرابط طويل أوي.", "bad_url");
  let u;
  try { u = new URL(raw); } catch { throw new EngineError("الرابط مش صح: " + safeString(raw, 120), "bad_url"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new EngineError("لازم الرابط يبدأ بـ http أو https — " + u.protocol + " مش مسموح.", "bad_url");
  }
  if (u.username || u.password) throw new EngineError("ممنوع تحط اسم مستخدم أو كلمة سر جوه الرابط.", "bad_url");
  if (SELF_HOSTS.indexOf(u.hostname.toLowerCase()) > -1) {
    throw new EngineError("الرابط ده بيشاور على الـworker نفسه، والـworker مابيقدرش ينده نفسه. حطّ عنوان عام بدلُه (مثلاً https://api.open-meteo.com/v1/forecast?latitude=30.04&longitude=31.24&current=temperature_2m).", "self_call");
  }
  if (blockedHost(u.hostname)) throw new EngineError("العنوان ده داخلي أو محجوب: " + u.hostname, "blocked_host");
  if (BLOCKED_PORTS.indexOf(u.port) === -1) throw new EngineError("المنفذ " + u.port + " مش مسموح — المسموح 80 و443 و8080 و8443.", "blocked_port");
  return u.toString();
}

/* ------------------------------------------------------------
   تشميع المفاتيح: أي قيمة حساسة بتتشال قبل ما تتسجّل
   ------------------------------------------------------------ */
const SECRET_KEY = /(pass(word)?|secret|token|api[_-]?key|apikey|authorization|cookie|private[_-]?key|access[_-]?key)/i;
const SECRET_TEXT = [
  /(bearer\s+)[A-Za-z0-9._\-~+/=]{8,}/gi,
  /(sk-[A-Za-z0-9_\-]{12,})/g,
  /(ghp_[A-Za-z0-9]{20,})/g,
  /(xox[baprs]-[A-Za-z0-9\-]{10,})/g,
  /(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})/g,
];

export function redactValue(value, secrets = [], depth = 0) {
  if (depth > 8) return "[عميق أوي]";
  if (value == null) return value;
  if (typeof value === "string") return redactText(value, secrets);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 200).map((v) => redactValue(v, secrets, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).slice(0, 200)) {
      out[key] = SECRET_KEY.test(key) ? "***" : redactValue(value[key], secrets, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function redactText(text, secrets = []) {
  let out = String(text == null ? "" : text);
  for (const pattern of SECRET_TEXT) out = out.replace(pattern, "$1***");
  for (const secret of secrets) {
    const s = String(secret || "");
    if (s.length >= 6 && out.indexOf(s) > -1) out = out.split(s).join("***");
  }
  return out;
}

/* ------------------------------------------------------------
   القوالب: {{input.x}} و{{vars.y}} و{{env.KEY}}
   ------------------------------------------------------------ */
export function lookupPath(scope, path) {
  const parts = String(path || "").trim().split(".").filter(Boolean);
  let cur = scope;
  for (const part of parts) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      const index = Number(part);
      if (!Number.isInteger(index) || index < 0 || index >= cur.length) return undefined;
      cur = cur[index];
      continue;
    }
    if (typeof cur !== "object") return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function renderTemplate(template, scope) {
  if (typeof template !== "string") return template;
  return template.replace(/\{\{\s*([A-Za-z0-9_.\-]+)\s*\}\}/g, (match, path) => {
    const value = lookupPath(scope, path);
    if (value === undefined || value === null) return "";
    if (typeof value === "object") {
      try { return JSON.stringify(value); } catch { return String(value); }
    }
    return String(value);
  });
}

function renderDeep(value, scope, depth = 0) {
  if (depth > 6) return value;
  if (typeof value === "string") return renderTemplate(value, scope);
  if (Array.isArray(value)) return value.map((v) => renderDeep(v, scope, depth + 1));
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) out[key] = renderDeep(value[key], scope, depth + 1);
    return out;
  }
  return value;
}

/* ------------------------------------------------------------
   تطبيع الووركفلو: بنقبل شكلنا، وشكل n8n كمان
   ------------------------------------------------------------ */
export function normalizeWorkflow(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawNodes = Array.isArray(source.nodes) ? source.nodes : [];
  const nodes = rawNodes.map((node, index) => {
    /* params (شكلنا) أو parameters (n8n) أو config (شكل الكانفاس) */
    const rawParams = node && (node.params || node.parameters || node.config);
    const params = rawParams && typeof rawParams === "object" ? rawParams : {};
    return {
      /* بنحتفظ بكل حقول العقدة (x, y, title, config, …) عشان الكانفاس يرجع يرسمها زي ما هي */
      ...(node && typeof node === "object" ? node : {}),
      id: String((node && node.id) || (node && node.name) || "n" + (index + 1)),
      type: String((node && node.type) || ""),
      name: String((node && node.name) || (node && node.title) || (node && node.type) || "عقدة"),
      params,
      retry: {
        max: Math.max(0, Math.min(Number((node && node.retry && node.retry.max) || params.retries || 0), DEFAULT_LIMITS.maxRetries)),
        backoff_ms: Math.max(0, Math.min(Number((node && node.retry && node.retry.backoff_ms) || params.backoff_ms || 300), DEFAULT_LIMITS.maxBackoffMs)),
      },
      onError: ["stop", "continue", "branch"].indexOf(String((node && node.onError) || "")) > -1 ? String(node.onError) : "stop",
      timeout_ms: Math.max(1000, Math.min(Number((node && node.timeout_ms) || DEFAULT_LIMITS.maxNodeMs), DEFAULT_LIMITS.maxNodeMs)),
      disabled: node && node.disabled === true,
    };
  });

  let edges = [];
  if (Array.isArray(source.edges)) {
    edges = source.edges.map((edge) => ({
      from: String((edge && edge.from) || ""),
      to: String((edge && edge.to) || ""),
      port: String((edge && edge.port) || "out"),
    }));
  } else if (source.connections && typeof source.connections === "object") {
    /* شكل n8n: connections[nodeName].main[0] = [{node, index}] */
    for (const from of Object.keys(source.connections)) {
      const entry = source.connections[from] || {};
      const main = Array.isArray(entry.main) ? entry.main : [];
      main.forEach((branch, index) => {
        const port = index === 0 ? "out" : index === 1 ? "false" : "out";
        for (const link of (Array.isArray(branch) ? branch : [])) {
          if (link && link.node) edges.push({ from, to: String(link.node), port });
        }
      });
    }
  }
  edges = edges.filter((edge) => edge.from && edge.to);

  return {
    id: String(source.id || ""),
    name: String(source.name || source.title || "ووركفلو بدون اسم").slice(0, 120),
    nodes,
    edges,
    settings: source.settings && typeof source.settings === "object" ? source.settings : {},
    entry: String(source.entry || (source.settings && source.settings.entry) || ""),
    version: Number(source.version || 1),
    updated_at: source.updated_at || null,
  };
}

/* ------------------------------------------------------------
   الفحص: أخطاء مفهومة قبل التنفيذ
   ------------------------------------------------------------ */
export function validateWorkflow(workflow) {
  const errors = [];
  const wf = normalizeWorkflow(workflow);
  if (!wf.nodes.length) errors.push({ code: "empty", message: "الووركفلو فاضي — ضيف عقدة واحدة على الأقل." });
  if (wf.nodes.length > DEFAULT_LIMITS.maxNodes) {
    errors.push({ code: "too_many_nodes", message: "عدد العُقد أكبر من " + DEFAULT_LIMITS.maxNodes + " — قسّمه لأكتر من ووركفلو." });
  }

  const ids = new Set();
  for (const node of wf.nodes) {
    if (!node.type) errors.push({ code: "missing_type", node_id: node.id, message: "العقدة «" + node.name + "» من غير نوع." });
    if (ids.has(node.id)) errors.push({ code: "duplicate_id", node_id: node.id, message: "فيه عقدتين بنفس المعرّف: " + node.id });
    ids.add(node.id);
  }
  for (const edge of wf.edges) {
    if (!ids.has(edge.from)) errors.push({ code: "edge_from", message: "وصلة من عقدة مش موجودة: " + edge.from });
    if (!ids.has(edge.to)) errors.push({ code: "edge_to", message: "وصلة لعقدة مش موجودة: " + edge.to });
  }
  const trigger = pickEntry(wf);
  if (!trigger) errors.push({ code: "no_trigger", message: "مفيش عقدة بداية — ضيف trigger.manual أو حدد عقدة البداية." });
  if (trigger && wf.edges.some((edge) => edge.to === trigger.id)) {
    errors.push({ code: "trigger_has_input", message: "عقدة البداية «" + trigger.name + "» مينفعش ييجيها وصلة." });
  }
  return { ok: errors.length === 0, errors, workflow: wf };
}

function pickEntry(wf) {
  if (wf.entry) {
    const found = wf.nodes.find((node) => node.id === wf.entry);
    if (found) return found;
  }
  const trigger = wf.nodes.find((node) => (node.type === "trigger" || node.type.indexOf("trigger.") === 0) && !node.disabled);
  if (trigger) return trigger;
  /* مفيش trigger: عقدة من غير وصلة داخلة تعتبر بداية (وضع «جرّب العقدة») */
  return wf.nodes.find((node) => !node.disabled && !wf.edges.some((edge) => edge.to === node.id)) || null;
}

/* ------------------------------------------------------------
   التشغيل
   ------------------------------------------------------------ */
function withTimeout(promise, ms, message, code) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new EngineError(message, code)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => { if (timer) clearTimeout(timer); });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function clampOutput(value, limit) {
  let json;
  try { json = JSON.stringify(value); } catch { json = JSON.stringify({ note: String(value) }); }
  if (json == null) json = "null";
  if (json.length <= limit) return { value, chars: json.length, truncated: false };
  return { value: { truncated: true, preview: json.slice(0, limit) + "…" }, chars: limit, truncated: true };
}

/**
 * بينفّذ ووركفلو كامل.
 * @param {object} workflow الووركفلو (شكلنا أو شكل n8n)
 * @param {object} options { input, registry, env, fetchImpl, limits, runId, workflowId, onEvent }
 * @returns {Promise<object>} سجل التشغيل
 */
export async function runWorkflow(workflow, options = {}) {
  const startedAt = Date.now();
  const limits = Object.assign({}, DEFAULT_LIMITS, options.limits || {});
  const registry = Object.assign({}, options.registry || {});
  const env = options.env && typeof options.env === "object" ? options.env : {};
  const secrets = Object.keys(env).map((key) => env[key]).filter((v) => typeof v === "string");
  const rawFetch = options.fetchImpl || (typeof fetch === "function" ? fetch.bind(null) : null);
  /* كل عقدة بتاخد ctx.http — وبنفحص الرابط هنا قبل أي نداء، فالعُقد كلها محمية */
  const fetchImpl = rawFetch
    ? (url, init) => { checkUrl(String(url)); return rawFetch(url, init); }
    : null;
  const runId = options.runId || ("run_" + startedAt.toString(36) + Math.random().toString(36).slice(2, 8));
  const onEvent = typeof options.onEvent === "function" ? options.onEvent : null;

  const check = validateWorkflow(workflow);
  const wf = check.workflow;
  const run = {
    id: runId,
    workflow_id: String(options.workflowId || wf.id || ""),
    workflow_name: wf.name,
    engine: ENGINE_VERSION,
    status: "success",
    started_at: nowISO(),
    finished_at: null,
    duration_ms: 0,
    input: redactValue(options.input == null ? {} : options.input, secrets),
    output: null,
    nodes: [],
    edges_taken: [],
    notes: [],
    error: null,
  };

  if (!check.ok) {
    run.status = "failed";
    run.finished_at = nowISO();
    run.duration_ms = Date.now() - startedAt;
    run.error = { code: "invalid_workflow", message: check.errors[0].message, details: check.errors };
    return run;
  }

  const vars = {};
  const nodeIndex = new Map(wf.nodes.map((node) => [node.id, node]));
  const ran = new Set();
  const incoming = new Map();
  for (const edge of wf.edges) {
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to).push(edge);
  }

  const emit = (event) => { if (onEvent) { try { onEvent(event); } catch { /* حدث فاشل مش بيوقف التشغيل */ } } };

  /* طابور بترتيب الأول-الأول */
  const queue = [];
  const entry = pickEntry(wf);
  queue.push({ nodeId: entry.id, from: null, port: null, payload: run.input });
  let steps = 0;
  let totalChars = 0;
  let finalOutput = run.input;

  function followEdges(node, port, payload, target) {
    const sink = target || queue;
    const outgoing = wf.edges.filter((edge) => edge.from === node.id && samePort(edge.port, port));
    for (const edge of outgoing) {
      run.edges_taken.push({ from: edge.from, to: edge.to, port: edge.port });
      sink.push({ nodeId: edge.to, from: edge.from, port: edge.port, payload });
    }
  }

  /* ينفّذ عقدة واحدة بمحاولاتها ومهلتها، ويسجّل نتيجتها */
  async function executeNode(node, payload) {
    const nodeStarted = Date.now();
    const record = {
      node_id: node.id, name: node.name, type: node.type,
      status: "running", attempts: 0, started_at: nowISO(),
      duration_ms: 0, port: "out", output: null, error: null,
    };
    run.nodes.push(record);
    emit({ type: "node_start", node_id: node.id, name: node.name });

    const executor = registry[node.type];
    const scope = { input: payload, vars, env, run: { id: run.id }, now: nowISO() };
    let outcome = null;
    let lastError = null;

    if (!executor) {
      lastError = new EngineError(
        "نوع العقدة «" + node.type + "» مش معروف. المتاح: " + Object.keys(registry).join("، "),
        "unknown_type",
      );
    } else {
      const attempts = 1 + node.retry.max;
      for (let attempt = 1; attempt <= attempts; attempt++) {
        record.attempts = attempt;
        try {
          const ctx = {
            node,
            params: renderDeep(node.params, scope),
            rawParams: node.params,
            input: payload,
            vars,
            env,
            scope,
            run: { id: run.id, workflow_id: run.workflow_id },
            limits,
            fetch: fetchImpl,
            now: nowISO,
            log: (message) => { run.notes.push({ node_id: node.id, at: nowISO(), message: redactText(String(message), secrets).slice(0, 500) }); },
            setVar: (name, value) => { vars[String(name)] = value; },
            render: (value) => renderDeep(value, scope),
          };
          const result = await withTimeout(
            Promise.resolve(executor(ctx)),
            node.timeout_ms,
            "العقدة «" + node.name + "» خدت أكتر من " + Math.round(node.timeout_ms / 1000) + " ثانية واتوقفت.",
            "node_timeout",
          );
          outcome = result && typeof result === "object" ? result : { output: result };
          lastError = null;
          break;
        } catch (error) {
          lastError = error instanceof EngineError ? error : new EngineError(String((error && error.message) || error), "node_error");
          if (attempt < attempts) {
            const backoff = Math.min(node.retry.backoff_ms * Math.pow(2, attempt - 1), limits.maxBackoffMs);
            run.notes.push({ node_id: node.id, at: nowISO(), message: "محاولة " + attempt + " فشلت (" + lastError.message + ") — إعادة بعد " + backoff + " مللي." });
            await sleep(backoff);
          }
        }
      }
    }

    record.duration_ms = Date.now() - nodeStarted;

    if (lastError) {
      record.status = "failed";
      record.error = { code: lastError.code || "node_error", message: redactText(lastError.message, secrets).slice(0, 800) };
      emit({ type: "node_failed", node_id: node.id, message: record.error.message });
      return { ok: false, record, error: record.error };
    }

    record.status = "success";
    const outputValue = outcome.output === undefined ? payload : outcome.output;
    record.port = String(outcome.port || "out");
    if (outcome.vars && typeof outcome.vars === "object") {
      for (const key of Object.keys(outcome.vars)) vars[key] = outcome.vars[key];
    }
    const clamped = clampOutput(redactValue(outputValue, secrets), limits.maxOutputChars);
    record.output = clamped.value;
    record.truncated = clamped.truncated || undefined;
    totalChars += clamped.chars;
    emit({ type: "node_success", node_id: node.id, port: record.port });
    return { ok: true, record, output: outputValue, port: record.port, stop: outcome.stop === true, reason: outcome.reason };
  }

  /* جسم اللفة: بينفّذ اللي بعد مخرج each لكل عنصر لوحده */
  async function runLoopBody(node, item, index) {
    const entries = wf.edges.filter((edge) => edge.from === node.id && edge.port === "each").map((edge) => edge.to);
    if (!entries.length) return [];
    const localQueue = entries.map((id) => ({ nodeId: id, payload: item }));
    const visited = new Set();
    const outputs = [];
    let localSteps = 0;
    while (localQueue.length && localSteps < limits.maxSteps) {
      localSteps += 1;
      const step = localQueue.shift();
      const target = nodeIndex.get(step.nodeId);
      if (!target || target.disabled || visited.has(target.id)) continue;
      visited.add(target.id);
      const result = await executeNode(target, step.payload);
      if (!result.ok) {
        throw new EngineError("العقدة «" + target.name + "» فشلت جوه اللفة رقم " + (index + 1) + ": " + result.error.message, result.error.code);
      }
      outputs.push(result.output);
      if (result.stop) break;
      followEdges(target, result.port, result.output, localQueue);
    }
    return outputs;
  }

  while (queue.length) {
    if (steps >= limits.maxSteps) {
      run.status = "failed";
      run.error = { code: "too_many_steps", message: "التشغيل لف أكتر من " + limits.maxSteps + " خطوة — اتوقف عشان ميعملش لف مفتوح." };
      break;
    }
    if (Date.now() - startedAt > limits.maxRunMs) {
      run.status = "failed";
      run.error = { code: "run_timeout", message: "التشغيل خد أكتر من " + Math.round(limits.maxRunMs / 1000) + " ثانية واتوقف." };
      break;
    }

    const step = queue.shift();
    steps += 1;
    const node = nodeIndex.get(step.nodeId);
    if (!node) continue;

    if (node.disabled) {
      run.nodes.push({ node_id: node.id, name: node.name, type: node.type, status: "skipped", reason: "متعطّلة", attempts: 0, duration_ms: 0 });
      continue;
    }
    if (ran.has(node.id)) {
      run.nodes.push({ node_id: node.id, name: node.name, type: node.type, status: "skipped", reason: "اتنفّذت قبل كده في نفس التشغيل", attempts: 0, duration_ms: 0 });
      continue;
    }
    ran.add(node.id);

    const result = await executeNode(node, step.payload);

    if (!result.ok) {
      if (node.onError === "continue" || node.onError === "branch") {
        result.record.port = node.onError === "branch" ? "error" : "out";
        const errorPayload = { error: result.error, node_id: node.id, input: redactValue(step.payload, secrets) };
        const clampedError = clampOutput(errorPayload, limits.maxOutputChars);
        result.record.output = clampedError.value;
        totalChars += clampedError.chars;
        if (node.onError === "continue") result.record.status = "failed_continued";
        followEdges(node, result.record.port, errorPayload);
        continue;
      }
      run.status = "failed";
      run.error = {
        code: result.error.code,
        node_id: node.id,
        node_name: node.name,
        message: "العقدة «" + node.name + "» فشلت: " + result.error.message,
      };
      break;
    }

    if (totalChars > limits.maxTotalChars) {
      run.status = "failed";
      run.error = { code: "output_too_big", message: "مخرجات التشغيل كبرت عن الحد المسموح — قلّل حجم البيانات اللي بتتنقل بين العُقد." };
      break;
    }
    finalOutput = result.record.output;

    if (result.stop === true) {
      run.status = "stopped";
      run.notes.push({ node_id: node.id, at: nowISO(), message: redactText(String(result.reason || "التشغيل اتوقف عند العقدة «" + node.name + "»."), secrets) });
      break;
    }

    /* عقدة لفّة: items + مخرج each → نلف على العناصر ونكمّل من done */
    const loopItems = result.output && typeof result.output === "object" && Array.isArray(result.output.items) ? result.output.items : null;
    const hasEach = wf.edges.some((edge) => edge.from === node.id && edge.port === "each");
    if (loopItems && hasEach) {
      /* وضع الدفعات: بنلف على الدفعات بدل العناصر */
      const batches = result.output && Array.isArray(result.output.batches) && result.output.batches.length ? result.output.batches : null;
      const listToWalk = batches || loopItems;
      const capped = listToWalk.slice(0, limits.maxLoopItems);
      const results = [];
      let loopError = null;
      for (let index = 0; index < capped.length; index++) {
        if (Date.now() - startedAt > limits.maxRunMs) {
          loopError = new EngineError("اللفة خدت أكتر من وقت التشغيل المسموح.", "run_timeout");
          break;
        }
        try {
          const itemResults = await runLoopBody(node, capped[index], index);
          results.push({ index, output: itemResults.length ? itemResults[itemResults.length - 1] : null, steps: itemResults.length });
        } catch (error) {
          loopError = error instanceof EngineError ? error : new EngineError(String((error && error.message) || error), "loop_error");
          break;
        }
      }
      if (loopError) {
        run.status = "failed";
        run.error = { code: loopError.code, node_id: node.id, node_name: node.name, message: loopError.message };
        break;
      }
      const loopOutput = {
        ...result.output,
        items: capped,
        results,
        count: capped.length,
        mode: batches ? "batch" : "each",
        skipped: Math.max(0, listToWalk.length - capped.length),
      };
      const clampedLoop = clampOutput(redactValue(loopOutput, secrets), limits.maxOutputChars);
      result.record.output = clampedLoop.value;
      totalChars += clampedLoop.chars;
      finalOutput = clampedLoop.value;
      followEdges(node, "done", loopOutput);
      continue;
    }

    followEdges(node, result.port, result.output);
  }

  run.status = run.status === "success" && run.error ? "failed" : run.status;
  run.finished_at = nowISO();
  run.duration_ms = Date.now() - startedAt;
  run.output = finalOutput;
  run.summary = summarize(run);
  return run;
}

/* «main» و«out» نفس المخرج — الكانفاس بيسميه main والمحرك بيسميه out */
export function samePort(a, b) {
  const left = String(a || "out"), right = String(b || "out");
  if (left === right || left === "*" || right === "*") return true;
  const single = ["out", "main"];
  return single.indexOf(left) > -1 && single.indexOf(right) > -1;
}

function summarize(run) {
  const total = run.nodes.length;
  const ok = run.nodes.filter((node) => node.status === "success").length;
  const failed = run.nodes.filter((node) => node.status === "failed" || node.status === "failed_continued").length;
  const skipped = run.nodes.filter((node) => node.status === "skipped").length;
  const label = run.status === "success" ? "نجح" : run.status === "stopped" ? "اتوقف" : "فشل";
  return {
    label,
    text: label + " · " + ok + "/" + total + " عقدة نجحت" + (failed ? " · " + failed + " فشلت" : "") + (skipped ? " · " + skipped + " اتخطّت" : "") + " · " + run.duration_ms + " مللي",
    ok, failed, skipped, total,
  };
}
