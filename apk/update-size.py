#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يحدّث حجم ملف APK في صفحة التطبيقات apps/index.html.

الاستخدام: python3 apk/update-size.py app-web.apk 3750171
"""
import re
import sys
from pathlib import Path

def main() -> int:
    if len(sys.argv) != 3:
        print("usage: update-size.py <file.apk> <bytes>")
        return 2
    name, size = sys.argv[1], int(sys.argv[2])
    page = Path("apps/index.html")
    if not page.exists():
        print("apps/index.html مش موجود")
        return 2
    text = page.read_text(encoding="utf-8")
    pattern = re.compile(r'(file: "' + re.escape(name) + r'",\s*\n\s*size: )\d+')
    new_text, count = pattern.subn(lambda m: m.group(1) + str(size), text)
    if count == 0:
        print("مفيش مدخل للاسم:", name)
        return 1
    page.write_text(new_text, encoding="utf-8")
    print("اتحدّث", name, "→", size, "بايت")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
