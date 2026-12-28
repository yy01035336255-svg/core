"""قواعد التعلم — القواعد اللي الإيجنت اتعلمها من أخطائه.

كل قاعدة سطر واحد + سبب (why) + مصدر (source). المفعّلة بتتحقن في برومبت
كل تشغيل، فالإيجنت بيقراها قبل ما ينفّذ. القواعد بتتكتب تلقائي لما تشغيل
يفشل (learn)، وبتتقرا من agent/rules.json اللي هو نفس الملف اللي اللوحة بتعرضه.

الاستخدام:
    import rules
    book = rules.load()
    system = rules.DEFAULT_SYSTEM + rules.block(rules.active(book))
    rules.learn("اتعلمت كذا", why="السبب", source="فشل: ...")
"""

from __future__ import annotations

import json
import os
import re
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "rules.json")
MAX_RULES = 120
MAX_TEXT = 240


def load(path: str = PATH) -> dict:
    """الملف كله زي ما هو (version + items)."""
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            return data
    except (OSError, ValueError):
        pass
    return {"version": 1, "updated": date.today().isoformat(), "items": []}


def save(book: dict, path: str = PATH) -> None:
    book["updated"] = date.today().isoformat()
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(book, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def active(book: dict | None = None) -> list[dict]:
    book = book if book is not None else load()
    return [item for item in book.get("items", []) if not item.get("disabled")]


def block(items: list[dict], limit: int = 12) -> str:
    """نص القواعد اللي بيتحط في البرومبت. فاضي لو مفيش قواعد."""
    items = [item for item in (items or []) if str(item.get("text", "")).strip()][:limit]
    if not items:
        return ""
    lines = [
        "",
        "قواعد اتعلمتها من أخطاء حصلت قبل كده — لازم تلتزم بيها في الشغل ده:",
    ]
    for index, item in enumerate(items, start=1):
        line = f"{index}) {item['text']}"
        if item.get("why"):
            line += f" (السبب: {item['why']})"
        lines.append(line)
    return "\n".join(lines)


def match(items: list[dict], text: str) -> list[dict]:
    """القواعد اللي ليها علاقة بالأمر ده (بتزيد عدّاد التطبيق)."""
    out = []
    for item in items or []:
        pattern = str(item.get("pattern") or "").strip()
        if not pattern:
            continue
        try:
            if re.search(pattern, text or "", re.IGNORECASE):
                out.append(item)
        except re.error:
            continue
    return out


def learn(text: str, why: str = "", source: str = "", pattern: str = "",
          path: str = PATH) -> dict | None:
    """تسجيل درس جديد. بيرجع القاعدة، أو None لو النص فاضي."""
    body = " ".join(str(text or "").split())[:MAX_TEXT]
    if not body:
        return None
    book = load(path)
    items = book.setdefault("items", [])
    for item in items:
        if item.get("text") == body:
            item["disabled"] = False
            save(book, path)
            return item
    next_id = max([int(item.get("id") or 0) for item in items] + [0]) + 1
    item = {
        "id": next_id,
        "text": body,
        "why": why or "",
        "source": source or "",
        "pattern": pattern or "",
        "at": date.today().isoformat(),
        "disabled": False,
        "hits": 0,
    }
    items.append(item)
    book["items"] = items[-MAX_RULES:]
    save(book, path)
    return item


def touch(matched: list[dict], path: str = PATH) -> None:
    """زيادة عدّاد «اتطبقت كام مرة» للقواعد اللي اتقابلت في الأمر."""
    ids = {int(item.get("id") or 0) for item in matched or []}
    if not ids:
        return
    book = load(path)
    changed = False
    for item in book.get("items", []):
        if int(item.get("id") or 0) in ids:
            item["hits"] = int(item.get("hits") or 0) + 1
            changed = True
    if changed:
        save(book, path)


if __name__ == "__main__":
    book = load()
    live = active(book)
    print(f"القواعد: {len(live)} مفعّلة من {len(book.get('items', []))}")
    for rule in live:
        print(f"  {rule.get('id')}) {rule.get('text')}")
