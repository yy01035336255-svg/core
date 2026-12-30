// تشغيل Python داخل عامل منفصل (Pyodide)، ليمكن إيقاف الكود الذي لا ينتهي
const BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
importScripts(BASE + 'pyodide.js');
const ready = loadPyodide({ indexURL: BASE });
onmessage = async e => {
  let out = '';
  try {
    const py = await ready; postMessage({ started: true });
    py.setStdout({ batched: s => out += s + '\n' }); py.setStderr({ batched: s => out += s + '\n' });
    await py.runPythonAsync(e.data, { globals: py.toPy({}) });
    postMessage({ out: out || 'تم التنفيذ بدون مخرجات' });
  } catch (err) { postMessage({ out: out + String(err.message || err).split('\n').slice(-4).join('\n') }); }
};
