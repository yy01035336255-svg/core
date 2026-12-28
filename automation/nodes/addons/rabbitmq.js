/* الأتمتة — RabbitMQ Management API
   GET {url}/api/queues · /api/overview · /api/nodes
   Basic auth (user:pass). */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { queues: '/api/queues?columns=name,messages,consumers,state', overview: '/api/overview', nodes: '/api/nodes' };

export default {
  id: 'rabbitmq', group: 'أتمتة', name: 'RabbitMQ — الطوابير', icon: '◈', color: '#ff6600',
  description: 'بيقرا الطوابير وحالتها من RabbitMQ Management API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الطوابير' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط الإدارة', type: 'text', required: true, default: 'http://127.0.0.1:15672' },
    { key: 'username', label: 'اسم المستخدم', type: 'text', required: true, default: 'guest' },
    { key: 'keyName', label: 'اسم سر الباسورد في الإعدادات', type: 'text', required: false, default: 'rabbitPassword' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'queues', options: [
      { value: 'queues', label: 'الطوابير' }, { value: 'overview', label: 'نظرة عامة' }, { value: 'nodes', label: 'النودز' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.action ? 'RabbitMQ · ' + p.action : 'RabbitMQ'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var password = secret(ctx.secrets, p, 'rabbitPassword');
    if (!password) return fail('باسورد RabbitMQ غير مضبوط — ضيفه من إعدادات المنصة (rabbitPassword)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الإدارة فاضي');
    var res = await call(ctx, {
      url: url + (PATHS[p.action] || PATHS.queues), method: 'GET',
      headers: { Authorization: 'Basic ' + btoa(String(p.username || 'guest') + ':' + password), Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 20000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('RabbitMQ', res));
    if (p.action === 'overview') {
      var o = res.json || {};
      return ok({ version: o.rabbitmq_version, queues: o.object_totals && o.object_totals.queues, messages: o.queue_totals && o.queue_totals.messages, consumers: o.object_totals && o.object_totals.consumers });
    }
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.map(function (x) { return { name: x.name, vhost: x.vhost || null, messages: x.messages, consumers: x.consumers, state: x.state || null }; }) });
  }
};
