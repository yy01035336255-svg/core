import json, re, os
PAGES = {"academy": "page-academy", "agent": "page-agent", "agent/live": "page-agent-live", "agent/connections": "page-agent-connections", "api": "page-api", "apps": "page-apps", "automation": "page-automation", "books": "page-books", "code": "page-code", "content": "page-content", "data": "page-data", "dev": "page-dev", "editor": "page-editor", "export": "page-export", "files": "page-files", "front": "page-front", "hub": "page-hub", "operations": "page-operations", "progress": "page-progress", "project": "page-project", "rules": "page-rules", "stock": "page-stock", "storehouse": "page-storehouse", "studio": "page-studio", "syscheck": "page-syscheck", "terminal": "page-terminal", "ui": "page-ui", "usage": "page-usage", "versions": "page-versions"}
JUNK = ["agent/connections/index (4).html", "agent/live/index (3).html", "api/index (5).html", "apps/index (6).html", "automation/index (7).html", "books/index (8).html", "code/index (9).html", "content/index (10).html", "data/index (11).html", "dev/index (12).html", "editor/index (13).html", "export/index (14).html", "files/index (15).html", "front/index (16).html", "hub/index (17).html", "operations/index (18).html", "progress/index (19).html", "project/index (20).html", "rules/index (21).html", "stock/index (22).html", "storehouse/index (23).html", "studio/index (24).html", "syscheck/index (25).html", "terminal/index (26).html", "ui/index (27).html", "usage/index (28).html", "versions/index (29).html"]
changed = []
for d, tid in PAGES.items():
    p = os.path.join(d, "index.html")
    if not os.path.exists(p):
        print("missing", p); continue
    s = open(p, encoding="utf-8").read()
    if "tool-gate.js" in s:
        continue
    rel = "../" * (d.count("/") + 1) + "shared/tool-gate.js?v=1.0.0"
    tag = '<script src="%s" data-tool="%s"></script>' % (rel, tid)
    m = re.search(r"<head[^>]*>", s)
    if not m:
        print("no head", p); continue
    s = s[:m.end()] + "\n  " + tag + s[m.end():]
    open(p, "w", encoding="utf-8").write(s)
    changed.append(p)
for j in JUNK:
    if os.path.exists(j):
        os.remove(j)
        changed.append("-" + j)
print("changed", len(changed))
