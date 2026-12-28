/* الأتمتة — Google Cloud (Compute API)
   GET https://compute.googleapis.com/compute/v1/projects/{p}/zones/{z}/instances
   محتاج Access Token لـGoogle Cloud من ctx.secrets. */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'gcp', group: 'سيرفرات', name: 'Google Cloud — الـVMs', icon: '⬢', color: '#4285f4',
  description: 'بيقرا الـinstances من Google Compute Engine بتوكن وصول.',
  inputs: 1, outputs: [{ id: 'main', label: 'الـVMs' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'gcpToken' },
    { key: 'project', label: 'Project ID', type: 'text', required: true, default: '' },
    { key: 'zone', label: 'الـzone', type: 'text', required: true, default: 'us-central1-a' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'instances', options: [
      { value: 'instances', label: 'الـinstances' }, { value: 'disks', label: 'الأقراص' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.project ? 'GCP · ' + p.project : 'GCP'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'gcpToken');
    if (!token) return fail('توكن Google Cloud غير مضبوط — ضيفه من إعدادات المنصة (gcpToken)');
    var project = tpl(ctx, p.project);
    var zone = tpl(ctx, p.zone);
    if (!project || !zone) return fail('Project ID والـzone مطلوبين');
    var kind = p.action === 'disks' ? 'disks' : 'instances';
    var res = await call(ctx, {
      url: 'https://compute.googleapis.com/compute/v1/projects/' + encodeURIComponent(project)
        + '/zones/' + encodeURIComponent(zone) + '/' + kind,
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Google Cloud', res));
    var list = (res.json && res.json.items) || [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return {
          name: x.name, status: x.status || null, zone: (x.zone && String(x.zone).split('/').pop()) || null,
          machineType: (x.machineType && String(x.machineType).split('/').pop()) || null,
          internalIp: (x.networkInterfaces && x.networkInterfaces[0] && x.networkInterfaces[0].networkIP) || null
        };
      })
    });
  }
};
