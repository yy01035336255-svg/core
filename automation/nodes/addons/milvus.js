/* الأتمتة — Milvus (REST v2)
   POST {url}/v2/vectordb/collections/list — Bearer token (Zilliz / Milvus) */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'milvus', group: 'قواعد بيانات', name: 'Milvus — المجموعات', icon: '▣', color: '#00b3e6',
  description: 'بيقرا مجموعات المتجهات من Milvus أو Zilliz عبر REST v2.',
  inputs: 1, outputs: [{ id: 'main', label: 'المجموعات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط الـAPI', type: 'text', required: true, default: 'https://in03-xxxx.serverless.aws-eu-central-1.cloud.zilliz.com', help: 'Milvus محلي: http://127.0.0.1:19530' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'milvusToken' },
    { key: 'db', label: 'اسم القاعدة', type: 'text', required: false, default: 'default' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Milvus'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'milvusToken');
    if (!token) return fail('توكن Milvus غير مضبوط — ضيفه من إعدادات المنصة (milvusToken)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الـAPI فاضي');
    var res = await call(ctx, {
      url: url + '/v2/vectordb/collections/list', method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dbName: tpl(ctx, p.db || 'default') }),
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Milvus', res));
    if (res.json && res.json.code && res.json.code !== 0 && res.json.code !== 200) return fail('Milvus: ' + (res.json.message || ('كود ' + res.json.code)));
    var list = (res.json && res.json.data) || [];
    return ok({ count: Array.isArray(list) ? list.length : 0, collections: list });
  }
};
