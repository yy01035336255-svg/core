/* الأتمتة — Supabase Edge Function (نداء)
   بينادي Edge Function على مشروع المستخدم (رابطه هو + مفتاحه).
   مخرج: {ok, data, error} — data = {status, body} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'supabaseedge', group: 'أتمتة', name: 'Supabase Edge Function', icon: '⚡', color: '#3ECF8E',
  description: 'بينادي Edge Function على مشروع Supabase بتاع المستخدم.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'supabaseAnonKey' },
    { key: 'projectUrl', label: 'رابط المشروع', type: 'text', required: true, default: '', placeholder: 'https://xxxx.supabase.co' },
    { key: 'functionName', label: 'اسم الدالة', type: 'text', required: true, default: '' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.functionName) || 'Edge Function'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'supabaseAnonKey'] || secrets.supabaseAnonKey || '';
    if (!key) return fail('مفتاح Supabase غير مضبوط — ضيفه من إعدادات المنصة (supabaseAnonKey)');
    if (!p.projectUrl || !p.functionName) return fail('رابط المشروع واسم الدالة مطلوبين');
    var base = String(p.projectUrl).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: base + '/functions/v1/' + encodeURIComponent(p.functionName), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, apikey: key },
      body: raw || '{}', timeoutMs: 45000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Edge Function رجّعت خطأ: HTTP ' + res.status, secrets));
    return ok({ status: res.status, body: parseJson(res.text).value, keyMasked: maskSecret(key) });
  }
};
export default node;
