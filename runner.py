"""Execute one order from a GitHub Issue and write the answer back.

    Issue opened  ->  Actions  ->  runner.py  ->  router.ask()  ->  comment on the same Issue

The Issue text is the order. Optional directives on their own lines at the top:

    task: small | ui | analysis        which kind of model to use
    model: <any OpenRouter model id>   force one exact model

Environment used here (all set by the workflow):
    GITHUB_TOKEN        always present inside Actions
    GITHUB_REPOSITORY   owner/repo
    ISSUE_NUMBER        the Issue to read and answer
    COMMAND             overrides the Issue text (manual runs)
    TASK                overrides the task type (manual runs)
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

import router

API = "https://api.github.com"
MAX_COMMENT = 60000

HELP = """### إزاي تبعت أمر

اكتب الأمر في وصف الـ Issue، وأول ما تعمله إنشاء الـ runner هيقراه ويرد هنا.

ممكن تحدد نوع المهمة في أول سطر:

```
task: ui
اعمل لي صفحة تسجيل دخول بسيطة بـ HTML و CSS
```

الأنواع: `small` (رخيص وسريع)، `ui` (واجهات)، `analysis` (تحليل ومراجعة)، أو سيبها فاضية للافتراضي.

ولو عايز موديل معين بالظبط: `model: anthropic/claude-sonnet-4.5` في أول سطر.
"""


def _api(method: str, path: str, token: str, payload: dict | None = None) -> dict:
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
    """Split the Issue text into the order itself and the task type."""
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
    task = os.environ.get("TASK", "").strip() or "default"

    if not token or not repo:
        print("GITHUB_TOKEN / GITHUB_REPOSITORY missing. This script only runs inside GitHub Actions.",
              file=sys.stderr)
        return 2

    issue_body = ""
    if number:
        try:
            issue = _api("GET", f"/repos/{repo}/issues/{number}", token)
            issue_body = issue.get("body") or ""
        except RuntimeError as error:
            print(str(error), file=sys.stderr)
            return 2

    if not command:
        command, task = parse_order(issue_body, task)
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

    header = (
        f"**الأمر:** {command[:1200]}\n\n"
        f"**النوع:** `{task}` · **الموديل:** `{model}`\n\n---\n\n"
    )

    try:
        answer = router.ask(command, task=task)
    except router.MissingKey as error:
        reply(str(error))
        return 0
    except router.ModelError as error:
        reply(f"الموديل رفض الطلب.\n\n```\n{error}\n```")
        return 1
    except Exception as error:  # noqa: BLE001 - report anything unexpected in the Issue
        reply(f"حصل خطأ مش متوقع.\n\n```\n{type(error).__name__}: {error}\n```")
        return 1

    reply(header + answer)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
