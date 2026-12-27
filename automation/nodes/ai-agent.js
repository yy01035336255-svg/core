/* الأتمتة — AI Agent (وكيل بأدوات)
   وكيل بيفكّر خطوة بخطوة: يطلب من الموديل قرار JSON، ينفّذ أداة (طلب HTTP)،
   يرجّع النتيجة للموديل، ويكمّل لحد ما يوصل جواب نهائي.
   المفتاح من إعدادات المستخدم ومش بيظهر في أي ناتج.
   مخرج: {ok, data, error} — data = {text, steps, usedSteps} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var PRIVATE = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i;

var node = {
  id: 'ai-agent',
  group: 'ذكاء اصطناعي',
  name: 'وكيل بأدوات (AI Agent)',
  icon: '🕵️',
  color: '#7c3aed',
  description: 'وكيل يخطّط وينفّذ خطوات (طلبات HTTP) لحد ما يوصل للجواب، بمفتاح من الإعدادات.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الجواب' }],
  requiresKey: true,
  fields: [
    { key: 'provider', label: 'المزود', type: 'select', required: true, default: 'openrouter',
      options: [{ value: 'openrouter', label: 'OpenRouter' }, { value: 'groq', label: 'Groq' },
                { value: 'openai', label: 'OpenAI' }, { value: 'custom', label: 'مخصص' }] },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'openai/gpt-4o-mini' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'aiKey' },
    { key: 'endpoint', label: 'عنوان الـ API', type: 'text', required: false, default: '',
      showIf: { field: 'provider', equals: 'custom' } },
    { key: 'system', label: 'التعليمات', type: 'code', required: false, default: 'انت وكيل تنفيذي. بترد بالعربي.' },
    { key: 'task', label: 'المهمة', type: 'code', required: true, default: '{{input}}' },
    { key: 'maxSteps', label: 'أقصى خطوات', type: 'number', required: false, default: 4 },
    { key: 'allowHttp', label: 'يسمح بطلبات HTTP', type: 'boolean', required: false, default: true },
    { key: 'timeoutMs', label: 'مهلة كل خطوة (مللي)', type: 'number', required: false, default: 60000 }
  ],

  subtitle: function (p) { return (p && p.model) || 'وكيل'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'aiKey'] || secrets.aiKey || '';
    if (!key) return fail('مفتاح الموديل غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + (p.keyName || 'aiKey') + ')');

    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var task = template(p.task, scope);
    var endpoint = endpointOf(p);
    if (!endpoint) return fail('عنوان الـ API مطلوب');

    var protocol = [
      'اخرج JSON بس، من غير أي كلام حواليه، في شكل واحد من الاتنين:',
      '{"action":"final","answer":"الجواب النهائي"}',
      p.allowHttp === false ? '' : '{"action":"http","method":"GET|POST","url":"https://...","body":{}}',
      'ممنوع تكتب أي مفتاح أو توكن في الـ URL.'
    ].filter(Boolean).join('\n');

    var messages = [];
    if (p.system) messages.push({ role: 'system', content: template(p.system, scope) });
    messages.push({ role: 'system', content: protocol });
    messages.push({ role: 'user', content: String(task) });

    var steps = [];
    var maxSteps = Math.max(1, Number(p.maxSteps) || 4);

    for (var i = 0; i < maxSteps; i++) {
      var call = await chat(ctx, endpoint, key, p, messages);
      if (call.error) return fail(scrub(call.error, secrets));
      var content = call.text;
      var decision = readDecision(content);

      if (!decision || decision.action === 'final') {
        steps.push({ step: i + 1, action: 'final' });
        return ok({ text: scrub((decision && decision.answer) || content, secrets), steps: steps, usedSteps: i + 1, model: call.model, keyMasked: maskSecret(key) });
      }

      if (decision.action === 'http' && p.allowHttp !== false) {
        var url = String(decision.url || '');
        var host = url.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
        if (!/^https?:\/\//i.test(url) || PRIVATE.test(host)) {
          steps.push({ step: i + 1, action: 'http', url: url, blocked: true });
          messages.push({ role: 'assistant', content: content });
          messages.push({ role: 'user', content: 'الطلب مرفوض: لازم https:// لموقع عام.' });
          continue;
        }
        var res = await httpCall(ctx, { url: url, method: String(decision.method || 'GET').toUpperCase(),
          headers: { 'Content-Type': 'application/json' },
          body: decision.body ? JSON.stringify(decision.body) : undefined, timeoutMs: 20000 });
        var resultText = res.error ? ('خطأ: ' + res.error) : String(res.text || '').slice(0, 4000);
        steps.push({ step: i + 1, action: 'http', url: url, status: res.status || null, ok: !res.error });
        messages.push({ role: 'assistant', content: content });
        messages.push({ role: 'user', content: 'نتيجة الأداة:\n' + resultText });
        continue;
      }

      steps.push({ step: i + 1, action: String(decision.action || 'unknown') });
      messages.push({ role: 'assistant', content: content });
      messages.push({ role: 'user', content: 'مش فاهم القرار. اختار final أو http بس.' });
    }

    return fail('الوكيل ما وصلش لجواب نهائي في ' + maxSteps + ' خطوات', { steps: steps });
  }
};

function endpointOf(p) {
  if (p.provider === 'custom') return String(p.endpoint || '');
  if (p.provider === 'groq') return 'https://api.groq.com/openai/v1/chat/completions';
  if (p.provider === 'openai') return 'https://api.openai.com/v1/chat/completions';
  return 'https://openrouter.ai/api/v1/chat/completions';
}

async function chat(ctx, endpoint, key, p, messages) {
  var body = { model: p.model || 'openai/gpt-4o-mini', messages: messages, temperature: 0.2, max_tokens: 800 };
  var res = await httpCall(ctx, { url: endpoint, method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 60000 });
  if (res.error) return { error: res.error };
  var out = parseJson(res.text).value;
  if (!res.ok) return { error: 'الموديل رفض الطلب: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))) };
  var text = ((((out && out.choices || [])[0] || {}).message) || {}).content || '';
  return { text: String(text), model: (out && out.model) || body.model };
}

function readDecision(content) {
  var s = String(content || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  var start = s.indexOf('{'), end = s.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  var parsed = parseJson(s.slice(start, end + 1));
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return null;
  return parsed.value;
}

export default node;
