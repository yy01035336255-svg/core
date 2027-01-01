/* الأتمتة — StackStorm (تنفيذ)
   ينفّذ action على StackStorm. مفتاح: st2Token + رابط السيرفر.
   مخرج: {ok, data, error} — data = {executionId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'stackstorm', group: 'أتمتة', name: 'StackStorm', icon: '⚡', color: 'var(--muted, #5a5850)',
  description: 'ينفّذ action على StackStorm.', inputs: 1,
  outputs: [{ id: 'main', label: 'التنفيذ' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'st2Token' },
    { key: 'server', label: 'رابط السيرفر', type: 'text', required: true, default: '', placeholder: 'https://st2.example.com' },
    { key: 'action', label: 'اسم الـ action', type: 'text', required: true, default: '', placeholder: 'core.local' },
    { key: 'params', label: 'الباراميترات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.action) || 'StackStorm'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'st2Token'] || secrets.st2Token || '';
    if (!token) return fail('توكن StackStorm غير مضبوط — ضيفه من إعدادات المنصة (st2Token)');
    if (!p.server || !p.action) return fail('رابط السيرفر واسم الـ action مطلوبين');
    var base = String(p.server).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var raw = template(p.params, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var params = {};
    try { params = JSON.parse(raw || '{}'); } catch (e) { params = {}; }
    var res = await httpCall(ctx, { url: base + '/api/v1/executions', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Token': token },
      body: JSON.stringify({ action: p.action, parameters: params }), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('StackStorm رفض التنفيذ: ' + (((out && (out.faultstring || out.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ executionId: (out && out.id) || null, status: (out && out.status) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
