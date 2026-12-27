/* ============================================================
   الجسر بين المحرك وعُقد automation/nodes/*
   ------------------------------------------------------------
   عُقد الكانفاس شكلها {id, execute(ctx) -> {ok, data, error}}.
   المحرك شغّال بـ{output, port}. الملف ده بيحوّل بينهم، فتقدر
   تستخدم نفس العُقد في المتصفح وفي الـWorker.
   ============================================================ */

import { EngineError } from "./engine.js";

/** بيلف مصفوفة عُقد الكانفاس في registry يفهمه المحرك. */
export function registryFromNodes(nodes, options = {}) {
  const registry = {};
  for (const node of nodes || []) {
    if (!node || !node.id || typeof node.execute !== "function") continue;
    registry[node.id] = async (ctx) => {
      let result;
      try {
        result = await node.execute({
          input: ctx.input,
          params: ctx.params,
          vars: ctx.vars,
          secrets: ctx.env || {},
          http: ctx.fetch,
          runIsolated: options.runIsolated,
          log: ctx.log,
          request: options.request || {},
        });
      } catch (error) {
        throw error instanceof EngineError ? error : new EngineError(
          "العقدة «" + (node.name || node.id) + "» وقعت: " + String((error && error.message) || error).slice(0, 300),
          "node_threw",
        );
      }
      if (!result || typeof result !== "object") {
        throw new EngineError("العقدة «" + (node.name || node.id) + "» رجّعت رد مش مفهوم.", "bad_node_result");
      }
      if (result.ok === false) {
        throw new EngineError(String(result.error || "العقدة «" + (node.name || node.id) + "» فشلت."), "node_failed");
      }
      let data = result.data === undefined ? null : result.data;
      const branch = data && typeof data === "object" && data.branch != null ? String(data.branch) : "main";
      /* عقدة الشرط بترجّع {result, branch, rows} بس — بنمرّر بيانات اللي قبلها
         معاها عشان العُقد اللي بعد الشرط تقدر تكمل عليها. */
      if (branch !== "main" && data && typeof data === "object" && !Array.isArray(data)
          && ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input)) {
        data = { ...ctx.input, ...data };
      }
      return { output: data, port: branch };
    };
  }
  return registry;
}

/** العُقد اللي مش بتنفع على السيرفر: سبب واضح بالعربي بدل خطأ تقني. */
export function serverBlockedNode(id, name, reason) {
  return async () => {
    throw new EngineError(reason, "node_not_on_server", { node_type: id, node_name: name });
  };
}
