# -*- coding: utf-8 -*-
"""رجوع: نشيل جسر home.js اللي عمل تكرار لا نهائي، ونرجع النسخة الأصلية.
المزامنة بقت في switches.js (syncSide) من غير أي لمس لملفات home."""
import subprocess, os
BASE = "2251e8c"   # آخر كوميت قبل شغل اللوحة
changed = []
for p in ["assets/home.js", "shared/home.js"]:
    src = subprocess.run(["git", "show", BASE + ":" + p], capture_output=True, text=True).stdout
    if not src:
        print("skip", p); continue
    open(p, "w", encoding="utf-8").write(src)
    changed.append(p)
for old in [".github/workflows/patch-v3.yml", ".github/patch-v3.py"]:
    if os.path.exists(old):
        subprocess.run(["git", "rm", "-q", old], check=False)
        changed.append("-" + old)
print("changed", changed)
