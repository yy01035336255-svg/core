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
  'GET /v2/services/haproxy/stats': [200, [{ name: 'be1', status: 'UP' }]]
};

const seen = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = req.method + ' ' + url.pathname;
  seen.push({ key, auth: req.headers.authorization || req.headers['x-api-key'] || '' });
  const hit = ROUTES[key];
  if (!hit) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ message: 'no route ' + key })); }
  res.writeHead(hit[0], { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(hit[1]));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const MOCK = 'http://127.0.0.1:' + PORT;

/* أي دومين خارجي بيتحوّل للسيرفر الوهمي، والمسار بيفضل زي ما العقدة كتبته */
const reroute = (url, opts) => fetch(String(url)
  .replace('https://api.tailscale.com', MOCK)
  .replace('https://login.microsoftonline.com', MOCK)
  .replace('https://management.azure.com', MOCK)
  .replace('https://compute.googleapis.com', MOCK), opts);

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

server.close();
const bad = results.filter(r => !r[1]);
console.log('\n' + (results.length - bad.length) + '/' + results.length + ' اختبار نجح');
if (bad.length) { bad.forEach(b => console.log(' - ' + b[0] + ': ' + b[2])); process.exit(1); }
