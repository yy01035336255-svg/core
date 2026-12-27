"""Answer an order on a GitHub Issue, and keep answering when he replies.

    Issue opened   ->  Actions  ->  runner.py  ->  router.ask()          ->  comment on the Issue
    Issue comment  ->  Actions  ->  runner.py  ->  router.ask(history)   ->  comment on the Issue

The Issue text is the first order. Every later comment on the same Issue is a
follow-up: the last comments are sent as conversation history, so the model
remembers what was already said in that Issue.

Optional directives on their own lines at the top of an order or a comment:

    task: small | ui | analysis        which kind of model to use
    model: <any OpenRouter model id>   force one exact model

Environment used here (all set by the workflow):
    GITHUB_TOKEN        always present inside Actions
    GITHUB_REPOSITORY   owner/repo
    ISSUE_NUMBER        the Issue to read and answer
    COMMAND             the new comment's text, when this run answers a comment
    COMMENT_ID          that comment's id, so it is not repeated as history
    TASK                overrides the task type (manual runs)
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

import importlib.util

import router

# ملف القواعد في agent/rules.py — بنحمّله بالمسار عشان «rules» اسم مجلد صفحة اللوحة
# في الجذر، و«import rules» كان بيلقط المجلد بدل الملف.
_RULES_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent", "rules.py")
_SPEC = importlib.util.spec_from_file_location("core_rulebook", _RULES_PATH)
rules_book = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(rules_book)

API = "https://api.github.com"
MAX_COMMENT = 60000
MAX_HISTORY = 10

HELP = """### إزاي تبعت أمر

اكتب الأمر في وصف الـ Issue، وأول ما تعمله إنشاء الـ runner هيقراه ويرد هنا.
وبعد كده، أي تعليق تكتبه هنا هو سؤال جديد في نفس الموضوع - والرد بيكون فاكر اللي قبله.

ممكن تحدد نوع المهمة في أول سطر:

```
task: ui
اعمل لي صفحة تسجيل دخول بسيطة بـ HTML و CSS
```

الأنواع: `small` (رخيص وسريع)، `ui` (واجهات)، `analysis` (تحليل ومراجعة)، أو سيبها فاضية للافتراضي.

ولو عايز موديل معين بالظبط: `model: anthropic/claude-sonnet-4.5` في أول سطر.
"""


def _api(method: str, path: str, token: str, payload: dict | None = None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        API + path,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "User-Agent": "core-runner",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:500]
        raise RuntimeError(f"GitHub API {method} {path} -> {error.code}: {detail}") from None


def parse_order(body: str, default_task: str = "default") -> tuple[str, str]:
    """Split an order into the text itself and the task type."""
    task = default_task
    kept: list[str] = []
    for line in (body or "").splitlines():
        stripped = line.strip()
        lowered = stripped.lower()
        if lowered.startswith("task:"):
            value = stripped.split(":", 1)[1].strip()
            if value:
                task = value
            continue
        if lowered.startswith("model:"):
            value = stripped.split(":", 1)[1].strip()
            if value:
                router.MODELS[router.normalize_task(task)] = value
            continue
        kept.append(line)
    return "\n".join(kept).strip(), task


def build_history(repo: str, number: str, token: str, owner: str,
                  skip_comment_id: str = "") -> list[dict]:
    """The last few comments on the Issue, oldest first, as a conversation.

    The owner's words are `user`; everything the bot (or anyone else) said is
    `assistant`. The comment that started this run is left out, because it is
    sent separately as the new order.
    """
    try:
        comments = _api("GET", f"/repos/{repo}/issues/{number}/comments?per_page=100", token)
    except RuntimeError as error:
        print(f"could not read the conversation: {error}", file=sys.stderr)
        return []
    if not isinstance(comments, list):
        return []

    history: list[dict] = []
    for comment in comments[-MAX_HISTORY:]:
        if skip_comment_id and str(comment.get("id")) == str(skip_comment_id):
            continue
        body = (comment.get("body") or "").strip()
        if not body:
            continue
        login = (comment.get("user") or {}).get("login", "")
        history.append({
            "role": "user" if login == owner else "assistant",
            "content": body,
        })
    return history


def write_summary(text: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY", "").strip()
    if path:
        try:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write(text + "\n")
        except OSError:
            pass


def main() -> int:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    number = os.environ.get("ISSUE_NUMBER", "").strip()
    command = os.environ.get("COMMAND", "").strip()
    comment_id = os.environ.get("COMMENT_ID", "").strip()
    task = os.environ.get("TASK", "").strip() or "default"

    if not token or not repo:
        print("GITHUB_TOKEN / GITHUB_REPOSITORY missing. This script only runs inside GitHub Actions.",
              file=sys.stderr)
        return 2

    issue_body = ""
    owner = ""
    if number:
        try:
            issue = _api("GET", f"/repos/{repo}/issues/{number}", token)
            issue_body = issue.get("body") or ""
            owner = (issue.get("user") or {}).get("login", "")
        except RuntimeError as error:
            print(str(error), file=sys.stderr)
            return 2

    if not command:
        command, task = parse_order(issue_body, task)
    else:
        command, task = parse_order(command, task)
    task = router.normalize_task(task)
    model = router.MODELS[task]

    def reply(text: str) -> None:
        text = text[:MAX_COMMENT]
        if number:
            _api("POST", f"/repos/{repo}/issues/{number}/comments", token, {"body": text})
        else:
            print(text)
            write_summary(text)

    if not command:
        reply(HELP)
        return 0

    history = build_history(repo, number, token, owner, comment_id) if number else []
    header = f"**الأمر:** {command[:1200]}\n\n---\n\n"

    # قواعد التعلم: بتتحقن في البرومبت قبل أي شغل، فالإيجنت بيقراها كل مرة
    book = rules_book.load()
    live_rules = rules_book.active(book)
    related = rules_book.match(live_rules, command)
    system = router.DEFAULT_SYSTEM + rules_book.block(live_rules)

    footer = (
        f"\n\n---\n_الرسائل في الموضوع: {len(history)} · "
        f"النوع: `{task}` · الموديل: `{model}` · قواعد: {len(live_rules)}_"
    )

    try:
        answer = router.ask(command, task=task, history=history, system=system)
    except router.MissingKey as error:
        reply(str(error) + footer)
        return 0
    except router.ModelError as error:
        rules_book.learn(
            f"الموديل رفض أمر من نوع «{task}» — قبل إعادته: قصّر الأمر أو غيّر النوع.",
            why=str(error)[:200],
            source="فشل: موديل رفض الأمر",
        )
        reply(f"الموديل رفض الطلب.\n\n```\n{error}\n```" + footer)
        return 1
    except Exception as error:  # noqa: BLE001 - report anything unexpected in the Issue
        rules_book.learn(
            f"الأمر «{command[:60]}» كسر الإيجنت ({type(error).__name__}) — قبل إعادته راجع المدخلات أو صلّح الخطأ.",
            why=str(error)[:200],
            source="فشل: خطأ مش متوقع",
        )
        reply(f"حصل خطأ مش متوقع.\n\n```\n{type(error).__name__}: {error}\n```" + footer)
        return 1

    rules_book.touch(related)
    hint = ""
    if related:
        hint = "\n\n_قواعد اتبعتت في الشغل ده: " + " · ".join(
            f"{item.get('id')}) {item.get('text')}" for item in related[:3]) + "_"
    reply(header + answer + footer + hint)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
