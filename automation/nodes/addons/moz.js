/* الأتمتة — Moz (Links API)
   POST https://lsapi.seomoz.com/v2/url_metrics — Basic (Access ID:Secret) */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'moz', group: 'بيانات', name: 'Moz — قوة الدومين', icon: '◇', color: '#00a3e0',
  description: 'بيجيب Domain Authority واللينكات من Moz Links API.',
  inputs: 1, outputs: [{ id: 'main', label: 'المقاييس' }], requiresKey: true,
  fields: [
    { key: 'accessId', label: 'Access ID', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم السر في الإعدادات', type: 'text', required: false, default: 'mozSecret' },
    { key: 'target', label: 'الدومين أو الرابط', type: 'text', required: true, default: '{{input.domain}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.target ? 'Moz · ' + p.target : 'Moz'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var sec = secret(ctx.secrets, p, 'mozSecret');
    if (!sec) return fail('سر Moz غير مضبوط — ضيفه من إعدادات المنصة (mozSecret)');
    if (!p.accessId) return fail('Access ID بتاع Moz مطلوب');
    var target = tpl(ctx, p.target);
    if (!target) return fail('الدومين مطلوب');
    var res = await call(ctx, {
      url: 'https://lsapi.seomoz.com/v2/url_metrics', method: 'POST',
      headers: { Authorization: 'Basic ' + btoa(String(p.accessId) + ':' + sec), 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets: [target] }), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Moz', res));
    var list = (res.json && res.json.results) || [];
    return ok({ count: list.length, items: list });
  }
};
