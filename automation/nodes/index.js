/* الأتمتة — سجل العُقد.
   المحرك والكانفاس بيستوردوا من هنا: NODES / NODE_MAP / getNode / catalog(). */
import trigger from './trigger.js';
import http from './http.js';
import condition from './condition.js';
import code from './code.js';
import transform from './transform.js';
import ai from './ai.js';
import delay from './delay.js';
import loop from './loop.js';
import merge from './merge.js';
import split from './split.js';
import slack from './slack.js';
import sheets from './sheets.js';
import gmail from './gmail.js';
import webhookOut from './webhook-out.js';

export const NODES = [
  trigger, http, condition, code, transform, ai,
  delay, loop, merge, split,
  slack, sheets, gmail, webhookOut
];

export const NODE_MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});

export function getNode(id) { return NODE_MAP[id] || null; }

/* قائمة خفيفة للكانفاس: بدون دوال التنفيذ */
export function catalog() {
  return NODES.map(function (n) {
    return {
      id: n.id, group: n.group, name: n.name, icon: n.icon, color: n.color,
      description: n.description, inputs: n.inputs, outputs: n.outputs,
      fields: n.fields, requiresKey: !!n.requiresKey
    };
  });
}

/* فحص الحقول المطلوبة — يرجّع مصفوفة أخطاء (فاضية = تمام) */
export function validate(id, params) {
  var n = getNode(id);
  if (!n) return ['عقدة غير معروفة: ' + id];
  var p = params || {};
  var errs = [];
  n.fields.forEach(function (f) {
    if (!f.required) return;
    if (f.showIf && !visible(f.showIf, p)) return;
    var v = p[f.key];
    var empty = v == null || v === '' || (Array.isArray(v) && v.length === 0);
    if (empty) errs.push('الحقل مطلوب: ' + f.label);
  });
  return errs;
}

export function visible(showIf, params) {
  if (!showIf) return true;
  var v = (params || {})[showIf.field];
  if (showIf.equals !== undefined) return v === showIf.equals;
  if (showIf.in) return showIf.in.indexOf(v) !== -1;
  if (showIf.notEquals !== undefined) return v !== showIf.notEquals;
  return true;
}

if (typeof window !== 'undefined') {
  window.AutomationNodes = { NODES: NODES, NODE_MAP: NODE_MAP, getNode: getNode, catalog: catalog, validate: validate };
}
