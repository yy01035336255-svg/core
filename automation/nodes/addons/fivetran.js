/* الأتمتة — Fivetran
   GET https://api.fivetran.com/v1/connectors — Basic (API key:secret) */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'fivetran', group: 'بيانات', name: 'Fivetran — الاتصالات', icon: '◇', color: '#0073ff',
  description: 'بيقرا كونيكتورز Fivetran وحالتها.',
  inputs: 1, outputs: [{ id: 'main', label: 'الكونيكتورز' }], requiresKey: true,
  fields: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم السر في الإعدادات', type: 'text', required: false, default: 'fivetranSecret' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 50 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Fivetran'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var secretVal = secret(ctx.secrets, p, 'fivetranSecret');
    if (!secretVal) return fail('سر Fivetran غير مضبوط — ضيفه من إعدادات المنصة (fivetranSecret)');
    if (!p.apiKey) return fail('API Key بتاع Fivetran مطلوب');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 50));
    var res = await call(ctx, {
      url: 'https://api.fivetran.com/v1/connectors?limit=' + limit, method: 'GET',
      headers: { Authorization: 'Basic ' + btoa(String(p.apiKey) + ':' + secretVal), Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Fivetran', res));
    var list = (res.json && res.json.data && res.json.data.items) || [];
    return ok({ count: list.length, items: list.map(function (c) { return { id: c.id, schema: c.schema, service: c.service, paused: !!c.paused, syncState: c.status && c.status.sync_state }; }) });
  }
};
