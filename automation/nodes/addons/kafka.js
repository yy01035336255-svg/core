/* الأتمتة — Kafka عبر REST Proxy (Confluent)
   GET {url}/topics · /topics/{name} · /brokers
   Basic auth أو بدون (لو الـproxy مفتوح محليًا). */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'kafka', group: 'أتمتة', name: 'Kafka — المواضيع', icon: '◈', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا مواضيع Kafka والـbrokers من الـREST Proxy.',
  inputs: 1, outputs: [{ id: 'main', label: 'المواضيع' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الـREST Proxy', type: 'text', required: true, default: 'http://127.0.0.1:8082' },
    { key: 'username', label: 'اسم المستخدم (اختياري)', type: 'text', required: false, default: '' },
    { key: 'keyName', label: 'اسم السر في الإعدادات (اختياري)', type: 'text', required: false, default: 'kafkaSecret' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'topics', options: [
      { value: 'topics', label: 'المواضيع' }, { value: 'brokers', label: 'الـbrokers' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Kafka · ' + p.action : 'Kafka'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الـREST Proxy فاضي');
    var headers = { Accept: 'application/vnd.api+json' };
    var sec = secret(ctx.secrets, p, 'kafkaSecret');
    if (sec) headers.Authorization = p.username ? 'Basic ' + btoa(String(p.username) + ':' + sec) : 'Bearer ' + sec;
    var res = await call(ctx, { url: url + (p.action === 'brokers' ? '/brokers' : '/topics'), method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Kafka REST', res));
    var list = (res.json && res.json.data) || (Array.isArray(res.json) ? res.json : []);
    if (!Array.isArray(list)) list = [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id || x.topic_name || x.cluster_id || x.broker_id, host: x.host || null, port: x.port || null, topic: x.topic_name || null }; }) });
  }
};
