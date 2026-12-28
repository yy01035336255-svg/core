#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يحدّث حجم ملف (APK/ZIP) في كارت التطبيق جوه apps/index.html.

الاستخدام: python3 apk/update-size.py app-web.apk 3750171

بيوصل للكارت عن طريق اسم الملف في لينك التحميل بتاعه
(سواء `.../dist/app-web.apk` أو `a11y/app-a11y.apk` أو
`releases/latest/download/app-noor.apk`)، وبعدها بيغيّر الحجم في سطر
`<p class="meta">` بتاع نفس الكارت.

لو مالقاش الكارت أو السطر مش بالشكل المتوقع: بيقول كده وبيرجع بكود 1
من غير ما يكتب أي حاجة — مش بيكدب ومش بيسيب الصفحة نص تعديل.
"""
import re
import sys
from pathlib import Path

META = re.compile(r'(<p class="meta">[^·<]*·\s*)([^·<]+?)(\s*(?:·|</p>))')


def human(n: int) -> str:
    if n >= 1048576:
        return f"{n / 1048576:.1f} ميجا"
    if n >= 1024:
        return f"{round(n / 1024)} كيلو"
    return f"{n} بايت"


def find_card(lines, name):
    """آخر سطر فيه لينك تحميل بالاسم — والكارت بيبدأ من فوقه."""
    for i in range(len(lines) - 1, -1, -1):
        line = lines[i]
        if 'href="' not in line or name not in line:
            continue
        if "/dist/" in line or line.strip().startswith('<a class="dl'):
            return i
    return None


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: update-size.py <file.apk> <bytes>")
        return 2
    name = sys.argv[1].strip()
    try:
        size = int(sys.argv[2])
    except ValueError:
        print("الحجم لازم يكون رقم بالبايت:", sys.argv[2])
        return 2
    if size <= 0:
        print("الحجم لازم يكون أكبر من صفر:", size)
        return 2

    page = Path("apps/index.html")
    if not page.exists():
        print("apps/index.html مش موجود — شغّل السكربت من جذر المستودع")
        return 2

    lines = page.read_text(encoding="utf-8").split("\n")
    link_at = find_card(lines, name)
    if link_at is None:
        print("مفيش كارت فيه لينك تحميل بالاسم:", name)
        return 1

    meta_at = None
    for j in range(link_at, max(-1, link_at - 25), -1):
        if '<p class="meta">' in lines[j]:
            meta_at = j
            break
    if meta_at is None:
        print("مفيش سطر meta في كارت:", name)
        return 1

    new_line, count = META.subn(lambda m: m.group(1) + human(size) + m.group(3), lines[meta_at], count=1)
    if not count:
        print("سطر meta مش بالشكل المتوقع:", lines[meta_at].strip()[:90])
        return 1
    if new_line == lines[meta_at]:
        print("الحجم زي ما هو:", name, human(size))
        return 0

    lines[meta_at] = new_line
    page.write_text("\n".join(lines), encoding="utf-8")
    print("اتحدّث", name, "→", human(size))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
