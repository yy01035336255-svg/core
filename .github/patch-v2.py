# -*- coding: utf-8 -*-
"""إصلاحات تانية: مفاتيح الشريط الجانبي من مصدر واحد + ستايل اللوحة معزول + أسماء الأدوات في البوابة."""
import json, os, re, subprocess

NAMES = {"academy": "الأكاديمية", "agent": "ايجنت مستر يوسف", "agent/live": "لوحة الإيجنت", "agent/connections": "دخول الإيجنت", "api": "APIs", "apps": "التطبيقات", "automation": "الأتمتة (كانفاس)", "books": "الحسابات", "code": "البرمجة", "content": "المحتوى", "data": "البيانات", "dev": "المطوّر", "editor": "محرر الأكواد", "export": "التصدير", "files": "الملفات", "front": "الباب الواحد", "hub": "المركز", "operations": "التشغيل", "progress": "المتابعة", "project": "مشروع ZIP", "rules": "قواعد التعلم", "stock": "المخزون والبيع", "storehouse": "المخزن", "studio": "استوديو البناء", "syscheck": "افحص نظامي", "terminal": "الطرفية", "ui": "مكتبة المكوّنات", "usage": "عدّاد التوكنز", "versions": "النسخ"}
IDS = {"academy": "page-academy", "agent": "page-agent", "agent/live": "page-agent-live", "agent/connections": "page-agent-connections", "api": "page-api", "apps": "page-apps", "automation": "page-automation", "books": "page-books", "code": "page-code", "content": "page-content", "data": "page-data", "dev": "page-dev", "editor": "page-editor", "export": "page-export", "files": "page-files", "front": "page-front", "hub": "page-hub", "operations": "page-operations", "progress": "page-progress", "project": "page-project", "rules": "page-rules", "stock": "page-stock", "storehouse": "page-storehouse", "studio": "page-studio", "syscheck": "page-syscheck", "terminal": "page-terminal", "ui": "page-ui", "usage": "page-usage", "versions": "page-versions"}
changed = []

# ١) اسم الأداة جوّه وسم البوابة عشان الرسالة تقول اسمها
for d, tid in IDS.items():
    p = os.path.join(d, "index.html")
    if not os.path.exists(p):
        continue
    s = open(p, encoding="utf-8").read()
    old = 'data-tool="%s"></script>' % tid
    if 'data-name=' in s or old not in s:
        continue
    s = s.replace(old, 'data-tool="%s" data-name="%s"></script>' % (tid, NAMES[d]), 1)
    open(p, "w", encoding="utf-8").write(s)
    changed.append(p)

# ٢) مفاتيح الشريط الجانبي في الباندل: نفس جسر shared/home.js
p = "assets/home.js"
s = open(p, encoding="utf-8").read()
if "CoreSwitches" not in s:
    MAP = {"stock":"page-stock","money":"page-books","content":"page-content","files":"page-files",
           "code":"page-code","rules":"page-rules","syscheck":"page-syscheck","build":"page-project",
           "export":"page-export","api":"page-api","automation":"page-automation","progress":"page-progress"}
    m = re.search(r'var KEY = "core\.programs\.off";', s)
    if m:
        bridge = ('var KEY = "core.programs.off";\n'
                  '  var SW_MAP = %s;\n'
                  '  function swId(id) { return SW_MAP[id] || id; }\n'
                  '  function swOn(id) { var C = window.CoreSwitches; if (C && C.isEnabled) return C.isEnabled(swId(id)); return !isOff(id); }\n'
                  '  function migrateOnce() { try { var raw = localStorage.getItem(KEY); if (!raw) return; var old = JSON.parse(raw) || [];'
                  ' if (window.CoreSwitches && window.CoreSwitches.set) old.forEach(function (x) { window.CoreSwitches.set(swId(x), false); });'
                  ' localStorage.removeItem(KEY); } catch (e) {} }\n'
                  '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", migrateOnce); else migrateOnce();'
                  ) % json.dumps(MAP)
        s = s[:m.start()] + bridge + s[m.end():]
        s = re.sub(r'function isOff\(id\) \{ return offList\(\)\.indexOf\(id\) > -1; \}', 'function isOff(id) { return !swOn(id); }', s)
        s = re.sub(r'function V\(v\)\{return re\(\)\.indexOf\(v\)>-1\}', 'function V(v){return !swOn(v)}', s)
        s = re.sub(r'function setOff\(id, off\) \{[\s\S]*?\n  \}',
                   'function setOff(id, off) {\n    if (window.CoreSwitches && window.CoreSwitches.set) window.CoreSwitches.set(swId(id), !off);\n  }', s, count=1)
        s = re.sub(r'function ne\(v,d\)\{[^}]*\}',
                   'function ne(v,d){if(window.CoreSwitches&&window.CoreSwitches.set)window.CoreSwitches.set(swId(v),!d)}', s, count=1)
        open(p, "w", encoding="utf-8").write(s)
        changed.append(p)
    else:
        print("home.js: KEY not found")

# ٣) ستايل اللوحة معزول تحت #sec-panel (مايتعارضش مع .tool-card بتاع قسم الأدوات)
p = "assets/styles.css"
s = open(p, encoding="utf-8").read()
start = s.find("/* ---------- لوحة الأدوات ومفاتيحها ---------- */")
end = s.find("/* ============================================================\n   طبقة تناسق شاشات الأدوات")
if start > -1 and end > start:
    block = s[start:end]
    out = []
    for line in block.split("\n"):
        if "{" in line and not line.strip().startswith(("@", "/*", "}")):
            sel, rest = line.split("{", 1)
            parts = []
            for one in sel.split(","):
                t = one.strip()
                if t.startswith((".tool-", ".panel-", ".sw")) and "#sec-panel" not in t:
                    t = "#sec-panel " + t
                parts.append(t)
            line = ", ".join(parts) + " {" + rest
        out.append(line)
    s = s[:start] + "\n".join(out) + s[end:]
    open(p, "w", encoding="utf-8").write(s)
    changed.append(p)

# ٤) شيل ملفات اترفعت بالغلط بالاسم الجديد
for junk in ["assets/home (2).js"]:
    if os.path.exists(junk):
        os.remove(junk)
        changed.append("-" + junk)

# ٥) شيل الوركفلو والسكربت القديم بعد ما خلّصوا
for old in [".github/workflows/gate-pages.yml", ".github/gate-pages.py"]:
    if os.path.exists(old):
        subprocess.run(["git", "rm", "-q", old], check=False)
        changed.append("-" + old)

print("changed", len(changed))
for c in changed:
    print(" ", c)
