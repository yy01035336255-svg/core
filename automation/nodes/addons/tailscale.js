/* الأتمتة — Tailscale API
   GET https://api.tailscale.com/api/v2/tailnet/{tailnet}/devices
   المفتاح من ctx.secrets (Tailscale → Settings → Keys). */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'tailscale', group: 'سيرفرات', name: 'Tailscale — الأجهزة', icon: '⬢', color: 'var(--ink, #1c1c1c)',
  description: 'بيجيب أجهزة الـtailnet وحالتها من Tailscale API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الأجهزة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'tailscaleKey' },
    { key: 'tailnet', label: 'الـtailnet', type: 'text', required: true, default: '-', help: 'اكتب - لو هتستخدم الـtailnet الافتراضي بتاع المفتاح.' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Tailscale'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'tailscaleKey');
    if (!key) return fail('مفتاح Tailscale غير مضبوط — ضيفه من إعدادات المنصة (tailscaleKey)');
    var tailnet = tpl(ctx, p.tailnet || '-');
    var res = await call(ctx, {
      url: 'https://api.tailscale.com/api/v2/tailnet/' + encodeURIComponent(tailnet) + '/devices',
      method: 'GET',
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Tailscale', res));
    var list = (res.json && res.json.devices) || [];
    return ok({
      count: list.length,
      items: list.map(function (d) {
        return { name: d.name || d.hostname, os: d.os, online: !!d.online, ip: (d.addresses && d.addresses[0]) || null, lastSeen: d.lastSeen || null, user: d.user || null };
      })
    });
  }
};
