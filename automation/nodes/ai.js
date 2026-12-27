/* الأتمتة — عقدة ٦: وكيل ذكاء اصطناعي (AI Agent)
   يبعت رسالة لموديل ويرجّع الرد. المفتاح بيتقرأ من إعدادات المستخدم
   (ctx.secrets) وعمره ما بيظهر في أي ناتج أو رسالة خطأ.
   مخرج: {ok, data, error} — data = {text, model, provider, usage} */
import { ok, fail, template, httpCall, parseJson, headerGet, scrub, maskSecret } from './_util.js';

var PROVIDERS = [
  { value: 'openrouter', label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.3-70b-instruct'] },
  { value: 'groq', label: 'Groq', endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'] },
  { value: 'gemini', label: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    models: ['gemini-2.0-flash', 'gemini-1.5-flash'] },
  { value: 'custom', label: 'مزود مخصص (OpenAI-compatible)', endpoint: '', models: [] }
];

var node = {
  id: 'ai',
  group: 'ذكاء اصطناعي',
  name: 'وكيل ذكاء اصطناعي',
  icon: '🤖',
  color: '#a855f7',
  description: 'يبعت رسالة لموديل ذكاء اصطناعي ويرجّع الرد. المفتاح من إعدادات المستخدم ومش بيظهر في أي رد.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الرد' }],
  requiresKey: true,
  fields: [
    { key: 'provider', label: 'المزود', type: 'select', required: true, default: 'openrouter',
      options: PROVIDERS.map(function (p) { return { value: p.value, label: p.label }; }) },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'openai/gpt-4o-mini',
      placeholder: 'openai/gpt-4o-mini' },
    { key: 'endpoint', label: 'عنوان الـ API', type: 'text', required: false, default: '',
      placeholder: 'https://api.example.com/v1/chat/completions', showIf: { field: 'provider', equals: 'custom' } },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'aiKey',
      help: 'المفتاح نفسه مش بيتكتب هنا — بيتحفظ في إعدادات اللوحة.' },
    { key: 'system', label: 'التعليمات (System)', type: 'code', required: false, default: 'انت مساعد مختصر ودقيق، بترد بالعربي.' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}',
      help: 'تقدر تستخدم {{input.field}} و {{vars.name}}.' },
    { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.3 },
    { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: false, default: 800 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],

  providers: PROVIDERS,

  subtitle: function (p) { return (p && p.model) || 'موديل'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var provider = p.provider || 'openrouter';
    var key = readKey(ctx, p.keyName || 'aiKey');
    if (!key) return fail('مفتاح الموديل غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + (p.keyName || 'aiKey') + ')');

    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var prompt = template(p.prompt == null ? '{{input}}' : p.prompt, scope);
    var system = p.system ? template(p.system, scope) : '';
    var model = String(p.model || 'openai/gpt-4o-mini').trim();
    var secrets = ctx.secrets || {};

    var req;
    if (provider === 'gemini') {
      req = {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: num(p.temperature, 0.3), maxOutputTokens: num(p.maxTokens, 800) }
        })
      };
    } else {
      var endpoint = provider === 'custom'
        ? String(p.endpoint || '').trim()
        : (PROVIDERS.filter(function (x) { return x.value === provider; })[0] || {}).endpoint;
      if (!endpoint) return fail('عنوان الـ API مطلوب للمزود المخصص');
      var messages = [];
      if (system) messages.push({ role: 'system', content: system });
      messages.push({ role: 'user', content: prompt });
      req = {
        url: endpoint,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: model, messages: messages, temperature: num(p.temperature, 0.3), max_tokens: num(p.maxTokens, 800) })
      };
    }

    var res = await httpCall(ctx, { url: req.url, method: req.method, headers: req.headers, body: req.body, timeoutMs: num(p.timeoutMs, 60000) });
    if (res.error) return fail(scrub(res.error, secrets));

    var parsed = parseJson(res.text);
    var body = parsed.ok ? parsed.value : null;
    if (!res.ok) {
      var msg = pickError(body) || ('HTTP ' + res.status);
      return fail(scrub('فشل الموديل: ' + msg, secrets));
    }
    if (!body) return fail('رد الموديل مش JSON مفهوم');

    var text = provider === 'gemini'
      ? ((((body.candidates || [])[0] || {}).content || {}).parts || []).map(function (x) { return x.text || ''; }).join('')
      : ((((body.choices || [])[0] || {}).message) || {}).content || '';

    var data = {
      text: scrub(String(text || '').trim(), secrets),
      provider: provider,
      model: body.model || model,
      usage: body.usage || body.usageMetadata || null,
      keyMasked: maskSecret(key)
    };
    if (!data.text) return fail('رد فاضي من الموديل', data);
    return ok(data);
  }
};

function readKey(ctx, name) {
  var s = (ctx && ctx.secrets) || {};
  var v = s[name] || s.aiKey || s.openrouter || s.groq || s.gemini;
  return typeof v === 'string' && v.trim() ? v.trim() : '';
}

function num(v, d) {
  var n = Number(v);
  return isNaN(n) ? d : n;
}

function pickError(body) {
  if (!body) return '';
  if (typeof body.error === 'string') return body.error;
  if (body.error && body.error.message) return body.error.message;
  if (body.message) return String(body.message);
  return '';
}

export default node;
