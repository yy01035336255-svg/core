/* ============================================================
   مراحل الخطة — مصدر واحد للحقيقة
   ------------------------------------------------------------
   agent/stages.json هو الملف الوحيد اللي بيتعدّل لما مرحلة تخلص.
   التقرير اليومي بيقراه ويطلّع سطر لكل مرحلة: خلصت ولا لأ.
   ============================================================ */
import { readFileSync } from "node:fs";

function ar(n) {
  return String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

const ICON = { done: "✅", doing: "⏳", todo: "⬜", blocked: "⛔" };
const LABEL = { done: "خلصت", doing: "شغالة", todo: "لسه", blocked: "واقفة" };

export function loadStages(path = new URL("./stages.json", import.meta.url)) {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const stages = Array.isArray(raw.stages) ? raw.stages : [];
  return { title: raw.title || "الخطة", updated: raw.updated || "", stages };
}

export function stageLine(stage) {
  const icon = ICON[stage.status] || ICON.todo;
  const label = LABEL[stage.status] || LABEL.todo;
  const note = stage.note ? " — " + stage.note : "";
  return `${ar(stage.n)} ${icon} ${stage.title} (${label})${note}`;
}

export function stageLines(data) {
  const stages = Array.isArray(data) ? data : data.stages || [];
  if (!stages.length) return ["مفيش مراحل مسجّلة في agent/stages.json."];
  const done = stages.filter((s) => s.status === "done").length;
  const head = `${data.title || "الخطة"}: خلص ${ar(done)} من ${ar(stages.length)}`;
  return [head, ...stages.map(stageLine)];
}
