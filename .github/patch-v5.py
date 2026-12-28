# -*- coding: utf-8 -*-
"""تثبيت بوابة الأداة في مكانها الصح + تنضيف وركفلوهات الترحيل المؤقتة."""
import os, subprocess, glob

changed = []
src = None
for cand in ["shared/tool-gate (2).js", "shared/tool-gate.js"]:
    if os.path.exists(cand):
        src = cand
        break
if src:
    data = open(src, encoding="utf-8").read()
    if "data-name" not in data:
        data = data.replace(
            "  function name() {\n    var list = root.CORE_TOOLS || [];",
            '  function name() {\n    var given = me && me.getAttribute ? me.getAttribute("data-name") : "";\n    if (given) return given;\n    var list = root.CORE_TOOLS || [];',
            1)
    open("shared/tool-gate.js", "w", encoding="utf-8").write(data)
    changed.append("shared/tool-gate.js")
    if src != "shared/tool-gate.js":
        os.remove(src)
        changed.append("-" + src)
else:
    print("tool-gate not found")

for old in [".github/workflows/patch-v4.yml", ".github/patch-v4.py",
            ".github/workflows/patch-v5.yml", ".github/patch-v5.py"]:
    if os.path.exists(old):
        subprocess.run(["git", "rm", "-q", old], check=False)
        changed.append("-" + old)
print("changed", changed)
