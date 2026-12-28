/* فحص أدوات الأتمتة المحلية: كل أداة بتشتغل بقيمها الافتراضية وترجّع ok.
   التشغيل: node automation/tools-check.mjs [ملف الباندل] */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const file = resolve(process.argv[2] || '/tmp/nodes2.mjs');
const mod = await import(pathToFileURL(file).href);
await mod.ready;

const tools = mod.catalog().filter(n => n.group === 'أدوات');
let pass = 0, failed = [];

for (const info of tools) {
  const node = mod.NODE_MAP[info.id];
  const params = {};
  (node.fields || []).forEach(f => { params[f.key] = f.default; });
  try {
    const res = await node.execute({ input: {}, params, vars: {} });
    const text = res && res.data ? (res.data.text || JSON.stringify(res.data).slice(0, 90)) : '';
    if (res && res.ok) { pass++; console.log('PASS  ' + info.id.padEnd(20) + ' ' + String(text).slice(0, 70)); }
    else { failed.push(info.id + ': ' + (res && res.error)); console.log('FAIL  ' + info.id + ' → ' + (res && res.error)); }
  } catch (e) {
    failed.push(info.id + ': ' + e.message);
    console.log('FAIL  ' + info.id + ' → وقعت: ' + e.message);
  }
}
console.log('\n' + pass + '/' + tools.length + ' أداة نجحت');
if (failed.length) { console.log('فشل:'); failed.forEach(f => console.log(' - ' + f)); process.exit(1); }
