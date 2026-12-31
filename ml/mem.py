"""نظام ذاكرة المنصة: تخزين واسترجاع ما اتعلمناه وما اتفقنا عليه.

SQLite + بحث نصي كامل (FTS5) مع مسار احتياطي بالتشابه الحرفي (trigram) للعربية.
مجاني بالكامل، ملف واحد، بلا أي خدمة خارجية.

أمثلة:
    python3 memory/mem.py add --kind decision --title "ممنوع أي خدمة مدفوعة" --body "..." --tags قرار,فلوس
    python3 memory/mem.py search "خدمة مدفوعة"
    python3 memory/mem.py recall "تدريب موديل" --k 5
    python3 memory/mem.py stats
"""
import argparse
import json
import os
import re
import sqlite3
import sys
from datetime import datetime, timezone

DEFAULT_DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "memory.db")
KINDS = ["fact", "decision", "rule", "lesson", "experiment", "source"]

SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  confidence INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  title, body, tags, content='notes', content_rowid='id',
  tokenize="unicode61 remove_diacritics 2"
);
CREATE VIRTUAL TABLE IF NOT EXISTS notes_tri USING fts5(
  title, body, tags, content='notes', content_rowid='id', tokenize='trigram'
);
CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
  INSERT INTO notes_tri(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;
CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
  INSERT INTO notes_tri(notes_tri, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
END;
CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
  INSERT INTO notes_tri(notes_tri, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
  INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
  INSERT INTO notes_tri(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;
"""


def now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def connect(db_path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    return conn


def fts_query(text):
    words = [w for w in re.split(r"\s+", text.strip()) if w]
    if not words:
        return None
    return " OR ".join('"%s"*' % w.replace('"', "") for w in words)


def cmd_add(args, conn):
    ts = now()
    cur = conn.execute(
        "INSERT INTO notes(kind,title,body,tags,source,confidence,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (args.kind, args.title, args.body or "", args.tags or "", args.source or "", args.confidence, ts, ts),
    )
    conn.commit()
    note = dict(conn.execute("SELECT * FROM notes WHERE id=?", (cur.lastrowid,)).fetchone())
    print(json.dumps(note, ensure_ascii=False, indent=2))


def cmd_search(args, conn):
    q = fts_query(args.query)
    rows = []
    if q:
        try:
            rows = conn.execute(
                "SELECT n.*, bm25(notes_fts) AS rank FROM notes_fts JOIN notes n ON n.id=notes_fts.rowid "
                "WHERE notes_fts MATCH ? ORDER BY rank LIMIT ?",
                (q, args.k),
            ).fetchall()
        except sqlite3.OperationalError:
            rows = []
    if not rows and args.query.strip():
        try:
            rows = conn.execute(
                "SELECT n.*, bm25(notes_tri) AS rank FROM notes_tri JOIN notes n ON n.id=notes_tri.rowid "
                "WHERE notes_tri MATCH ? ORDER BY rank LIMIT ?",
                ('"%s"' % args.query.replace('"', ""), args.k),
            ).fetchall()
        except sqlite3.OperationalError:
            rows = []
    if not rows and args.query.strip():
        like = "%" + args.query.strip() + "%"
        rows = conn.execute(
            "SELECT *, 0.0 AS rank FROM notes WHERE title LIKE ? OR body LIKE ? OR tags LIKE ? LIMIT ?",
            (like, like, like, args.k),
        ).fetchall()
    out = [dict(r) for r in rows]
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        if not out:
            print("لا نتائج")
        for r in out:
            print(f"[{r['id']}] ({r['kind']}) {r['title']}\n    {r['body'][:200]}\n    tags={r['tags']} | {r['updated_at']}")
    return out


def cmd_list(args, conn):
    sql = "SELECT * FROM notes"
    params = []
    if args.kind:
        sql += " WHERE kind=?"
        params.append(args.kind)
    sql += " ORDER BY id DESC LIMIT ?"
    params.append(args.k)
    rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
    print(json.dumps(rows, ensure_ascii=False, indent=2))


def cmd_get(args, conn):
    row = conn.execute("SELECT * FROM notes WHERE id=?", (args.id,)).fetchone()
    print(json.dumps(dict(row) if row else {"error": "not found"}, ensure_ascii=False, indent=2))


def cmd_update(args, conn):
    fields, params = [], []
    for name in ("title", "body", "tags", "kind", "source", "confidence"):
        val = getattr(args, name, None)
        if val is not None:
            fields.append(f"{name}=?")
            params.append(val)
    if not fields:
        raise SystemExit("مفيش حقول للتعديل")
    fields.append("updated_at=?")
    params.extend([now(), args.id])
    conn.execute(f"UPDATE notes SET {', '.join(fields)} WHERE id=?", params)
    conn.commit()
    cmd_get(args, conn)


def cmd_delete(args, conn):
    conn.execute("DELETE FROM notes WHERE id=?", (args.id,))
    conn.commit()
    print(json.dumps({"deleted": args.id}, ensure_ascii=False))


def cmd_stats(args, conn):
    by_kind = {r["kind"]: r["c"] for r in conn.execute("SELECT kind, count(*) c FROM notes GROUP BY kind")}
    total = conn.execute("SELECT count(*) c FROM notes").fetchone()["c"]
    size = os.path.getsize(args.db) if os.path.exists(args.db) else 0
    print(json.dumps({"total": total, "by_kind": by_kind, "db": args.db, "size_kb": round(size / 1024, 1)}, ensure_ascii=False, indent=2))


def cmd_export(args, conn):
    rows = [dict(r) for r in conn.execute("SELECT * FROM notes ORDER BY id")]
    with open(args.out, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(json.dumps({"exported": len(rows), "path": args.out}, ensure_ascii=False))


def cmd_import(args, conn):
    n = 0
    with open(args.path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            ts = r.get("created_at") or now()
            conn.execute(
                "INSERT INTO notes(kind,title,body,tags,source,confidence,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                (r.get("kind", "fact"), r.get("title", ""), r.get("body", ""), r.get("tags", ""),
                 r.get("source", ""), int(r.get("confidence", 3)), ts, r.get("updated_at", ts)),
            )
            n += 1
    conn.commit()
    print(json.dumps({"imported": n}, ensure_ascii=False))


def cmd_recall(args, conn):
    """نص جاهز للحقن في سياق أي نموذج."""
    ns = argparse.Namespace(query=args.query, k=args.k, json=False)
    rows = []
    q = fts_query(args.query)
    if q:
        try:
            rows = conn.execute(
                "SELECT n.* FROM notes_fts JOIN notes n ON n.id=notes_fts.rowid WHERE notes_fts MATCH ? "
                "ORDER BY bm25(notes_fts) LIMIT ?",
                (q, args.k),
            ).fetchall()
        except sqlite3.OperationalError:
            rows = []
    if not rows:
        like = "%" + args.query.strip() + "%"
        rows = conn.execute(
            "SELECT * FROM notes WHERE title LIKE ? OR body LIKE ? OR tags LIKE ? ORDER BY confidence DESC LIMIT ?",
            (like, like, like, args.k),
        ).fetchall()
    if args.json:
        print(json.dumps([dict(r) for r in rows], ensure_ascii=False, indent=2))
        return
    print("## ذاكرة ذات صلة")
    for r in rows:
        print(f"- ({r['kind']}) {r['title']}: {r['body']}")


def main():
    p = argparse.ArgumentParser(description="ذاكرة المنصة")
    p.add_argument("--db", default=os.environ.get("MLAB_MEMORY_DB", DEFAULT_DB))
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("add")
    a.add_argument("--kind", default="fact", choices=KINDS)
    a.add_argument("--title", required=True)
    a.add_argument("--body", default="")
    a.add_argument("--tags", default="")
    a.add_argument("--source", default="")
    a.add_argument("--confidence", type=int, default=3)
    a.set_defaults(func=cmd_add)

    s = sub.add_parser("search")
    s.add_argument("query")
    s.add_argument("--k", type=int, default=5)
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_search)

    l = sub.add_parser("list")
    l.add_argument("--kind", default=None)
    l.add_argument("--k", type=int, default=20)
    l.set_defaults(func=cmd_list)

    g = sub.add_parser("get")
    g.add_argument("id", type=int)
    g.set_defaults(func=cmd_get)

    u = sub.add_parser("update")
    u.add_argument("id", type=int)
    for name in ("title", "body", "tags", "kind", "source"):
        u.add_argument(f"--{name}", default=None)
    u.add_argument("--confidence", type=int, default=None)
    u.set_defaults(func=cmd_update)

    d = sub.add_parser("delete")
    d.add_argument("id", type=int)
    d.set_defaults(func=cmd_delete)

    st = sub.add_parser("stats")
    st.set_defaults(func=cmd_stats)

    e = sub.add_parser("export")
    e.add_argument("--out", default="memory.jsonl")
    e.set_defaults(func=cmd_export)

    i = sub.add_parser("import")
    i.add_argument("path")
    i.set_defaults(func=cmd_import)

    r = sub.add_parser("recall")
    r.add_argument("query")
    r.add_argument("--k", type=int, default=5)
    r.add_argument("--json", action="store_true")
    r.set_defaults(func=cmd_recall)

    args = p.parse_args()
    conn = connect(args.db)
    args.func(args, conn)


if __name__ == "__main__":
    main()
