/* الأتمتة — سجل العُقد.
   المحرك والكانفاس بيستوردوا من هنا: NODES / NODE_MAP / getNode / catalog() / sections().
   الأقسام السبعة بترتيبها (زي ما المستخدم طلب):
   ذكاء اصطناعي · برمجة · سوشيال ميديا · تواصل · بيانات · تحكم في المسار · أساسي
   عُقد التكاملات بتيجي من ./integrations/index.js وبتتسجّل هنا تلقائيًا. */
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
import webhookOut from './webhook-out.js';
import setNode from './set.js';
import filter from './filter.js';
import sort from './sort.js';
import limit from './limit.js';
import aggregate from './aggregate.js';
import switchNode from './switch.js';
import respondWebhook from './respond-webhook.js';
import errorTrigger from './error-trigger.js';
import anthropic from './anthropic.js';
import aiEmbeddings from './ai-embeddings.js';
import aiAgent from './ai-agent.js';
import { INTEGRATION_NODES, INTEGRATION_SECRETS } from './integrations/index.js';
/* استيراد ثابت لمجلدات العُقد — لازم يكون ثابت (مش dynamic import)
   عشان esbuild يحزمهم جوه باندل الـWorker. الـdynamic import بيتحوّل لنداء
   وقت التشغيل بمسار متحسوب، والـWorker مالوش نظام ملفات، فبيفشل بهدوء
   وتفضل العُقد ظاهرة في اللوحة ومش متسجلة في المحرك. */
import * as toolsNodes from './tools/index.js';
import * as commsNodes from './comms/index.js';
import * as queuesNodes from './queues/index.js';
import * as rpaNodes from './rpa/index.js';
import * as aiNodes from './ai/index.js';
import * as dbsNodes from './dbs/index.js';
import * as srvNodes from './srv/index.js';
import * as devNodes from './dev/index.js';
import * as addonsNodes from './addons/index.js';
import * as msgNodes from './integrations/msg/index.js';
import * as socNodes from './integrations/soc/index.js';
import * as comNodes from './integrations/com/index.js';
import * as dbNodes from './integrations/db/index.js';
import * as mlNodes from './integrations/ml/index.js';
import * as productivityNodes from './integrations/productivity/index.js';

/* الأقسام بالترتيب اللي يظهر في لوحة الإضافة */
export const GROUPS = [
  'أدوات', 'ذكاء اصطناعي', 'برمجة', 'سوشيال ميديا', 'تواصل', 'بيانات', 'قواعد بيانات', 'سيرفرات', 'إنتاجية', 'أتمتة', 'تحكم في المسار', 'أساسي'
];

export const GROUP_ICONS = {
  'أدوات': '✚', 'ذكاء اصطناعي': '◆', 'برمجة': '▲', 'سوشيال ميديا': '●', 'تواصل': '■',
  'بيانات': '◇', 'قواعد بيانات': '▣', 'سيرفرات': '⬢', 'إنتاجية': '○', 'أتمتة': '◈', 'تحكم في المسار': '⬡', 'أساسي': '□'
};

/* القسم النهائي لكل عقدة — القيمة العربي هي المعتمدة */
const GROUP_OF = {
  'ai': 'ذكاء اصطناعي', 'anthropic': 'ذكاء اصطناعي', 'ai-embeddings': 'ذكاء اصطناعي', 'ai-agent': 'ذكاء اصطناعي',
  'http': 'برمجة', 'code': 'برمجة',
  'set': 'بيانات', 'transform': 'بيانات', 'filter': 'بيانات', 'sort': 'بيانات',
  'limit': 'بيانات', 'aggregate': 'بيانات', 'merge': 'بيانات', 'split': 'بيانات',
  'condition': 'تحكم في المسار', 'switch': 'تحكم في المسار', 'loop': 'تحكم في المسار', 'delay': 'تحكم في المسار',
  'trigger': 'أساسي', 'error-trigger': 'أساسي', 'respond-webhook': 'أساسي', 'webhook-out': 'أساسي'
};

/* لو حد كتب القيمة القديمة (id إنجليزي) بنحوّلها */
const GROUP_ALIASES = {
  ai: 'ذكاء اصطناعي', dev: 'برمجة', social: 'سوشيال ميديا', comms: 'تواصل',
  data: 'بيانات', productivity: 'إنتاجية', office: 'إنتاجية', flow: 'تحكم في المسار', basic: 'أساسي',
  trigger: 'أساسي', action: 'أساسي', logic: 'تحكم في المسار', core: 'أساسي', integration: 'تواصل'
};

const listOf = function (mod) {
  var list = (mod && (mod.default || mod.NODES || mod.nodes)) || [];
  return Array.isArray(list) ? list : [];
};

export const NODES = [
  trigger, http, condition, code, transform, ai,
  delay, loop, merge, split, webhookOut,
  setNode, filter, sort, limit, aggregate, switchNode, respondWebhook, errorTrigger,
  anthropic, aiEmbeddings, aiAgent
].concat(INTEGRATION_NODES)
  .concat(listOf(toolsNodes))
  .concat(listOf(commsNodes))
  .concat(listOf(queuesNodes))
  .concat(listOf(rpaNodes))
  .concat(listOf(aiNodes))
  .concat(listOf(dbsNodes))
  .concat(listOf(srvNodes))
  .concat(listOf(devNodes))
  .concat(listOf(addonsNodes))
  .concat(listOf(msgNodes))
  .concat(listOf(socNodes))
  .concat(listOf(comNodes))
  .concat(listOf(dbNodes))
  .concat(listOf(mlNodes))
  .concat(listOf(productivityNodes));

export const NODE_MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});

/* مجلدات عُقدنا (تواصل/طوابير/أتمتة/جداول) — بتتسحب تلقائيًا برضه */
export const NODE_FOLDERS = ['tools', 'comms', 'queues', 'rpa', 'ai', 'dbs', 'srv', 'dev', 'addons'];

/* مجلدات التكاملات اللي ليها index.js خاص — بتتسحب تلقائيًا (مفيش عقدة تتوه) */
export const INTEGRATION_FOLDERS = ['msg', 'soc', 'com', 'db', 'ml', 'productivity'];

/* كل العُقد بقت متسجلة وقت الاستيراد (استيراد ثابت) — الـready بيفضل موجود
   عشان الكانفاس والـWorker بينتظروه، وبيرجع عدد العُقد. */
export const ready = Promise.resolve(NODES.length);

/* تسجيل عُقد إضافية (لو حبيت تضيف من برّه) */
export function register(list) {
  (list || []).forEach(function (n) {
    if (!n || !n.id) return;
    if (!NODE_MAP[n.id]) { NODES.push(n); NODE_MAP[n.id] = n; }
  });
  return NODES.length;
}

export function getNode(id) { return NODE_MAP[id] || null; }

export function groupOf(node) {
  var g = GROUP_OF[node.id] || GROUP_ALIASES[node.group] || node.group || 'أساسي';
  return GROUPS.indexOf(g) === -1 ? 'أساسي' : g;
}

/* قائمة خفيفة للكانفاس: بدون دوال التنفيذ، مرتّبة بالأقسام */
export function catalog() {
  return NODES
    .map(function (n, i) {
      var g = groupOf(n);
      return {
        id: n.id, group: g, groupLabel: g, groupOrder: GROUPS.indexOf(g), groupIcon: GROUP_ICONS[g] || '',
        name: n.name, icon: n.icon, color: n.color, description: n.description,
        inputs: n.inputs, outputs: n.outputs, fields: n.fields,
        requiresKey: !!n.requiresKey, _i: i
      };
    })
    .sort(function (a, b) { return a.groupOrder - b.groupOrder || a._i - b._i; })
    .map(function (n) { delete n._i; return n; });
}

/* العُقد مجمّعة بالأقسام جاهزة للعرض: [{id, label, icon, nodes:[...]}] */
export function sections() {
  var cat = catalog();
  return GROUPS.map(function (g) {
    return { id: g, label: g, icon: GROUP_ICONS[g] || '', nodes: cat.filter(function (n) { return n.group === g; }) };
  });
}

/* كل المفاتيح المطلوبة من المستخدم (بتاعة التكاملات + بتاعتنا) */
export const REQUIRED_SECRETS = INTEGRATION_SECRETS.concat([
  { key: 'aiKey', label: 'مفتاح موديل الذكاء الاصطناعي', usedBy: ['ai', 'ai-agent'], help: 'OpenRouter أو Groq أو Gemini.' },
  { key: 'anthropicKey', label: 'مفتاح Anthropic', usedBy: ['anthropic'], help: 'console.anthropic.com' },
  { key: 'openaiKey', label: 'مفتاح OpenAI', usedBy: ['ai-embeddings'], help: 'لتحويل النصوص لمتجهات.' },
  { key: 'webhookSecret', label: 'سر الويب هوك (اختياري)', usedBy: ['webhook-out'], help: 'انت اللي تحدده للتوقيع.' }
]);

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
  window.AutomationNodes = {
    NODES: NODES, NODE_MAP: NODE_MAP, getNode: getNode, catalog: catalog, sections: sections,
    GROUPS: GROUPS, GROUP_ICONS: GROUP_ICONS, REQUIRED_SECRETS: REQUIRED_SECRETS,
    register: register, validate: validate, ready: ready
  };
}
