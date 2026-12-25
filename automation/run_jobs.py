#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
مستر يوسف — مشغّل مهام الأتمتة
=============================

بيقرا automation/jobs.json وينفّذ المهام اللي وقتها جه، من غير أي مفتاح
ومن غير أي خدمة مدفوعة:

  brief       — بريف يومي: الطقس + أهم الأخبار + العملات + سطر من ويكيبيديا
  weather     — الطقس دلوقتي في مدينة
  news        — أهم عناوين موضوع معيّن (Google News RSS، عربي)
  rates       — أسعار العملات مقابل الجنيه
  page_watch  — يراقب صفحة ويقولك إيه اللي اتغير فيها
  gold        — سعر الذهب: الأونصة والجرام بعيار ٢٤ و٢١ و١٨ بالجنيه
  crypto      — أسعار العملات الرقمية بالدولار والجنيه
  status      — حالة المواقع (بيستخدمه run_checks.py كمان)
  github      — آخر تغييرات المستودع

كل مهمة بتكتب نتيجتها في automation/inbox.json (صندوق التنبيهات) وبتحدّث
automation/brief.json. ولو المهمة عليها notify، بيتفتح Issue في جيت هاب —
ده أرخص وأسرع إشعار مجاني، وبيوصله إيميل أو إشعار من تطبيق جيت هاب.

مفيش أي مكتبة خارجية: urllib + xml + json بس.
"""

import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from xml.etree import ElementTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUTOMATION = os.path.join(ROOT, "automation")
JOBS_FILE = os.path.join(AUTOMATION, "jobs.json")
INBOX_FILE = os.path.join(AUTOMATION, "inbox.json")
BRIEF_FILE = os.path.join(AUTOMATION, "brief.json")
STATE_FILE = os.path.join(AUTOMATION, "state.json")
SNAP_DIR = os.path.join(AUTOMATION, "snapshots")

CAIRO = timezone(timedelta(hours=2))  # مصر UTC+2 (التوقيت الصيفي بيتحسب من الجهاز)
USER_AGENT = "mr-youssef-hub/1.0 (+https://yy01035336255-svg.github.io/core/)"
MAX_INBOX = 40


# ---------------------------------------------------------------- مساعدات

def cairo_now():
    """الوقت الحالي بتوقيت القاهرة، مع مراعاة التوقيت الصيفي لو الجهاز عارفه."""
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Africa/Cairo"))
    except Exception:
        return datetime.now(CAIRO)


def fetch(url, timeout=25, headers=None):
    request = urllib.request.Request(url, headers=dict({"User-Agent": USER_AGENT}, **(headers or {})))
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def fetch_json(url, timeout=25):
    return json.loads(fetch(url, timeout).decode("utf-8", "replace"))


def strip_html(text):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = (text.replace("&nbsp;", " ").replace("&quot;", '"').replace("&#39;", "'")
                .replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&"))
    return re.sub(r"\s+", " ", text).strip()


def read_json(path, fallback):
    try:
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:
        return fallback


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def cairo_hhmm(moment=None):
    return (moment or cairo_now()).strftime("%H:%M")


# ---------------------------------------------------------------- المهام

def job_weather(params):
    place = params.get("city") or os.environ.get("BRIEF_CITY") or "القاهرة"
    geo = fetch_json("https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&format=json&name="
                     + urllib.parse.quote(place))
    hit = (geo.get("results") or [None])[0]
    if not hit:
        return {"ok": False, "text": "مش لاقي مكان اسمه «%s»." % place}
    url = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s"
           "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code"
           "&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=1&timezone=auto"
           % (hit["latitude"], hit["longitude"]))
    data = fetch_json(url)
    current = data.get("current") or {}
    daily = data.get("daily") or {}
    words = {0: "صحو", 1: "صحو غالباً", 2: "غيوم متفرقة", 3: "غائم", 45: "شبورة", 48: "شبورة متجمدة",
             51: "رذاذ خفيف", 53: "رذاذ", 55: "رذاذ كثيف", 61: "مطر خفيف", 63: "مطر", 65: "مطر غزير",
             80: "زخات مطر", 81: "زخات مطر", 82: "زخات غزيرة", 95: "عاصفة رعدية", 96: "عاصفة رعدية مع تلج"}
    where = hit.get("name") or place
    text = "%s: %d° مئوية، %s" % (where, round(current.get("temperature_2m", 0)),
                                  words.get(current.get("weather_code"), "حالة غير معروفة"))
    if daily.get("temperature_2m_min"):
        text += " — النهاردة من %d° لـ %d°" % (round(daily["temperature_2m_min"][0]),
                                              round(daily["temperature_2m_max"][0]))
    if current.get("relative_humidity_2m") is not None:
        text += "، رطوبة %d٪" % round(current["relative_humidity_2m"])
    return {"ok": True, "text": text, "data": {"place": where, "temp": current.get("temperature_2m"),
                                               "min": (daily.get("temperature_2m_min") or [None])[0],
                                               "max": (daily.get("temperature_2m_max") or [None])[0],
                                               "code": current.get("weather_code")}}


def job_news(params):
    topic = params.get("topic") or "مصر"
    limit = int(params.get("limit") or 5)
    url = ("https://news.google.com/rss/search?q=%s&hl=ar&gl=EG&ceid=EG:ar"
           % urllib.parse.quote(topic))
    raw = None
    for attempt in range(2):
        try:
            raw = fetch(url)
            break
        except urllib.error.HTTPError as error:
            if error.code == 429 and attempt == 0:
                time.sleep(4)
                continue
            raise
    root = ElementTree.fromstring(raw)
    items = []
    for node in root.iter("item"):
        title = strip_html(node.findtext("title") or "")
        link = (node.findtext("link") or "").strip()
        published = (node.findtext("pubDate") or "").strip()
        if not title:
            continue
        items.append({"title": title, "url": link, "at": published})
        if len(items) >= limit:
            break
    if not items:
        return {"ok": False, "text": "مفيش عناوين عن «%s» دلوقتي." % topic}
    lines = ["«%s» — %d عنوان:" % (topic, len(items))]
    for index, item in enumerate(items, 1):
        lines.append("%d) %s" % (index, item["title"]))
    return {"ok": True, "text": "\n".join(lines), "data": {"topic": topic, "items": items}}


def job_rates(params):
    base = params.get("base") or "EGP"
    data = fetch_json("https://open.er-api.com/v6/latest/" + urllib.parse.quote(base))
    if data.get("result") != "success":
        return {"ok": False, "text": "خدمة العملات مش راجعة دلوقتي."}
    rates = data.get("rates") or {}
    wanted = params.get("show") or ["USD", "EUR", "SAR", "AED", "GBP"]
    lines = ["الجنيه مقابل العملات (١ وحدة أجنبية = كام جنيه):"]
    for code in wanted:
        value = rates.get(code)
        if not value:
            continue
        lines.append("• %s = %.2f جنيه" % (code, 1 / float(value)))
    stamp = data.get("time_last_update_utc") or ""
    return {"ok": True, "text": "\n".join(lines), "data": {"base": base, "updated": stamp,
                                                           "rates": {c: rates.get(c) for c in wanted if rates.get(c)}}}


def job_page_watch(params):
    url = params.get("url")
    if not url:
        return {"ok": False, "text": "مفيش رابط للمتابعة."}
    job_id = params.get("_id") or "watch"
    raw = fetch(url, timeout=30).decode("utf-8", "replace")
    text = strip_html(raw)
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    os.makedirs(SNAP_DIR, exist_ok=True)
    snap_path = os.path.join(SNAP_DIR, re.sub(r"[^a-zA-Z0-9_-]", "_", job_id) + ".txt")
    old_text = ""
    if os.path.exists(snap_path):
        with open(snap_path, encoding="utf-8") as handle:
            old_text = handle.read()
    with open(snap_path, "w", encoding="utf-8") as handle:
        handle.write(text[:200000])

    if not old_text:
        return {"ok": True, "text": "بدأت أراقب الصفحة. أول قراءة اتسجلت، وأي تغيير بعد كده هيوصلك.",
                "silent": True, "data": {"url": url, "digest": digest[:12]}}

    if old_text == text:
        return {"ok": True, "text": "مفيش تغيير في الصفحة.", "silent": True,
                "data": {"url": url, "digest": digest[:12]}}

    old_lines = [line.strip() for line in old_text.split("\n") if line.strip()]
    new_lines = [line.strip() for line in text.split("\n") if line.strip()]
    old_set, new_set = set(old_lines), set(new_lines)
    added = [line for line in new_lines if line not in old_set][:6]
    removed = [line for line in old_lines if line not in new_set][:6]
    parts = ["الصفحة اتغيرت: %s" % url]
    if added:
        parts.append("جديد: " + " | ".join(line[:120] for line in added))
    if removed:
        parts.append("اتشال: " + " | ".join(line[:120] for line in removed))
    return {"ok": True, "text": "\n".join(parts),
            "data": {"url": url, "digest": digest[:12], "added": added, "removed": removed}}


def snapshot_path(job_id):
    os.makedirs(SNAP_DIR, exist_ok=True)
    return os.path.join(SNAP_DIR, re.sub(r"[^a-zA-Z0-9_-]", "_", str(job_id)) + ".json")


def job_gold(params):
    """سعر الذهب: الأونصة بالدولار والجنيه، والجرام بعيار ٢٤ و٢١ و١٨."""
    data = fetch_json("https://api.coingecko.com/api/v3/simple/price?ids=pax-gold&vs_currencies=usd,egp")
    row = (data or {}).get("pax-gold") or {}
    oz_usd = row.get("usd")
    oz_egp = row.get("egp")
    if not oz_usd or not oz_egp:
        return {"ok": False, "text": "مش قادر أجيب سعر الذهب دلوقتي — المصدر مش راجع."}
    oz_usd, oz_egp = float(oz_usd), float(oz_egp)
    gram24 = oz_egp / 31.1035
    gram21 = gram24 * 0.875
    gram18 = gram24 * 0.75
    lines = [
        "سعر الذهب دلوقتي:",
        "• الأونصة: %.0f دولار ≈ %.0f جنيه" % (oz_usd, oz_egp),
        "• الجرام عيار ٢٤: %.0f جنيه" % gram24,
        "• الجرام عيار ٢١: %.0f جنيه" % gram21,
        "• الجرام عيار ١٨: %.0f جنيه" % gram18,
    ]
    path = snapshot_path(params.get("_id") or "gold")
    old = (read_json(path, {}) or {}).get("gram21")
    change = None
    if old:
        try:
            change = (gram21 - float(old)) / float(old) * 100.0
        except Exception:
            change = None
    if change is not None:
        sign = "+" if change >= 0 else ""
        lines.append("التغيير من آخر قراءة: %s%.1f%%" % (sign, change))
    write_json(path, {"at": cairo_now().isoformat(), "gram21": gram21,
                      "oz_usd": oz_usd, "oz_egp": oz_egp})
    return {"ok": True, "text": "\n".join(lines),
            "data": {"oz_usd": oz_usd, "oz_egp": oz_egp, "gram24": gram24,
                     "gram21": gram21, "gram18": gram18, "change": change}}


CRYPTO_NAMES = {
    "bitcoin": "بيتكوين", "ethereum": "إيثيريوم", "solana": "سولانا",
    "binancecoin": "BNB", "ripple": "XRP", "dogecoin": "دوجكوين",
    "cardano": "كاردانو", "tether": "تيثر",
}


def job_crypto(params):
    ids = params.get("ids") or ["bitcoin", "ethereum"]
    url = ("https://api.coingecko.com/api/v3/simple/price?ids=%s&vs_currencies=usd,egp"
           % ",".join(urllib.parse.quote(str(i)) for i in ids))
    data = fetch_json(url) or {}
    lines = ["أسعار العملات الرقمية دلوقتي:"]
    found = 0
    for coin in ids:
        row = data.get(coin) or {}
        usd, egp = row.get("usd"), row.get("egp")
        if not usd:
            continue
        found += 1
        name = CRYPTO_NAMES.get(coin, coin)
        if egp:
            lines.append("• %s: %.0f دولار ≈ %.0f جنيه" % (name, float(usd), float(egp)))
        else:
            lines.append("• %s: %.0f دولار" % (name, float(usd)))
    if not found:
        return {"ok": False, "text": "مش قادر أجيب أسعار العملات الرقمية دلوقتي."}
    return {"ok": True, "text": "\n".join(lines), "data": data}


def job_wiki(params):
    """سطر من ويكيبيديا: حدث في اليوم ده."""
    now = cairo_now()
    url = ("https://ar.wikipedia.org/api/rest_v1/feed/onthisday/events/%02d/%02d"
           % (now.month, now.day))
    data = fetch_json(url)
    events = data.get("events") or []
    if not events:
        return {"ok": False, "text": "مفيش حدث متسجل النهاردة."}
    pick = events[0]
    text = (pick.get("text") or "").strip()
    year = pick.get("year")
    return {"ok": True, "text": "في مثل هذا اليوم (%s): %s" % (year, text[:300]),
            "data": {"year": year, "text": text}}


def job_github(params):
    repo = params.get("repo") or "yy01035336255-svg/core"
    data = fetch_json("https://api.github.com/repos/%s/commits?per_page=5" % repo,
                      timeout=25)
    if not isinstance(data, list):
        return {"ok": False, "text": "جيت هاب مش راجعة دلوقتي."}
    lines = ["آخر تغييرات %s:" % repo]
    for commit in data:
        info = commit.get("commit") or {}
        message = (info.get("message") or "").split("\n")[0]
        lines.append("• %s — %s" % (commit.get("sha", "")[:7], message))
    return {"ok": True, "text": "\n".join(lines), "data": {"repo": repo, "count": len(data)}}


def job_status(params):
    """فحص سريع لمواقع: بيرجع الحالة والسرعة."""
    sites = params.get("sites") or ["https://yy01035336255-svg.github.io/core/"]
    rows = []
    for site in sites:
        started = datetime.now()
        try:
            fetch(site, timeout=20)
            ms = int((datetime.now() - started).total_seconds() * 1000)
            rows.append({"name": site, "status": "ok" if ms < 2500 else "slow", "ms": ms})
        except Exception as error:
            rows.append({"name": site, "status": "down", "ms": 0, "error": str(error)[:80]})
    bad = [row for row in rows if row["status"] != "ok"]
    if not bad:
        return {"ok": True, "text": "كل المواقع شغالة.", "silent": True, "data": {"sites": rows}}
    return {"ok": True, "text": "فيه مواقع واقعة: " + "، ".join(row["name"] for row in bad),
            "data": {"sites": rows}}


def job_brief(params):
    """البريف اليومي: بيجمع الطقس والعملات والأخبار وسطر من ويكيبيديا في حاجة واحدة."""
    parts = []
    data = {}
    # المدينة مش منشورة في المستودع: بتيجي من متغير Actions باسم BRIEF_CITY
    city = os.environ.get("BRIEF_CITY") or params.get("city") or "القاهرة"

    try:
        weather = job_weather({"city": city})
        if weather.get("ok"):
            parts.append(weather["text"])
            data["weather"] = weather.get("data")
    except Exception as error:
        print("brief/weather failed:", error)

    try:
        rates = job_rates({"show": ["USD", "EUR", "SAR"]})
        if rates.get("ok"):
            parts.append(rates["text"])
            data["rates"] = rates.get("data")
    except Exception as error:
        print("brief/rates failed:", error)

    for topic in (params.get("news") or ["مصر", "الذكاء الاصطناعي"])[:2]:
        try:
            news = job_news({"topic": topic, "limit": 3})
            if news.get("ok"):
                parts.append(news["text"])
                data.setdefault("news", []).append(news.get("data"))
        except Exception as error:
            print("brief/news failed:", error)

    try:
        wiki = job_wiki({})
        if wiki.get("ok"):
            parts.append(wiki["text"])
            data["wiki"] = wiki.get("data")
    except Exception as error:
        print("brief/wiki failed:", error)

    if not parts:
        return {"ok": False, "text": "مقدرتش أجيب البريف النهاردة — الخدمات مش راجعة."}
    return {"ok": True, "text": "\n\n".join(parts), "data": data}


KINDS = {
    "gold": job_gold,
    "crypto": job_crypto,
    "brief": job_brief,
    "weather": job_weather,
    "news": job_news,
    "rates": job_rates,
    "page_watch": job_page_watch,
    "wiki": job_wiki,
    "github": job_github,
    "status": job_status,
}


# ---------------------------------------------------------------- الإشعار

ALERT_ISSUE_TITLE = "تنبيهات مستر يوسف"


def github_api(path, method="GET", payload=None):
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        return None
    url = "https://api.github.com/repos/%s%s" % (repo, path)
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
    })
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            return json.loads(response.read().decode("utf-8", "replace"))
    except Exception as error:
        print("github api failed:", path, error)
        return None


def alert_issue_number():
    issues = github_api("/issues?state=open&per_page=100")
    if not isinstance(issues, list):
        return None
    for issue in issues:
        if (issue.get("title") or "").strip() == ALERT_ISSUE_TITLE:
            return issue.get("number")
    created = github_api("/issues", method="POST", payload={
        "title": ALERT_ISSUE_TITLE,
        "body": "من هنا بتوصل تنبيهات الأتمتة. كل تنبيه بييجي كتعليق هنا، "
                "وبيوصل إشعار على جيت هاب (إيميل أو تطبيق) من غير أي خدمة مدفوعة.\n\n"
                "الإعدادات كلها في automation/jobs.json، والنتايج في automation/inbox.json.",
    })
    return (created or {}).get("number")


def notify_issue(item):
    number = alert_issue_number()
    if not number:
        return False
    body = "**%s**\n\n%s\n\n<sub>%s · %s</sub>" % (
        item.get("title", ""), item.get("text", ""), item.get("kind", ""), item.get("at", ""))
    return github_api("/issues/%d/comments" % number, method="POST", payload={"body": body}) is not None


# ---------------------------------------------------------------- التشغيل

def due(job, now, state, force):
    if not job.get("enabled", True):
        return False
    if force:
        return True
    job_id = job.get("id")
    last = (state.get("last_run") or {}).get(job_id, "")
    last_dt = None
    if last:
        try:
            last_dt = datetime.fromisoformat(last)
            if last_dt.tzinfo is None:
                last_dt = last_dt.replace(tzinfo=now.tzinfo)
        except Exception:
            last_dt = None
    every = str(job.get("every") or "day").lower()
    if every == "hour":
        return last_dt is None or (now - last_dt).total_seconds() >= 55 * 60
    if every == "week":
        return last_dt is None or (now - last_dt).total_seconds() >= 6 * 24 * 3600
    if last_dt and (now - last_dt).total_seconds() < 20 * 3600:
        return False
    target = (job.get("time") or "08:00").strip()
    try:
        hour, minute = [int(part) for part in target.split(":")[:2]]
    except Exception:
        hour, minute = 8, 0
    # بنشغّل المهمة في أول ساعة بعد ميعادها
    return (now.hour, now.minute) >= (hour, minute)


def run_jobs(force=False):
    config = read_json(JOBS_FILE, {"jobs": []})
    jobs = config.get("jobs") or []
    state = read_json(STATE_FILE, {"last_run": {}})
    inbox = read_json(INBOX_FILE, {"updated_at": "", "items": []})
    now = cairo_now()
    results = []

    for job in jobs:
        job_id = job.get("id") or "job"
        if not due(job, now, state, force):
            continue
        kind = job.get("kind")
        runner = KINDS.get(kind)
        title = job.get("title") or job_id
        print("running:", job_id, "(", kind, ")")
        if not runner:
            results.append({"id": job_id, "title": title, "ok": False,
                            "text": "نوع مهمة مش معروف: %s" % kind})
            continue
        params = dict(job.get("params") or {})
        params["_id"] = job_id
        try:
            outcome = runner(params)
        except Exception as error:
            outcome = {"ok": False, "text": "المهمة وقعت: %s" % error}

        state.setdefault("last_run", {})[job_id] = now.isoformat()
        results.append({"id": job_id, "title": title, "kind": kind, "ok": outcome.get("ok", False),
                        "text": outcome.get("text", ""), "silent": outcome.get("silent", False)})

        if outcome.get("ok") and not outcome.get("silent"):
            item = {
                "id": "%s-%s" % (job_id, now.strftime("%Y%m%d%H%M")),
                "job": job_id,
                "title": title,
                "kind": kind,
                "text": outcome.get("text", ""),
                "at": now.isoformat(),
                "notify": bool(job.get("notify")),
                "url": (job.get("params") or {}).get("url") or "",
            }
            inbox["items"] = ([item] + (inbox.get("items") or []))[:MAX_INBOX]

    for item in (inbox.get("items") or [])[:5]:
        if item.get("notify") and not item.get("pushed"):
            if notify_issue(item):
                item["pushed"] = True

    inbox["updated_at"] = now.isoformat()
    write_json(INBOX_FILE, inbox)
    write_json(STATE_FILE, state)

    briefs = [row for row in results if row.get("kind") == "brief" and row.get("ok")]
    if briefs:
        write_json(BRIEF_FILE, {"at": now.isoformat(), "title": briefs[0]["title"],
                                "text": briefs[0]["text"], "items": results})

    write_json(os.path.join(AUTOMATION, "run-log.json"),
               {"at": now.isoformat(), "ran": results})
    print("ran %d job(s)" % len(results))
    return results


def main():
    force = "--force" in sys.argv or os.environ.get("FORCE_JOBS") == "1"
    results = run_jobs(force=force)
    # لو مفيش حاجة اتشغلت، بنسيب كل حاجة زي ما هي
    if not results:
        print("nothing due")
    for row in results:
        print("-", row["id"], "ok" if row.get("ok") else "failed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
