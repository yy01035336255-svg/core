/* الأتمتة — عقدة ١٤: ويب هوك للخارج
   تبعت JSON لأي رابط خارجي، مع سر اختياري وتوقيع HMAC.
   مخرج: {ok, data, error} — data = {sent, status, response} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var node = {
  id: 'webhook-out',
  group: 'integration',
  name: 'ويب هوك للخارج',
  icon: '📤',
  color: '#0891b2',
  description: 'يبعت بيانات المسار لأي خدمة خارجية عبر رابط ويب هوك.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }],
  requiresKey: false,
  fields: [
    { key: 'url', label: 'الرابط', type: 'text', required: true, default: '', placeholder: 'https://example.com/hook' },
    { key: 'method', label: 'نوع الطلب', type: 'select', required: false, default: 'POST',
      options: [{ value: 'POST', label: 'POST' }, { value: 'PUT', label: 'PUT' }, { value: 'PATCH', label: 'PATCH' }] },
    { key: 'payload', label: 'البيانات', type: 'code', required: false, default: '{{input}}',
      help: 'JSON، ويقدر يستخدم {{input.field}}.' },
    { key: 'secretName', label: 'اسم السر في الإعدادات', type: 'text', required: false, default: 'webhookSecret',
      help: 'اختياري — لو موجود، بيتبعت في هيدر x-signature (HMAC-SHA256) وفي x-webhook-secret.' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],

  subtitle: function (p) { return String((p && p.url) || '').replace(/^https?:\/\//, '').slice(0, 40) || 'ويب هوك'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var url = template(p.url, scope);
    if (!url) return fail('الرابط مطلوب');

    var raw = template(p.payload, scope);
    var parsed = parseJson(raw);
    var body = parsed.ok && parsed.value !== null ? JSON.stringify(parsed.value) : JSON.stringify({ text: raw });

    var headers = { 'Content-Type': 'application/json' };
    var secret = secrets[p.secretName || 'webhookSecret'] || '';
    if (secret) {
      headers['x-webhook-secret'] = secret;
      headers['x-signature'] = await hmac(body, secret);
    }

    var res = await httpCall(ctx, { url: url, method: String(p.method || 'POST').toUpperCase(), headers: headers, body: body, timeoutMs: p.timeoutMs });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('الخدمة رفضت الطلب: HTTP ' + res.status, secrets), { status: res.status });

    return ok({ sent: true, status: res.status, response: parseJson(res.text).value, signed: !!secret, secretMasked: secret ? maskSecret(secret) : null });
  }
};

async function hmac(text, key) {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    var enc = new TextEncoder();
    var k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    var sig = await crypto.subtle.sign('HMAC', k, enc.encode(text));
    return Array.from(new Uint8Array(sig)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  } catch (e) { return ''; }
}

export default node;
