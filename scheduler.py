"""Run the jobs in jobs/ that are due now.

Each job is one Markdown file in jobs/:

    ---
    name: ملخص الصباح
    cron: "0 8 * * *"     # Africa/Cairo
    task: analysis         # اختياري: small | ui | analysis
    enabled: true          # false = مايشتغلش أبداً
    ---
    اكتب ملخص قصير عن أهم حاجة في مشاريعي النهاردة.

The hourly workflow runs this script. A job runs when its cron fired within the
last 90 minutes and no Issue for that fire exists yet, so an hourly wake-up
never repeats the same job twice.

    python scheduler.py            # really runs the due jobs
    python scheduler.py --dry-run   # says what would run, makes no model call

Environment used here:
    GITHUB_TOKEN, GITHUB_REPOSITORY   from Actions
    DRY_RUN=1                         same as --dry-run
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import router

API = "https://api.github.com"
JOBS_DIR = Path(__file__).resolve().parent / "jobs"
TIMEZONE = ZoneInfo("Africa/Cairo")
WINDOW = timedelta(minutes=90)
MAX_LOOKBACK_DAYS = 8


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
            "User-Agent": "core-scheduler",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:500]
        raise RuntimeError(f"GitHub API {method} {path} -> {error.code}: {detail}") from None


def parse_job(path: Path) -> dict | None:
    """Read one jobs/*.md file: a small frontmatter block, then the instruction."""
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---"):
        return None
    parts = text.split("---", 2)
    if len(parts) < 3:
        return None
    header, body = parts[1], parts[2]

    fields: dict[str, str] = {}
    for line in header.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        key, value = line.split(":", 1)
        fields[key.strip().lower()] = value.strip().strip('"').strip("'")

    cron = fields.get("cron", "").strip()
    if not cron:
        return None
    return {
        "file": path.name,
        "name": fields.get("name") or path.stem,
        "cron": cron,
        "task": fields.get("task", "default"),
        "enabled": fields.get("enabled", "true").lower() in ("true", "yes", "1"),
        "instruction": body.strip(),
    }


def _field(spec: str, value: int, low: int, high: int) -> bool:
    """One cron field: *, 5, 1-5, */15, 5/15, or a comma list of those."""
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        step = 1
        has_step = "/" in part
        if has_step:
            part, step_text = part.split("/", 1)
            step = max(1, int(step_text))
        if part in ("*", ""):
            span = range(low, high + 1)
        elif "-" in part:
            start_text, end_text = part.split("-", 1)
            span = range(int(start_text), int(end_text) + 1)
        else:
            start = int(part)
            # "5" means exactly 5; "5/15" means 5, 20, 35, ...
            span = range(start, high + 1) if has_step else range(start, start + 1)
        if value in span and (value - span[0]) % step == 0:
            return True
    return False


def cron_matches(cron: str, moment: datetime) -> bool:
    parts = cron.split()
    if len(parts) != 5:
        raise ValueError(f"cron must have 5 fields: {cron!r}")
    minute, hour, day, month, weekday = parts
    return (
        _field(minute, moment.minute, 0, 59)
        and _field(hour, moment.hour, 0, 23)
        and _field(day, moment.day, 1, 31)
        and _field(month, moment.month, 1, 12)
        and _field(weekday, (moment.weekday() + 1) % 7, 0, 6)
    )


def previous_fire(cron: str, now: datetime) -> datetime | None:
    """The last time this cron fired at or before `now` (minute precision)."""
    moment = now.replace(second=0, microsecond=0)
    for _ in range(MAX_LOOKBACK_DAYS * 24 * 60):
        if cron_matches(cron, moment):
            return moment
        moment -= timedelta(minutes=1)
    return None


def already_ran(repo: str, token: str, title: str, since: datetime) -> bool:
    """Has an Issue with this title been opened since that fire time?"""
    stamp = since.astimezone(ZoneInfo("UTC")).strftime("%Y-%m-%dT%H:%M:%SZ")
    path = f"/repos/{repo}/issues?state=all&since={stamp}&per_page=100&sort=created&direction=desc"
    try:
        issues = _api("GET", path, token)
    except RuntimeError as error:
        print(f"could not check earlier runs: {error}", file=sys.stderr)
        return False
    if not isinstance(issues, list):
        return False
    return any((issue.get("title") or "").startswith(title) for issue in issues)


def write_summary(text: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY", "").strip()
    if path:
        try:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write(text + "\n")
        except OSError:
            pass


def main() -> int:
    dry_run = "--dry-run" in sys.argv or os.environ.get("DRY_RUN", "").strip() not in ("", "0", "false")
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    now = datetime.now(TIMEZONE)

    if not JOBS_DIR.is_dir():
        print("no jobs/ folder", file=sys.stderr)
        return 0

    due = []
    report: list[str] = []
    for path in sorted(JOBS_DIR.glob("*.md")):
        job = parse_job(path)
        if not job:
            report.append(f"- `{path.name}`: no frontmatter with a cron, skipped")
            continue
        if not job["enabled"]:
            report.append(f"- `{path.name}` ({job['name']}): switched off, skipped")
            continue
        try:
            fired = previous_fire(job["cron"], now)
        except ValueError as error:
            report.append(f"- `{path.name}` ({job['name']}): {error}, skipped")
            continue
        if not fired or now - fired > WINDOW:
            report.append(f"- `{path.name}` ({job['name']}): not due (cron {job['cron']})")
            continue
        due.append((job, fired))
        report.append(f"- `{path.name}` ({job['name']}): due, fired {fired:%Y-%m-%d %H:%M}")

    header = f"**{now:%Y-%m-%d %H:%M} ({TIMEZONE.key})**"
    if not due:
        print(f"nothing due at {now:%Y-%m-%d %H:%M} ({TIMEZONE.key})")
        write_summary(header + "\n\nNothing due.\n\n" + "\n".join(report))
        return 0

    write_summary(header + "\n\n" + "\n".join(report))
    failures = 0
    for job, fired in due:
        title = f"{job['name']} — {fired:%Y-%m-%d %H:%M}"
        print(f"due: {job['name']} (cron {job['cron']}, fired {fired:%Y-%m-%d %H:%M})")

        if dry_run:
            print("  dry run: would call the model and open an Issue")
            write_summary(f"- dry run: would run {job['name']} and open an Issue (no model call)")
            continue
        if not token or not repo:
            print("  GITHUB_TOKEN / GITHUB_REPOSITORY missing", file=sys.stderr)
            return 2
        if already_ran(repo, token, job["name"], fired):
            print("  already ran for this fire time, skipping")
            continue

        try:
            answer = router.ask(job["instruction"], task=job["task"])
        except router.MissingKey as error:
            print(f"  {error}", file=sys.stderr)
            write_summary(f"{job['name']}: no API key yet.")
            return 2
        except router.ModelError as error:
            print(f"  model error: {error}", file=sys.stderr)
            failures += 1
            continue

        body = (
            f"{answer}\n\n---\n_شغل مجدول: `{job['file']}` · "
            f"الوقت: {fired:%Y-%m-%d %H:%M} ({TIMEZONE.key}) · "
            f"الموديل: `{router.MODELS[router.normalize_task(job['task'])]}`_"
        )
        try:
            _api("POST", f"/repos/{repo}/issues", token, {"title": title, "body": body[:60000]})
            print(f"  posted an Issue: {title}")
            write_summary(f"Posted: {title}")
        except RuntimeError as error:
            print(f"  could not post the Issue: {error}", file=sys.stderr)
            failures += 1

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
