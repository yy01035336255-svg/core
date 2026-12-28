# -*- coding: utf-8 -*-
"""إصلاح عاجل: swOn كان بينادي isOff اللي بينادي swOn تاني (تكرار لا نهائي) فالباندل كان بيقف."""
import os, subprocess
changed = []
OLD = "    return !isOff(id);\n  }"
NEW = "    return offList().indexOf(id) === -1;\n  }"
OLD1 = "if (C && C.isEnabled) return C.isEnabled(swId(id)); return !isOff(id); }"
NEW1 = "if (C && C.isEnabled) return C.isEnabled(swId(id)); return offList().indexOf(id) === -1; }"
for p in ["assets/home.js", "shared/home.js"]:
    s = open(p, encoding="utf-8").read()
    before = s
    s = s.replace(OLD, NEW, 1).replace(OLD1, NEW1, 1)
    if s != before:
        open(p, "w", encoding="utf-8").write(s)
        changed.append(p)
for old in [".github/workflows/patch-v2.yml", ".github/patch-v2.py"]:
    if os.path.exists(old):
        subprocess.run(["git", "rm", "-q", old], check=False)
        changed.append("-" + old)
print("changed", changed)
