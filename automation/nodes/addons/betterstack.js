/* الأتمتة — Better Stack (Uptime)
   GET https://uptime.betterstack.com/api/v2/monitors — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'betterstack', group: 'برمجة', name: 'Better Stack — المونيتورز', icon: '▲', color: '#111827',
  description: 'بيقرا مونيتورز الموقع وحالتها من Better Stack.',
  inputs: 1, outputs: [{ id: 'main', label: 'المونيتورز' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'betterstackKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Better Stack'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'betterstackKey');
    if (!key) return fail('مفتاح Better Stack غير مضبوط — ضيفه من إعدادات المنصة (betterstackKey)');
    var res = await call(ctx, { url: 'https://uptime.betterstack.com/api/v2/monitors', method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Better Stack', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (x) { var a = x.attributes || {}; return { id: x.id, name: a.pronounceable_name || a.url, url: a.url, status: a.status, paused: !!a.paused }; }) });
  }
};
