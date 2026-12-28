/* اختبار تشغيل حقيقي لعُقد addons — من غير أي مفتاح حقيقي ومن غير شبكة بره.
   التشغيل: node automation/nodes/addons/selftest.mjs
   بيرفع سيرفر وهمي بيحاكي ردود كل خدمة، بيوجّه نداءات العُقد عليه، وبيتأكد إن:
   ١) النداء بيتبني صح والهيدرز بتوصل. ٢) الناتج فيه الحقول المتوقعة.
   ٣) من غير مفتاح العقدة بترفض برسالة عربي واضحة مش بتوقع. */
import http from 'node:http';
import { NODES } from './index.js';

const ROUTES = {
  'GET /api/v1/namespaces/default/pods': [200, { items: [
    { metadata: { name: 'web-1', namespace: 'default', creationTimestamp: '2026-12-28T00:00:00Z' }, status: { phase: 'Running' }, spec: { containers: [{ image: 'nginx:1.27' }] } },
    { metadata: { name: 'api-1', namespace: 'default' }, status: { phase: 'Pending' }, spec: { containers: [{ image: 'node:22' }] } }
  ] }],
  'GET /api/v1/nodes': [200, { items: [{ metadata: { name: 'node-1' }, status: { conditions: [{ type: 'Ready' }] } }] }],
  'GET /v1.43/containers/json': [200, [{ Id: 'abc123def456789', Names: ['/web'], Image: 'nginx', State: 'running', Status: 'Up 2 hours' }]],
  'GET /v1.43/images/json': [200, [{ Id: 'sha256:aaa111bbb222', RepoTags: ['nginx:latest'], Size: 123456 }]],
  'GET /v1.43/info': [200, { Name: 'docker-host', Containers: 3, ContainersRunning: 2, Images: 5, ServerVersion: '27.0.3' }],
  'GET /api2/json/nodes': [200, { data: [{ node: 'pve', status: 'online', uptime: 86400, maxcpu: 8, maxmem: 34359738368 }] }],
  'GET /api2/json/version': [200, { data: { version: '8.2.4', release: '8.2' } }],
  'GET /api/project.all': [200, [{ projectId: 'p1', name: 'shop', applications: [{}, {}, {}] }]],
  'POST /t1/oauth2/v2.0/token': [200, { access_token: 'mock-token', expires_in: 3600 }],
  'GET /api/v2/tailnet/-/devices': [200, { devices: [{ name: 'laptop.tailnet.ts.net', os: 'linux', online: true, addresses: ['100.64.0.1'], lastSeen: '2026-12-28T20:00:00Z', user: 'owner@example.com' }] }],
  'GET /subscriptions/sub1/resourcegroups': [200, { value: [{ name: 'rg1', location: 'westeurope', type: 'Microsoft.Resources/resourceGroups', id: '/subscriptions/sub1/resourceGroups/rg1' }] }],
  'GET /compute/v1/projects/proj1/zones/us-central1-a/instances': [200, { items: [{ name: 'vm-1', status: 'RUNNING', zone: 'projects/proj1/zones/us-central1-a', machineType: 'projects/proj1/zones/us-central1-a/machineTypes/e2-small', networkInterfaces: [{ networkIP: '10.0.0.2' }] }] }],
  'GET /config/': [200, { apps: { http: { servers: { srv0: { listen: [':443'] } } } } }],
  'GET /reverse_proxy/upstreams': [200, [{ address: '10.0.0.5:8080' }]],
  'GET /api/http/routers': [200, [{ name: 'r1@docker', status: 'enabled', rule: 'Host(`shop.example`)', provider: 'docker', service: 's1' }]],
  'GET /api/version': [200, { Version: 'v3.1.2' }],
  'GET /v2/info': [200, { api: { version: 'v3.0' } }],
  'GET /v2/services/haproxy/configuration/backends': [200, { data: [{ name: 'be1', mode: 'http', balance: { algorithm: 'roundrobin' } }] }],
  'GET /v2/services/haproxy/stats': [200, [{ name: 'be1', status: 'UP' }]],
  'GET /n8n/api/v1/workflows': [200, { data: [{ id: 'wf1', name: 'Daily report', active: true, nodes: [{}, {}, {}], updatedAt: '2026-12-28T10:00:00Z' }] }],
  'GET /n8n/api/v1/executions': [200, { data: [{ id: 'e1', workflowId: 'wf1', status: 'success', startedAt: '2026-12-28T09:00:00Z' }] }],
  'GET /af/api/v1/dags': [200, { dags: [{ dag_id: 'etl', is_paused: false, schedule_interval: '@daily', owners: ['ops'] }] }],
  'GET /api/flows': [200, [{ id: 'f1', name: 'etl', created: '2026-12-28T00:00:00Z', tags: ['prod'] }]],
  'POST /dg/graphql': [200, { data: { runsOrError: { __typename: 'Runs', results: [{ runId: 'r1', jobName: 'etl', status: 'SUCCESS', startTime: 1, endTime: 2 }] } } }],
  'GET /kestra/api/v1/flows': [200, { results: [{ id: 'kf1', namespace: 'company', state: { current: 'RUNNING' }, created: '2026-12-28T00:00:00Z' }] }],
  'GET /nr/flows': [200, [{ id: 't1', type: 'tab', label: 'Main flow' }, { id: 'n1', type: 'inject', z: 't1', name: 'start' }]],
  'GET /ap/api/v1/flows': [200, { data: [{ id: 'ap1', displayName: 'Sync', status: 'ENABLED', updated: '2026-12-28T00:00:00Z' }] }],
  'GET /bb/api/applications': [200, [{ _id: 'app1', name: 'Shop admin', updatedAt: '2026-12-28T00:00:00Z' }]],
  'GET /rmq/api/queues': [200, [{ name: 'orders', vhost: '/', messages: 12, consumers: 2, state: 'running' }]],
  'GET /kf/topics': [200, [{ topic_name: 'orders', id: 'orders' }]],
  'GET /nats/varz': [200, { version: '2.10.7', uptime: '12h', connections: 3, subscriptions: 40, in_msgs: 900 }],
  'GET /tmp/api/v1/namespaces': [200, { namespaces: [{ namespaceInfo: { name: 'default', state: 'REGISTERED' }, config: { workflowExecutionRetentionTtl: '24h' } }] }],
  'POST /token': [200, { uuid: 'abc-123-def', created_at: '2026-12-28T00:00:00Z' }],
  'GET /token/abc-123-def/requests': [200, { data: [{ method: 'POST', ip: '1.2.3.4', created_at: '2026-12-28T00:00:00Z', content: '{"hello":1}' }] }],
  'POST /v3/mg.example.com/messages': [200, { id: '<2026@mg.example.com>', message: 'Queued. Thank you.' }],
  'POST /emails': [200, { id: 're_123456' }],
  'POST /v3/smtp/email': [201, { messageId: '<2026@smtp-relay.brevo.com>' }],
  'POST /messages': [200, { messages: [{ id: 'wamid.TEST123' }] }],
  'GET /contacts': [200, { data: [{ id: 1, attributes: { email: 'a@example.com', name: 'عميل' }, createdAt: 1700000000 }] }],
  'POST /v1/graphql': [200, { data: { users: [{ id: 1 }, { id: 2 }] } }],
  'POST /v2/vectordb/collections/list': [200, { code: 0, data: ['docs', 'faq'] }],
  'GET /api/v1/clusters': [200, { clusters: [{ id: 'c1', name: 'shop', state: 'CREATED', plan: 'SERVERLESS', regions: [{ name: 'eu-central-1' }] }] }],
  'POST /api/v2/statements': [200, { statementHandle: 'h1', resultSetMetaData: { rowType: [{ name: 'V' }] }, data: [['8.30.1']] }],
  'POST /bigquery/v2/projects/proj1/queries': [200, { schema: { fields: [{ name: 'ok' }] }, rows: [{ f: [{ v: '1' }] }], totalRows: '1' }],
  'GET /api/rest/v2/keyspaces': [200, { data: ['shop', 'crm'] }],
  'GET /crm/v3/objects/contacts': [200, { results: [{ id: '1', properties: { email: 'a@example.com', firstname: 'أحمد' } }] }],
  'GET /v1/deals': [200, { data: [{ id: 1, title: 'ديل', value: 500, status: 'open', owner_id: 7 }] }],
  'GET /api/3/contacts': [200, { contacts: [{ id: '1', email: 'a@example.com', firstName: 'أحمد', lastName: 'علي', cdate: '2026-12-01' }] }],
  'GET /api/lists': [200, { data: [{ id: 'L1', attributes: { name: 'Newsletter', created: '2026-12-01' } }] }],
  'GET /v3/subscribers': [200, { subscribers: [{ id: 1, email_address: 'a@example.com', state: 'active', created_at: '2026-12-01' }], total_subscribers: 1 }],
  'POST /v1beta/properties/123456789:runReport': [200, { dimensionHeaders: [{ name: 'date' }], metricHeaders: [{ name: 'activeUsers' }], rows: [{ dimensionValues: [{ value: '20261228' }], metricValues: [{ value: '5' }] }] }],
  'POST /api/v1/stats/aggregate': [200, { results: { visitors: { value: 10 } } }],
  'POST /webmasters/v3/sites/https%3A%2F%2Fexample.com%2F/searchAnalytics/query': [200, { rows: [{ keys: ['أتمتة'], clicks: 3, impressions: 40, ctr: 0.075, position: 4.2 }] }],
  'GET /api/v1/query': [200, { status: 'success', data: { result: [{ metric: { __name__: 'up' }, value: [1798495000, '1'] }] } }],
  'GET /incidents': [200, { incidents: [{ id: 'P1', title: 'الداتابيز وقعت', status: 'triggered', urgency: 'high', service: { summary: 'api' }, created_at: '2026-12-28T20:00:00Z' }] }],
  'GET /v2/alerts': [200, { data: [{ id: 'o1', message: 'CPU عالي', status: 'open', priority: 'P1', createdAt: '2026-12-28T20:00:00Z' }] }],
  'GET /api/v2/monitors': [200, { data: [{ id: 'm1', attributes: { pronounceable_name: 'الموقع', url: 'https://x.example', status: 'up', paused: false } }] }],
  'GET /wp-json/wp/v2/posts': [200, [{ id: 5, title: { rendered: 'أول مقال' }, link: 'https://blog/x', date: '2026-12-28', status: 'publish' }]],
  'GET /ghost/api/content/posts/': [200, { posts: [{ id: 'g1', title: 'مقال جوست', url: 'https://blog/g1', published_at: '2026-12-28', status: 'published' }] }],
  'GET /v2/sites': [200, { sites: [{ id: 'w1', displayName: 'موقعي', shortName: 'mysite', lastPublished: '2026-12-28' }] }],
  'GET /rest/v1/designs': [200, { items: [{ id: 'd1', title: 'بوست', urls: { edit_url: 'https://canva/d1' }, created_at: '2026-12-28' }] }],
  'GET /search/photos': [200, { results: [{ id: 'u1', alt_description: 'بحر', urls: { small: 'https://u/s', full: 'https://u/f' }, user: { name: 'مصور' } }] }],
  'GET /v1/search': [200, { photos: [{ id: 1, alt: 'مدينة', src: { medium: 'https://p/m', original: 'https://p/o' }, photographer: 'مصور' }] }],
  'GET /v2/boards': [200, { data: [{ id: 'b1', name: 'خطة', viewLink: 'https://miro/b1', modifiedAt: '2026-12-28' }] }],
  'GET /v1/me': [200, { data: { id: 'me1', username: 'youssef', name: 'يوسف', url: 'https://medium/@y' } }],
  'POST /site-list/v2/sites/query': [200, { sites: [{ id: 'wx1', displayName: 'موقع وِكس', viewUrl: 'https://wix/x', published: true }] }],
  'GET /1.0/commerce/products': [200, { products: [{ id: 'sq1', name: 'منتج', type: 'PHYSICAL', url: 'https://sq/1' }] }],
  'GET /api/v1/connections': [200, { data: [{ connectionId: 'c1', name: 'pg→bq', status: 'active' }] }],
  'GET /v1/connectors': [200, { data: { items: [{ id: 'f1', schema: 'public', service: 'postgres', paused: false, status: { sync_state: 'scheduled' } }] } }],
  'GET /api/dashboard': [200, [{ id: 1, name: 'المبيعات', collection_id: 3, updated_at: '2026-12-28' }]],
  'GET /api/v1/dashboard/': [200, { result: [{ id: 1, dashboard_title: 'اللوحة', published: true, changed_on: '2026-12-28' }] }],
  'GET /api/v2/accounts/123/runs/': [200, { data: [{ id: 9, status_humanized: 'Success', job: { name: 'nightly' }, started_at: '2026-12-28', finished_at: '2026-12-28' }] }],
  'GET /api/v1/': [200, '<html><body>صفحة مسحوبة</body></html>'],
  'GET /zone/get_active_zones': [200, [{ name: 'zone1', type: 'residential', plan: { type: 'static' } }]],
  'GET /v3/article': [200, { objects: [{ title: 'مقال', type: 'article', text: 'محتوى المقال', pageUrl: 'https://x.example' }] }],
  'GET /api/v1/datasets/list': [200, [{ ref: 'user/data', title: 'داتا', totalBytes: 1000, lastUpdated: '2026-12-28' }]],
  'GET /api/1.1/obj/user': [200, { response: { results: [{ _id: 'b1', email: 'a@example.com' }], remaining: 3 } }],
  'GET /app-1/bl-12345678/data/Person': [200, [{ objectId: 'p1', name: 'أحمد' }]],
  'GET /api:meta/swagger': [200, { swagger: '2.0', info: { title: 'Xano API' } }],
  'POST /api/v2/apps/app1/tables/Orders/Action': [200, [{ ID: 'o1', Status: 'جديد' }]],
  'GET /api/v2/organizations': [200, { data: [{ id: 1, name: 'تنظيمي', subdomain: 'youssef' }] }],
  'GET /search': [200, { hits: [{ title: 'نتيجة', url: 'https://r.example', snippets: ['مقتطف'] }] }],
  'POST /text-to-image/v1': [200, { ok: true }],
  'POST /v1/images/generation': [200, { images: [{ url: 'https://img/1.png' }] }],
  'POST /v1/text/chatcompletion_v2': [200, { choices: [{ message: { content: 'رد مينيماكس' } }], usage: { total_tokens: 12 } }],
  'POST /v1/command': [200, { data: 'نص جاسبر' }],
  'POST /workflow/run': [200, { id: 'run1', output: 'نص كوبي' }],
  'POST /v2/business/content/chatsonic': [200, { text: 'نص رايتسونيك' }],
  'POST /v1/ryte': [200, { data: [{ text: 'نص رايتر' }] }],
  'POST /studio/v1/chat/completions': [200, { choices: [{ message: { content: 'رد AI21' } }] }],
  'POST /api/clip-projects': [200, { id: 'p1', status: 'queued' }],
  'POST /v1/sessions': [200, { session_id: 's1', url: 'https://devin/s1', status: 'running' }],
  'GET /v1/contacts/': [200, { contacts: [{ id: 'c1', firstName: 'أحمد', lastName: 'علي', email: 'a@example.com', phone: '0100' }] }],
  'GET /v1/products': [200, { data: [{ id: 'l1', attributes: { name: 'منتج', price: 100, status: 'published' } }] }],
  'GET /products': [200, { data: [{ id: 'p1', name: 'خطة', status: 'active', tax_category: 'standard' }] }],
  'GET /v3/market/buyer/list-purchases': [200, { results: [{ code: 'abc', item: { name: 'قالب' }, license: 'Regular', sold_at: '2026-12-01' }] }],
  'POST /v2/url_metrics': [200, { results: [{ page: 'example.com', domain_authority: 42, root_domains_to_page: 1200 }] }],
  'GET /analytics/v1/': [200, 'Db;Dn;Rk;Or\neg;example.com;1200;5'],
  'GET /api/status-page/main': [200, { publicGroupList: [{ monitorList: [{ name: 'الموقع', type: 'http', url: 'https://x' }] }] }],
  'POST /api_jsonrpc.php': [200, { jsonrpc: '2.0', result: [{ hostid: '1', host: 'srv1' }], id: 1 }],
  'GET /loki/api/v1/labels': [200, { status: 'success', data: ['app', 'job'] }],
  'GET /api/services': [200, { data: ['frontend', 'backend'] }],
  'GET /v1/vaults': [200, [{ id: 'v1', name: 'Personal', type: 'USER_CREATED' }]],
  'GET /rest/orgs': [200, { data: [{ id: 'o1', attributes: { name: 'تنظيمي', slug: 'mine' } }] }],
  'GET /': [200, '<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>a.txt</Key></Contents><Contents><Key>b.jpg</Key></Contents></ListBucketResult>'],
  'POST /': [200, { TableNames: ['users', 'orders'] }],
  'POST /v1/projects/proj1/locations/us-central1/publishers/google/models/gemini-2.0-flash:generateContent': [200, { candidates: [{ content: { parts: [{ text: 'رد فيرتكس' }] }, finishReason: 'STOP' }] }],
  'POST /mcp': [200, { jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'echo', description: 'يرجّع اللي تبعته' }, { name: 'search', description: 'بحث' }] } }],
};

const seen = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = req.method + ' ' + url.pathname;
  seen.push({ key, auth: req.headers.authorization || req.headers['x-api-key'] || req.headers['x-n8n-api-key'] || req.headers['x-budibase-api-key'] || req.headers['api-key'] || req.headers['x-hasura-admin-secret'] || req.headers['x-cassandra-token'] || req.headers['d360-api-key'] || req.headers['x-api-token'] || req.headers['api-token'] || req.headers['applicationaccesskey'] || '' });
  const hit = ROUTES[key];
  if (!hit) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ message: 'no route ' + key })); }
  const isText = typeof hit[1] === 'string';
  res.writeHead(hit[0], { 'Content-Type': isText ? 'text/html; charset=utf-8' : 'application/json' });
  res.end(isText ? hit[1] : JSON.stringify(hit[1]));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const MOCK = 'http://127.0.0.1:' + PORT;

/* أي دومين خارجي بيتحوّل للسيرفر الوهمي، والمسار بيفضل زي ما العقدة كتبته */
const reroute = (url, opts) => fetch(String(url)
  .replace('https://api.tailscale.com', MOCK)
  .replace('https://login.microsoftonline.com', MOCK)
  .replace('https://management.azure.com', MOCK)
  .replace('https://compute.googleapis.com', MOCK)
  .replace('https://webhook.site', MOCK)
  .replace('https://api.mailgun.net', MOCK)
  .replace('https://api.resend.com', MOCK)
  .replace('https://api.brevo.com', MOCK)
  .replace('https://waba-v2.360dialog.io', MOCK)
  .replace('https://driftapi.com', MOCK)
  .replace('https://cockroachlabs.cloud', MOCK)
  .replace('https://bigquery.googleapis.com', MOCK)
  .replace(/https:\/\/[a-z0-9.-]+\.snowflakecomputing\.com/, MOCK)
  .replace('https://api.hubapi.com', MOCK)
  .replace('https://api.pipedrive.com', MOCK)
  .replace('https://a.klaviyo.com', MOCK)
  .replace('https://api.convertkit.com', MOCK)
  .replace('https://analyticsdata.googleapis.com', MOCK)
  .replace('https://plausible.io', MOCK)
  .replace('https://searchconsole.googleapis.com', MOCK)
  .replace('https://api.pagerduty.com', MOCK)
  .replace('https://api.opsgenie.com', MOCK)
  .replace('https://uptime.betterstack.com', MOCK)
  .replace('https://api.webflow.com', MOCK)
  .replace('https://api.canva.com', MOCK)
  .replace('https://api.unsplash.com', MOCK)
  .replace('https://api.pexels.com', MOCK)
  .replace('https://api.miro.com', MOCK)
  .replace('https://api.medium.com', MOCK)
  .replace('https://www.wixapis.com', MOCK)
  .replace('https://api.squarespace.com', MOCK)
  .replace('https://api.fivetran.com', MOCK)
  .replace('https://cloud.getdbt.com', MOCK)
  .replace('https://app.scrapingbee.com', MOCK)
  .replace('https://api.brightdata.com', MOCK)
  .replace('https://api.diffbot.com', MOCK)
  .replace('https://www.kaggle.com', MOCK)
  .replace('https://api.backendless.com', MOCK)
  .replace('https://api.appsheet.com', MOCK)
  .replace('https://api.retool.com', MOCK)
  .replace('https://api.ydc-index.io', MOCK)
  .replace('https://clipdrop-api.co', MOCK)
  .replace('https://api.playground.com', MOCK)
  .replace('https://api.minimax.chat', MOCK)
  .replace('https://api.jasper.ai', MOCK)
  .replace('https://api.copy.ai', MOCK)
  .replace('https://api.writesonic.com', MOCK)
  .replace('https://api.rytr.me', MOCK)
  .replace('https://api.ai21.com', MOCK)
  .replace('https://api.opus.pro', MOCK)
  .replace('https://api.devin.ai', MOCK)
  .replace('https://rest.gohighlevel.com', MOCK)
  .replace('https://api.lemonsqueezy.com', MOCK)
  .replace('https://api.paddle.com', MOCK)
  .replace('https://api.envato.com', MOCK)
  .replace('https://lsapi.seomoz.com', MOCK)
  .replace('https://api.semrush.com', MOCK)
  .replace('https://api.snyk.io', MOCK)
  .replace(/https:\/\/[a-z0-9.-]+\.s3\.[a-z0-9-]+\.amazonaws\.com/, MOCK)
  .replace(/https:\/\/dynamodb\.[a-z0-9-]+\.amazonaws\.com/, MOCK)
  .replace(/https:\/\/[a-z0-9-]+-aiplatform\.googleapis\.com/, MOCK), opts);

const run = (node, params, secrets) => node.execute({
  input: {}, params, vars: {}, secrets: secrets || {},
  http: reroute, log() {}
});

const results = [];
const check = async (name, fn) => {
  try { const d = await fn(); results.push([name, true, d || '']); console.log('PASS  ' + name + (d ? ' — ' + d : '')); }
  catch (e) { results.push([name, false, e.message]); console.log('FAIL  ' + name + ' — ' + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
const byId = Object.fromEntries(NODES.map(n => [n.id, n]));

await check('kubernetes: بودات الـnamespace', async () => {
  const r = await run(byId.kubernetes, { server: MOCK, namespace: 'default', action: 'pods' }, { kubeToken: 'tok-123456789' });
  assert(r.ok, r.error);
  assert(r.data.count === 2, 'العدد مش ٢: ' + r.data.count);
  assert(r.data.items[0].name === 'web-1' && r.data.items[0].image === 'nginx:1.27', 'الاسم/الصورة غلط');
  assert(seen.some(s => s.key === 'GET /api/v1/namespaces/default/pods' && /^Bearer /.test(s.auth)), 'التوكن مش متبعت');
  return '٢ بودات · التوكن اتبعت كـBearer';
});
await check('kubernetes: من غير توكن بيرفض', async () => {
  const r = await run(byId.kubernetes, { server: MOCK, namespace: 'default', action: 'pods' }, {});
  assert(!r.ok && /kubeToken/.test(r.error), 'مرفضش بشكل واضح: ' + JSON.stringify(r));
  return 'رسالة: ' + r.error.slice(0, 60);
});
await check('docker: كل الحاويات', async () => {
  const r = await run(byId.docker, { host: MOCK, action: 'containers' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].state === 'running', 'البيانات غلط');
  return '١ حاوية running';
});
await check('docker: معلومات الـEngine', async () => {
  const r = await run(byId.docker, { host: MOCK, action: 'info' });
  assert(r.ok && r.data.running === 2 && r.data.version === '27.0.3', JSON.stringify(r));
  return 'running=2 · v27.0.3';
});
await check('proxmox: النودز بتوكن API', async () => {
  const r = await run(byId.proxmox, { host: MOCK, tokenId: 'user@pam!auto', action: 'nodes' }, { proxmoxToken: 'secret-123456' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].status === 'online', 'البيانات غلط');
  assert(seen.some(s => s.key === 'GET /api2/json/nodes' && /^PVEAPIToken=user@pam!auto=/.test(s.auth)), 'هيدر التوكن غلط');
  return 'نود واحد online · هيدر PVEAPIToken صح';
});
await check('tailscale: الأجهزة', async () => {
  const r = await run(byId.tailscale, { tailnet: '-', keyName: 'tailscaleKey' }, { tailscaleKey: 'tskey-1234567890' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].online === true, 'البيانات غلط');
  assert(seen.some(s => s.key === 'GET /api/v2/tailnet/-/devices' && /^Bearer tskey-/.test(s.auth)), 'التوكن مش متبعت');
  return 'جهاز واحد online · Bearer تلقائي';
});
await check('dokploy: المشاريع', async () => {
  const r = await run(byId.dokploy, { url: MOCK }, { dokployKey: 'dok-12345678' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].apps === 3, 'عدد الأبلكيشنز غلط');
  assert(seen.some(s => s.key === 'GET /api/project.all' && s.auth === 'dok-12345678'), 'هيدر x-api-key مش واصل');
  return 'مشروع واحد بـ٣ أبلكيشنز';
});
await check('azure: توكن + مجموعات موارد', async () => {
  const r = await run(byId.azure, { tenantId: 't1', clientId: 'c1', subscriptionId: 'sub1', action: 'resourceGroups' }, { azureClientSecret: 's3cret-value' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].name === 'rg1', 'البيانات غلط');
  assert(seen.some(s => s.key === 'POST /t1/oauth2/v2.0/token'), 'مسألش التوكن');
  assert(seen.some(s => s.key === 'GET /subscriptions/sub1/resourcegroups' && /^Bearer mock-token/.test(s.auth)), 'التوكن مش مستخدم في نداء ARM');
  return 'خطوتين: token ثم ARM · Bearer mock-token';
});
await check('gcp: الـinstances', async () => {
  const r = await run(byId.gcp, { project: 'proj1', zone: 'us-central1-a', action: 'instances' }, { gcpToken: 'ya29-mock-123456' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].machineType === 'e2-small' && r.data.items[0].internalIp === '10.0.0.2', 'البيانات غلط');
  return 'vm-1 · e2-small · 10.0.0.2';
});
await check('caddy: الإعدادات الشغالة', async () => {
  const r = await run(byId.caddy, { admin: MOCK, action: 'config' });
  assert(r.ok && r.data.servers[0] === 'srv0', JSON.stringify(r));
  return 'سيرفر srv0';
});
await check('traefik: الراوترز', async () => {
  const r = await run(byId.traefik, { api: MOCK, action: 'routers' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].status === 'enabled', JSON.stringify(r));
  return 'راوتر واحد enabled';
});
await check('haproxy: الباك-إندز', async () => {
  const r = await run(byId.haproxy, { url: MOCK, username: 'admin', action: 'backends' }, { haproxyPassword: 'pass-123456' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].name === 'be1', JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /v2/services/haproxy/configuration/backends' && /^Basic /.test(s.auth)), 'Basic auth مش متبعت');
  return 'be1 · Basic auth صح';
});

await check('n8n: الوركفلوات', async () => {
  const r = await run(byId.n8n, { url: MOCK + '/n8n', action: 'workflows' }, { n8nKey: 'n8n-api-key-123' });
  assert(r.ok, r.error);
  assert(r.data.count === 1 && r.data.items[0].name === 'Daily report' && r.data.items[0].nodes === 3, JSON.stringify(r.data));
  assert(seen.some(s => s.key === 'GET /n8n/api/v1/workflows' && s.auth === 'n8n-api-key-123'), 'X-N8N-API-KEY مش واصل');
  return 'وركفلو Daily report بـ٣ عُقد';
});
await check('n8n: التشغيلات', async () => {
  const r = await run(byId.n8n, { url: MOCK + '/n8n', action: 'executions' }, { n8nKey: 'n8n-api-key-123' });
  assert(r.ok && r.data.items[0].status === 'success', JSON.stringify(r));
  return 'تشغيل واحد success';
});
await check('airflow: الـDAGs', async () => {
  const r = await run(byId.airflow, { url: MOCK + '/af', username: 'admin', action: 'dags' }, { airflowPassword: 'pass-123456' });
  assert(r.ok && r.data.items[0].dag === 'etl' && r.data.items[0].paused === false, JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /af/api/v1/dags' && /^Basic /.test(s.auth)), 'Basic auth مش واصل');
  return 'DAG etl · @daily';
});
await check('prefect: الـflows', async () => {
  const r = await run(byId.prefect, { api: MOCK + '/api', action: 'flows' }, { prefectKey: 'pnu-123456789' });
  assert(r.ok && r.data.items[0].name === 'etl', JSON.stringify(r));
  return 'flow etl';
});
await check('dagster: GraphQL', async () => {
  const r = await run(byId.dagster, { url: MOCK + '/dg', limit: 5 });
  assert(r.ok, r.error);
  assert(r.data.items[0].run === 'r1' && r.data.items[0].status === 'SUCCESS', JSON.stringify(r.data));
  assert(seen.some(s => s.key === 'POST /dg/graphql'), 'مسألش GraphQL');
  return 'run r1 · SUCCESS';
});
await check('kestra: الـflows', async () => {
  const r = await run(byId.kestra, { url: MOCK + '/kestra', action: 'flows' }, { kestraToken: 'ks-12345678' });
  assert(r.ok && r.data.items[0].namespace === 'company', JSON.stringify(r));
  return 'flow في namespace company';
});
await check('node-red: الـtabs', async () => {
  const r = await run(byId['node-red'], { url: MOCK + '/nr', action: 'flows' }, { nodeRedToken: 'nr-12345678' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].label === 'Main flow' && r.data.items[0].nodes === 1, JSON.stringify(r.data));
  return 'tab واحد فيه عقدة';
});
await check('activepieces: الـflows', async () => {
  const r = await run(byId.activepieces, { url: MOCK + '/ap', action: 'flows' }, { activepiecesKey: 'ap-12345678' });
  assert(r.ok && r.data.items[0].name === 'Sync', JSON.stringify(r));
  return 'flow Sync';
});
await check('budibase: التطبيقات', async () => {
  const r = await run(byId.budibase, { url: MOCK + '/bb', action: 'applications' }, { budibaseKey: 'bb-12345678' });
  assert(r.ok && r.data.items[0].name === 'Shop admin', JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /bb/api/applications' && s.auth === 'bb-12345678'), 'x-budibase-api-key مش واصل');
  return 'تطبيق Shop admin';
});
await check('rabbitmq: الطوابير', async () => {
  const r = await run(byId.rabbitmq, { url: MOCK + '/rmq', username: 'guest', action: 'queues' }, { rabbitPassword: 'pass-123456' });
  assert(r.ok && r.data.items[0].name === 'orders' && r.data.items[0].messages === 12, JSON.stringify(r));
  return 'طابور orders · ١٢ رسالة';
});
await check('kafka: المواضيع', async () => {
  const r = await run(byId.kafka, { url: MOCK + '/kf', action: 'topics' });
  assert(r.ok && r.data.items[0].topic === 'orders', JSON.stringify(r));
  return 'topic orders';
});
await check('nats: الحالة', async () => {
  const r = await run(byId.nats, { url: MOCK + '/nats', action: 'varz' });
  assert(r.ok && r.data.connections === 3 && r.data.version === '2.10.7', JSON.stringify(r));
  return 'v2.10.7 · ٣ اتصالات';
});
await check('temporal: الـnamespaces', async () => {
  const r = await run(byId.temporal, { url: MOCK + '/tmp', action: 'namespaces' });
  assert(r.ok && r.data.items[0].name === 'default', JSON.stringify(r));
  return 'namespace default';
});
await check('webhooksite: توكن جديد (من غير حساب)', async () => {
  const r = await run(byId.webhooksite, { action: 'create' });
  assert(r.ok, r.error);
  assert(r.data.tokenId === 'abc-123-def' && /^https:\/\/webhook\.site\//.test(r.data.url), JSON.stringify(r.data));
  return 'رابط: ' + r.data.url;
});
await check('webhooksite: الطلبات', async () => {
  const r = await run(byId.webhooksite, { action: 'requests', tokenId: 'abc-123-def' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].method === 'POST', JSON.stringify(r));
  return 'طلب واحد POST';
});
await check('mcp: قايمة الأدوات', async () => {
  const r = await run(byId.mcp, { url: MOCK + '/mcp', action: 'tools' });
  assert(r.ok && r.data.count === 2 && r.data.items[0].name === 'echo', JSON.stringify(r.data));
  assert(seen.some(s => s.key === 'POST /mcp'), 'مسألش الـMCP server');
  return 'أداتين: echo, search';
});

await check('mailgun: إرسال', async () => {
  const r = await run(byId.mailgun, { domain: 'mg.example.com', from: 'me@example.com', to: 'a@example.com', subject: 'hi', text: 'نص' }, { mailgunKey: 'key-123456789' });
  assert(r.ok, r.error);
  assert(/2026@mg/.test(r.data.id), JSON.stringify(r.data));
  assert(seen.some(s => s.key === 'POST /v3/mg.example.com/messages' && /^Basic /.test(s.auth)), 'Basic auth مش واصل');
  return 'id: ' + r.data.id;
});
await check('resend: إرسال', async () => {
  const r = await run(byId.resend, { from: 'a@example.com', to: 'b@example.com', subject: 'hi', html: '<p>x</p>' }, { resendKey: 're_123456789' });
  assert(r.ok && r.data.id === 're_123456', JSON.stringify(r));
  return 'id: re_123456';
});
await check('brevo: إرسال', async () => {
  const r = await run(byId.brevo, { from: 'a@example.com', to: 'b@example.com', subject: 'hi', html: '<p>x</p>' }, { brevoKey: 'xkeysib-123456' });
  assert(r.ok && /smtp-relay/.test(r.data.messageId), JSON.stringify(r));
  assert(seen.some(s => s.key === 'POST /v3/smtp/email' && s.auth === 'xkeysib-123456'), 'api-key مش واصل');
  return 'messageId: ' + r.data.messageId;
});
await check('360dialog: رسالة واتساب', async () => {
  const r = await run(byId.dialog360, { to: '+20 101 234 5678', text: 'أهلاً' }, { dialog360Key: 'd360-123456' });
  assert(r.ok && r.data.messageId === 'wamid.TEST123', JSON.stringify(r));
  assert(r.data.to === '201012345678', 'تنضيف الرقم غلط: ' + r.data.to);
  return 'wamid + الرقم اتنضّف لـ' + r.data.to;
});
await check('drift: جهات الاتصال', async () => {
  const r = await run(byId.drift, { limit: 10 }, { driftToken: 'drift-123456' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].email === 'a@example.com', JSON.stringify(r));
  return 'جهة اتصال واحدة';
});
await check('hasura: GraphQL', async () => {
  const r = await run(byId.hasura, { url: MOCK, query: 'query { users { id } }' }, { hasuraSecret: 'hasura-123456' });
  assert(r.ok && r.data.data.users.length === 2, JSON.stringify(r));
  assert(seen.some(s => s.key === 'POST /v1/graphql' && s.auth === 'hasura-123456'), 'x-hasura-admin-secret مش واصل');
  return '٢ مستخدم';
});
await check('milvus: المجموعات', async () => {
  const r = await run(byId.milvus, { url: MOCK, db: 'default' }, { milvusToken: 'milvus-123456' });
  assert(r.ok && r.data.count === 2, JSON.stringify(r));
  return 'مجموعتين: docs, faq';
});
await check('cockroach: الكلاسترز', async () => {
  const r = await run(byId.cockroach, {}, { cockroachKey: 'cc-12345678' });
  assert(r.ok && r.data.items[0].name === 'shop', JSON.stringify(r));
  return 'كلاستر shop';
});
await check('snowflake: استعلام', async () => {
  const r = await run(byId.snowflake, { account: 'ab12345.eu-central-1', sql: 'select current_version()' }, { snowflakeToken: 'pat-12345678' });
  assert(r.ok && r.data.rows === 1 && r.data.columns[0] === 'V', JSON.stringify(r));
  return 'صف واحد · عمود V';
});
await check('bigquery: استعلام', async () => {
  const r = await run(byId.bigquery, { project: 'proj1', sql: 'select 1 as ok' }, { gcpToken: 'ya29-mock-123456' });
  assert(r.ok && r.data.items[0].ok === '1', JSON.stringify(r));
  return 'ok=1';
});
await check('astra: الكيز سبيسز', async () => {
  const r = await run(byId.astra, { endpoint: MOCK, action: 'keyspaces' }, { astraToken: 'AstraCS:mock123' });
  assert(r.ok && r.data.count === 2, JSON.stringify(r));
  return 'keyspaces: shop, crm';
});

await check('hubspot: الكونتاكتس', async () => {
  const r = await run(byId.hubspot, { kind: 'contacts', limit: 10, props: 'email,firstname' }, { hubspotKey: 'pat-na1-123456' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].email === 'a@example.com', JSON.stringify(r));
  return 'كونتاكت واحد';
});
await check('pipedrive: الديلز', async () => {
  const r = await run(byId.pipedrive, { kind: 'deals' }, { pipedriveKey: 'pd-12345678' });
  assert(r.ok && r.data.items[0].value === 500, JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /v1/deals' && s.auth === 'pd-12345678'), 'x-api-token مش واصل');
  return 'ديل بـ٥٠٠';
});
await check('activecampaign: الكونتاكتس', async () => {
  const r = await run(byId.activecampaign, { url: MOCK, kind: 'contacts' }, { activecampaignKey: 'ac-12345678' });
  assert(r.ok && r.data.items[0].name === 'أحمد علي', JSON.stringify(r));
  return 'اسم مركّب من الأول والتاني';
});
await check('klaviyo: القوايم', async () => {
  const r = await run(byId.klaviyo, { revision: '2024-10-15' }, { klaviyoKey: 'pk_123456789' });
  assert(r.ok && r.data.items[0].name === 'Newsletter', JSON.stringify(r));
  return 'قايمة Newsletter';
});
await check('convertkit: المشتركين', async () => {
  const r = await run(byId.convertkit, {}, { convertkitSecret: 'ck-12345678' });
  assert(r.ok && r.data.items[0].email === 'a@example.com', JSON.stringify(r));
  return 'مشترك واحد';
});
await check('ga4: تقرير', async () => {
  const r = await run(byId.ga4, { property: 'properties/123456789', metrics: 'activeUsers', dimensions: 'date', days: 7 }, { gcpToken: 'ya29-mock-123456' });
  assert(r.ok && r.data.items[0].activeUsers === '5', JSON.stringify(r));
  return 'activeUsers=5';
});
await check('plausible: إحصائيات', async () => {
  const r = await run(byId.plausible, { site: 'example.com', period: '7d' }, { plausibleKey: 'pl-12345678' });
  assert(r.ok && r.data.results.visitors.value === 10, JSON.stringify(r));
  return 'visitors=10';
});
await check('gsc: الكلمات', async () => {
  const r = await run(byId.gsc, { site: 'https://example.com/', dimension: 'query', days: 28 }, { gcpToken: 'ya29-mock-123456' });
  assert(r.ok && r.data.items[0].key === 'أتمتة' && r.data.items[0].clicks === 3, JSON.stringify(r));
  return 'كلمة «أتمتة» · ٣ نقرات';
});
await check('prometheus: استعلام', async () => {
  const r = await run(byId.prometheus, { url: MOCK, query: 'up' });
  assert(r.ok && r.data.items[0].value === '1', JSON.stringify(r));
  return 'up = 1';
});
await check('pagerduty: الحوادث', async () => {
  const r = await run(byId.pagerduty, { statuses: 'triggered,acknowledged' }, { pagerdutyKey: 'pd-key-123456' });
  assert(r.ok && r.data.items[0].title === 'الداتابيز وقعت', JSON.stringify(r));
  return 'حادثة واحدة';
});
await check('opsgenie: التنبيهات', async () => {
  const r = await run(byId.opsgenie, { query: 'status:open' }, { opsgenieKey: 'og-12345678' });
  assert(r.ok && r.data.items[0].priority === 'P1', JSON.stringify(r));
  return 'تنبيه P1';
});
await check('betterstack: المونيتورز', async () => {
  const r = await run(byId.betterstack, {}, { betterstackKey: 'bs-12345678' });
  assert(r.ok && r.data.items[0].status === 'up', JSON.stringify(r));
  return 'مونيتور up';
});

await check('wordpress: المقالات', async () => {
  const r = await run(byId.wordpress, { url: MOCK, kind: 'posts', perPage: 5 });
  assert(r.ok && r.data.items[0].title === 'أول مقال', JSON.stringify(r));
  return 'مقال واحد';
});
await check('ghost: المقالات', async () => {
  const r = await run(byId.ghost, { url: MOCK, limit: 5 }, { ghostKey: 'ghost-content-1234' });
  assert(r.ok && r.data.items[0].title === 'مقال جوست', JSON.stringify(r));
  return 'مقال جوست';
});
await check('webflow: المواقع', async () => {
  const r = await run(byId.webflow, {}, { webflowKey: 'wf-12345678' });
  assert(r.ok && r.data.items[0].name === 'موقعي', JSON.stringify(r));
  return 'موقع واحد';
});
await check('canva: التصميمات', async () => {
  const r = await run(byId.canva, { limit: 5 }, { canvaKey: 'cnv-12345678' });
  assert(r.ok && r.data.items[0].title === 'بوست', JSON.stringify(r));
  return 'تصميم واحد';
});
await check('unsplash: صور', async () => {
  const r = await run(byId.unsplash, { query: 'بحر' }, { unsplashKey: 'un-12345678' });
  assert(r.ok && r.data.items[0].small === 'https://u/s', JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /search/photos' && /^Client-ID /.test(s.auth)), 'Client-ID مش واصل');
  return 'صورة برابط small';
});
await check('pexels: صور', async () => {
  const r = await run(byId.pexels, { query: 'مدينة', kind: 'photos' }, { pexelsKey: 'px-12345678' });
  assert(r.ok && r.data.items[0].full === 'https://p/o', JSON.stringify(r));
  return 'صورة برابط أصلي';
});
await check('miro: البوردات', async () => {
  const r = await run(byId.miro, { limit: 5 }, { miroKey: 'miro-12345678' });
  assert(r.ok && r.data.items[0].name === 'خطة', JSON.stringify(r));
  return 'بورد واحد';
});
await check('medium: حسابي', async () => {
  const r = await run(byId.medium, { action: 'me' }, { mediumToken: 'mt-12345678' });
  assert(r.ok && r.data.username === 'youssef', JSON.stringify(r));
  return 'المستخدم youssef';
});
await check('wix: المواقع', async () => {
  const r = await run(byId.wix, { limit: 5 }, { wixKey: 'wix-12345678' });
  assert(r.ok && r.data.items[0].name === 'موقع وِكس', JSON.stringify(r));
  return 'موقع واحد';
});
await check('squarespace: المنتجات', async () => {
  const r = await run(byId.squarespace, {}, { squarespaceKey: 'sq-12345678' });
  assert(r.ok && r.data.items[0].name === 'منتج', JSON.stringify(r));
  return 'منتج واحد';
});

await check('airbyte: الاتصالات', async () => {
  const r = await run(byId.airbyte, { url: MOCK, action: 'connections' }, { airbyteToken: 'ab-12345678' });
  assert(r.ok && r.data.items[0].name === 'pg→bq', JSON.stringify(r));
  return 'connection واحدة';
});
await check('fivetran: الكونيكتورز', async () => {
  const r = await run(byId.fivetran, { apiKey: 'key123', limit: 10 }, { fivetranSecret: 'sec-123456' });
  assert(r.ok && r.data.items[0].service === 'postgres', JSON.stringify(r));
  return 'كونيكتور postgres';
});
await check('metabase: الداشبوردات', async () => {
  const r = await run(byId.metabase, { url: MOCK, action: 'dashboards' }, { metabaseKey: 'mb-12345678' });
  assert(r.ok && r.data.items[0].name === 'المبيعات', JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /api/dashboard' && s.auth === 'mb-12345678'), 'x-api-key مش واصل');
  return 'داشبورد «المبيعات»';
});
await check('superset: الداشبوردات', async () => {
  const r = await run(byId.superset, { url: MOCK }, { supersetToken: 'ss-12345678' });
  assert(r.ok && r.data.items[0].title === 'اللوحة', JSON.stringify(r));
  return 'داشبورد «اللوحة»';
});
await check('dbt Cloud: التشغيلات', async () => {
  const r = await run(byId['dbt-cloud'], { account: '123', limit: 5 }, { dbtKey: 'dbt-12345678' });
  assert(r.ok && r.data.items[0].status === 'Success', JSON.stringify(r));
  return 'run ناجح';
});
await check('scrapingbee: سحب صفحة', async () => {
  const r = await run(byId.scrapingbee, { url: 'https://example.com' }, { scrapingbeeKey: 'sb-12345678' });
  assert(r.ok && /صفحة مسحوبة/.test(r.data.html), JSON.stringify(r).slice(0, 200));
  return 'HTML رجع (' + r.data.bytes + ' بايت)';
});
await check('brightdata: الزونات', async () => {
  const r = await run(byId.brightdata, {}, { brightdataToken: 'bd-12345678' });
  assert(r.ok && r.data.items[0].name === 'zone1', JSON.stringify(r));
  return 'زون zone1';
});
await check('diffbot: مقال', async () => {
  const r = await run(byId.diffbot, { url: 'https://x.example', api: 'article' }, { diffbotToken: 'db-12345678' });
  assert(r.ok && r.data.title === 'مقال', JSON.stringify(r));
  return 'عنوان: مقال';
});
await check('kaggle: الداتاسيتس', async () => {
  const r = await run(byId.kaggle, { username: 'youssef' }, { kaggleKey: 'kg-12345678' });
  assert(r.ok && r.data.items[0].ref === 'user/data', JSON.stringify(r));
  return 'داتاسيت user/data';
});

await check('bubble: البيانات', async () => {
  const r = await run(byId.bubble, { url: MOCK, type: 'user', limit: 5 });
  assert(r.ok && r.data.count === 1 && r.data.remaining === 3, JSON.stringify(r));
  return 'سجل واحد + ٣ باقيين';
});
await check('backendless: الجداول', async () => {
  const r = await run(byId.backendless, { appId: 'app-1', table: 'Person' }, { backendlessKey: 'bl-12345678' });
  assert(r.ok && r.data.items[0].name === 'أحمد', JSON.stringify(r));
  return 'صف واحد';
});
await check('xano: نداء endpoint', async () => {
  const r = await run(byId.xano, { url: MOCK, path: '/api:meta/swagger' });
  assert(r.ok && r.data.data.info.title === 'Xano API', JSON.stringify(r));
  return 'رد الـswagger رجع';
});
await check('appsheet: صفوف', async () => {
  const r = await run(byId.appsheet, { appId: 'app1', table: 'Orders' }, { appsheetKey: 'as-12345678' });
  assert(r.ok && r.data.items[0].Status === 'جديد', JSON.stringify(r));
  assert(seen.some(s => s.key === 'POST /api/v2/apps/app1/tables/Orders/Action' && s.auth === 'as-12345678'), 'ApplicationAccessKey مش واصل');
  return 'صف Orders واحد';
});
await check('retool: التنظيمات', async () => {
  const r = await run(byId.retool, {}, { retoolKey: 'rt-12345678' });
  assert(r.ok && r.data.items[0].subdomain === 'youssef', JSON.stringify(r));
  return 'تنظيم واحد';
});

await check('you.com: بحث', async () => {
  const r = await run(byId['you-com'], { query: 'أتمتة' }, { youcomKey: 'you-12345678' });
  assert(r.ok && r.data.items[0].title === 'نتيجة', JSON.stringify(r));
  assert(seen.some(s => s.key === 'GET /search' && s.auth === 'you-12345678'), 'X-API-Key مش واصل');
  return 'نتيجة واحدة';
});
await check('clipdrop: صورة من نص', async () => {
  const r = await run(byId.clipdrop, { prompt: 'قطة' }, { clipdropKey: 'cd-12345678' });
  assert(r.ok, r.error);
  return 'الطلب رجع 200';
});
await check('playground: صورة', async () => {
  const r = await run(byId.playground, { prompt: 'بحر' }, { playgroundKey: 'pg-12345678' });
  assert(r.ok && r.data.count === 1, JSON.stringify(r));
  return 'صورة واحدة';
});
await check('minimax: محادثة', async () => {
  const r = await run(byId.minimax, { model: 'abab6.5s-chat', prompt: 'أهلاً' }, { minimaxKey: 'mm-12345678' });
  assert(r.ok && r.data.text === 'رد مينيماكس', JSON.stringify(r));
  return 'رد مينيماكس';
});
await check('jasper: كتابة', async () => {
  const r = await run(byId.jasper, { command: 'اكتب بوست' }, { jasperKey: 'js-12345678' });
  assert(r.ok && r.data.text === 'نص جاسبر', JSON.stringify(r));
  return 'نص جاسبر';
});
await check('copy.ai: وركفلو', async () => {
  const r = await run(byId.copyai, { workflowId: 'wf1', input: 'موضوع' }, { copyaiKey: 'cp-12345678' });
  assert(r.ok && r.data.output === 'نص كوبي', JSON.stringify(r));
  return 'نص كوبي';
});
await check('writesonic: كتابة', async () => {
  const r = await run(byId.writesonic, { prompt: 'اكتب' }, { writesonicKey: 'ws-12345678' });
  assert(r.ok && r.data.text === 'نص رايتسونيك', JSON.stringify(r));
  return 'نص رايتسونيك';
});
await check('rytr: كتابة', async () => {
  const r = await run(byId.rytr, { context: 'وصف' }, { rytrKey: 'ry-12345678' });
  assert(r.ok && r.data.texts[0] === 'نص رايتر', JSON.stringify(r));
  return 'نص رايتر';
});
await check('AI21: محادثة', async () => {
  const r = await run(byId.ai21, { model: 'jamba-large-1.6', prompt: 'أهلاً' }, { ai21Key: 'ai-12345678' });
  assert(r.ok && r.data.text === 'رد AI21', JSON.stringify(r));
  return 'رد AI21';
});
await check('OpusClip: مشروع', async () => {
  const r = await run(byId.opusclip, { videoUrl: 'https://v.example/x.mp4' }, { opusclipKey: 'op-12345678' });
  assert(r.ok && r.data.projectId === 'p1', JSON.stringify(r));
  return 'مشروع p1';
});
await check('Devin: جلسة', async () => {
  const r = await run(byId.devin, { prompt: 'صلّح الباج' }, { devinKey: 'dv-12345678' });
  assert(r.ok && r.data.sessionId === 's1', JSON.stringify(r));
  return 'جلسة s1';
});

await check('GoHighLevel: الكونتاكتس', async () => {
  const r = await run(byId.gohighlevel, { limit: 5 }, { gohighlevelKey: 'ghl-12345678' });
  assert(r.ok && r.data.items[0].name === 'أحمد علي', JSON.stringify(r));
  return 'كونتاكت واحد';
});
await check('Lemon Squeezy: المنتجات', async () => {
  const r = await run(byId.lemonsqueezy, {}, { lemonsqueezyKey: 'ls-12345678' });
  assert(r.ok && r.data.items[0].name === 'منتج', JSON.stringify(r));
  return 'منتج واحد';
});
await check('Paddle: المنتجات', async () => {
  const r = await run(byId.paddle, {}, { paddleKey: 'pd-12345678' });
  assert(r.ok && r.data.items[0].name === 'خطة', JSON.stringify(r));
  return 'منتج خطة';
});
await check('Envato: المشتريات', async () => {
  const r = await run(byId.envato, {}, { envatoToken: 'en-12345678' });
  assert(r.ok && r.data.items[0].item === 'قالب', JSON.stringify(r));
  return 'شراء واحد';
});
await check('Moz: قوة الدومين', async () => {
  const r = await run(byId.moz, { accessId: 'moz-member-1', target: 'example.com' }, { mozSecret: 'secret-123456' });
  assert(r.ok && r.data.items[0].domain_authority === 42, JSON.stringify(r));
  return 'DA = 42';
});
await check('Semrush: ترتيب الدومين', async () => {
  const r = await run(byId.semrush, { domain: 'example.com', database: 'eg' }, { semrushKey: 'sr-12345678' });
  assert(r.ok && r.data.data.Dn === 'example.com', JSON.stringify(r));
  return 'الدومين example.com رجع من CSV';
});
await check('Uptime Kuma: الحالة', async () => {
  const r = await run(byId['uptime-kuma'], { url: MOCK, slug: 'main' });
  assert(r.ok && r.data.count === 1 && r.data.items[0].name === 'الموقع', JSON.stringify(r));
  return 'مونيتور واحد';
});
await check('Zabbix: الهوستات', async () => {
  const r = await run(byId.zabbix, { url: MOCK, method: 'host.get' }, { zabbixToken: 'zb-12345678' });
  assert(r.ok && r.data.count === 1 && r.data.result[0].host === 'srv1', JSON.stringify(r));
  return 'هوست srv1';
});
await check('Loki: الليبلز', async () => {
  const r = await run(byId.loki, { url: MOCK });
  assert(r.ok && r.data.count === 2, JSON.stringify(r));
  return 'ليبلين';
});
await check('Jaeger: الخدمات', async () => {
  const r = await run(byId.jaeger, { url: MOCK });
  assert(r.ok && r.data.count === 2, JSON.stringify(r));
  return 'خدمتين';
});
await check('1Password: الخزائن', async () => {
  const r = await run(byId.onepassword, { url: MOCK }, { onepasswordToken: 'op-12345678' });
  assert(r.ok && r.data.items[0].name === 'Personal', JSON.stringify(r));
  return 'خزنة Personal';
});
await check('Snyk: التنظيمات', async () => {
  const r = await run(byId.snyk, { version: '2024-01-23' }, { snykToken: 'sn-12345678' });
  assert(r.ok && r.data.items[0].slug === 'mine', JSON.stringify(r));
  return 'تنظيم mine';
});

await check('aws-s3: سرد الملفات بتوقيع SigV4', async () => {
  const r = await run(byId['aws-s3'], { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', region: 'us-east-1', bucket: 'my-bucket', prefix: 'img/' }, { awsSecretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' });
  assert(r.ok, r.error);
  assert(r.data.count === 2 && r.data.keys[0] === 'a.txt', JSON.stringify(r.data));
  const h = seen.filter(s => s.key === 'GET /').pop();
  assert(h && /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/\d{8}\/us-east-1\/s3\/aws4_request/.test(h.auth), 'هيدر التوقيع غلط: ' + (h && h.auth).slice(0, 80));
  assert(/Signature=[0-9a-f]{64}/.test(h.auth), 'التوقيع مش ٦٤ حرف hex');
  return '٢ مفتاح · SigV4 صحيح الشكل (Credential/scope/Signature 64 hex)';
});
await check('dynamodb: الجداول بتوقيع SigV4', async () => {
  const r = await run(byId.dynamodb, { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', region: 'us-east-1', action: 'ListTables' }, { awsSecretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' });
  assert(r.ok && r.data.count === 2 && r.data.tables[0] === 'users', JSON.stringify(r));
  const h = seen.filter(s => s.key === 'POST /').pop();
  assert(h && /dynamodb\/aws4_request/.test(h.auth), 'نطاق الخدمة غلط');
  return 'جدولين · توقيع على خدمة dynamodb';
});
await check('vertex: Gemini', async () => {
  const r = await run(byId.vertex, { project: 'proj1', location: 'us-central1', model: 'gemini-2.0-flash', prompt: 'أهلاً' }, { gcpToken: 'ya29-mock-123456' });
  assert(r.ok && r.data.text === 'رد فيرتكس', JSON.stringify(r));
  return 'رد فيرتكس';
});

server.close();
const bad = results.filter(r => !r[1]);
console.log('\n' + (results.length - bad.length) + '/' + results.length + ' اختبار نجح');
if (bad.length) { bad.forEach(b => console.log(' - ' + b[0] + ': ' + b[2])); process.exit(1); }
