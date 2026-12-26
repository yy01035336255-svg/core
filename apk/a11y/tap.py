#!/usr/bin/env python3
"""يضغط على أول عنصر في شجرة uiautomator فيه النص المطلوب.

الاستخدام: python3 tap.py /tmp/ui.xml "شغّل الوصولية"
"""
import re
import subprocess
import sys


def main():
    if len(sys.argv) < 3:
        print("usage: tap.py <ui.xml> <text>")
        return 0
    path, wanted = sys.argv[1], sys.argv[2]
    try:
        xml = open(path, encoding="utf-8").read()
    except OSError as exc:
        print("no ui xml:", exc)
        return 0

    for match in re.finditer(r"<node[^>]*>", xml):
        node = match.group(0)
        if wanted in node:
            bounds = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node)
            if not bounds:
                continue
            x1, y1, x2, y2 = map(int, bounds.groups())
            cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
            print("tap", cx, cy)
            subprocess.run(["adb", "shell", "input", "tap", str(cx), str(cy)], check=False)
            return 0

    print("not found:", wanted)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
