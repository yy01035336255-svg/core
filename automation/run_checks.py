#!/usr/bin/env python3
"""
فحوصات الأتمتة اليومية — من غير أي مفتاح ومن غير أي مكتبة خارجية.

بتكتب automation/latest.json اللي صفحة "الأتمتة" بتقراه:
  ١) حالة وسرعة موقعين.
  ٢) آخر ٢٤ ساعة تغييرات في المستودع (من GitHub API العام، من غير توكن).
  ٣) عدد الـ Issues والـ Pull Requests المفتوحة.
  ٤) وقت التشغيل بتوقيت القاهرة.

أي فحص بيفشل لوحده بيتسجل في نفس الملف، والباقي بيكمل عادي.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = "yy01035336255-svg/core"
SITES = [
    ("build-log", "https://yy01035336255-svg.github.io/build-log/"),
    ("core", "https://yy01035336255-svg.github.io/core/"),
]
SLOW_MS = 2500
TIMEOUT = 20
OUT = Path(__file__).resolve().parent / "latest.json"

try:
    from zoneinfo import ZoneInfo

    CAIRO = ZoneInfo("Africa/Cairo")
except Exception:  # لو مفيش بيانات المناطق الزمنية على الجهاز
    CAIRO = timezone(timedelta(hours=2))


def now_cairo():
    return datetime.now(CAIRO)


def http_check(url):
    """(status, http_code, ms, error) — status واحدة من ok / slow / down."""
    started = time.monotonic()
    code = None
    error = ""
    try:
        request = urllib.request.Request(
            url,
            headers={"User-Agent": "core-automation/1.0 (+https://github.com/" + REPO + ")"},
        )
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            code = response.status
            response.read(2048)
    except urllib.error.HTTPError as failure:
        code = failure.code
        error = "HTTP %s" % failure.code
    except Exception as failure:  # شبكة، DNS، timeout…
        error = str(failure)[:160]
    ms = int((time.monotonic() - started) * 1000)

    if code is None or code >= 500:
        status = "down"
    elif ms > SLOW_MS:
        status = "slow"
    else:
        status = "ok"
    return status, code, ms, error


def api_get(path):
    url = "https://api.github.com" + path
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "core-automation/1.0",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))


def recent_commits(since_iso):
    data = api_get("/repos/%s/commits?since=%s&per_page=30" % (REPO, since_iso))
    commits = []
    for item in data:
        commit = item.get("commit") or {}
        author = commit.get("author") or {}
        commits.append(
            {
                "sha": (item.get("sha") or "")[:7],
                "message": (commit.get("message") or "").splitlines()[0][:160],
                "at": author.get("date") or "",
                "author": author.get("name") or (item.get("author") or {}).get("login") or "",
            }
        )
    return commits


def open_counts():
    data = api_get("/repos/%s/issues?state=open&per_page=100" % REPO)
    pulls = sum(1 for item in data if item.get("pull_request"))
    return {"issues": len(data) - pulls, "pulls": pulls}


RUN_HOUR_CAIRO = 9  # الساعة اللي الفحص بيشتغل فيها بتوقيت القاهرة، طول السنة


def should_run(now):
    """الـ cron كل ساعة، والفحص نفسه بيقرر: نكمل بس لو الساعة ٩ في القاهرة.
    التشغيل اليدوي (workflow_dispatch) بيتخطى الشرط ده دايمًا."""
    if os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch":
        return True, "manual run"
    if now.hour == RUN_HOUR_CAIRO:
        return True, "scheduled run at %02d:00 Cairo" % now.hour
    return False, "not %02d:00 Cairo yet (%02d:00) — skipping" % (RUN_HOUR_CAIRO, now.hour)


def main():
    started_at = now_cairo()
    run, why = should_run(started_at)
    print(why)
    if not run:
        return
    since = started_at.astimezone(timezone.utc) - timedelta(hours=24)

    result = {
        "ran_at": started_at.isoformat(timespec="seconds"),
        "ran_at_utc": started_at.astimezone(timezone.utc).isoformat(timespec="seconds"),
        "repo": REPO,
        "sites": [],
        "commits": [],
        "commits_error": "",
        "counts": {"issues": None, "pulls": None},
        "counts_error": "",
    }

    for name, url in SITES:
        status, code, ms, error = http_check(url)
        result["sites"].append(
            {
                "name": name,
                "url": url,
                "status": status,
                "http": code,
                "ms": ms,
                "error": error,
            }
        )

    try:
        result["commits"] = recent_commits(since.strftime("%Y-%m-%dT%H:%M:%SZ"))
    except Exception as failure:
        result["commits_error"] = str(failure)[:160]

    try:
        result["counts"] = open_counts()
    except Exception as failure:
        result["counts_error"] = str(failure)[:160]

    result["ok"] = all(site["status"] != "down" for site in result["sites"])

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote %s" % OUT)
    print(json.dumps(result, ensure_ascii=False)[:600])


if __name__ == "__main__":
    main()
