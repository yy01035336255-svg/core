#!/usr/bin/env python3
"""تبديل تلقائي بين مفاتيح Gemini — لما مفتاح يرجع 429/quota ننتقل للي بعده.

الاستخدام:
    from gemini_rotate import Rotator
    r = Rotator(keys, log_path="rotate.log")
    data = r.call("/v1beta/models/<model>:generateContent", payload)

كل نداء:
  • يبدأ من المفتاح اللي اشتغل آخر مرة.
  • لو رجع 429 أو 403 أو رسالة فيها quota → المفتاح يتقفل مؤقتًا (افتراضي 60 دقيقة)
    ويجرب اللي بعده، ويتسجل الحدث (المفتاح رقم كام، الكود، الوقت).
  • لو كل المفاتيح مقفولة → بيرمي QuotaExhausted بالتفاصيل.
  • المفتاح المقفول بيرجع تلقائيًا بعد مدة القفل.
"""
import json
import os
import time
import urllib.error
import urllib.request

HOST = "https://generativelanguage.googleapis.com"
LOCK_MINUTES = 60
QUOTA_CODES = {429, 403}


class QuotaExhausted(RuntimeError):
    pass


class Rotator:
    def __init__(self, keys, log_path=None, lock_minutes=LOCK_MINUTES, host=HOST):
        self.keys = [k.strip() for k in keys if k and k.strip()]
        if not self.keys:
            raise ValueError("مفيش مفاتيح")
        self.lock = {k: 0.0 for k in self.keys}
        self.index = 0
        self.log_path = log_path
        self.lock_seconds = lock_minutes * 60
        self.host = host

    # ---------- سجل ----------
    def log(self, event, **extra):
        row = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "event": event}
        row.update(extra)
        if self.log_path:
            with open(self.log_path, "a", encoding="utf-8") as handle:
                handle.write(json.dumps(row, ensure_ascii=False) + "\n")

    def available(self):
        now = time.time()
        return [k for k in self.keys if self.lock.get(k, 0) <= now]

    def _label(self, key):
        return f"key#{self.keys.index(key) + 1}"

    # ---------- النداء ----------
    def call(self, path, payload, timeout=120):
        order = self.available()
        if not order:
            self.log("all_locked", keys=len(self.keys))
            raise QuotaExhausted("كل المفاتيح خلصت حصتها — " + json.dumps(
                {self._label(k): round((self.lock[k] - time.time()) / 60) for k in self.keys}, ensure_ascii=False))

        # ابدأ من آخر مفتاح ناجح لو لسه متاح
        start = self.index % len(self.keys)
        ordered = sorted(order, key=lambda k: (self.keys.index(k) - start) % len(self.keys))

        last_error = ""
        for key in ordered:
            url = self.host + path + ("&" if "?" in path else "?") + "key=" + urllib.parse.quote(key)
            body = json.dumps(payload).encode()
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=timeout) as res:
                    data = json.loads(res.read())
                self.index = self.keys.index(key)
                self.log("ok", key=self._label(key))
                return data
            except urllib.error.HTTPError as error:
                raw = (error.read() or b"")[:300].decode("utf-8", "ignore")
                last_error = f"{error.code}: {raw[:160]}"
                if error.code in QUOTA_CODES or "quota" in raw.lower() or "exhausted" in raw.lower():
                    self.lock[key] = time.time() + self.lock_seconds
                    self.log("switch", key=self._label(key), code=error.code, why=raw[:120])
                    continue
                self.log("error", key=self._label(key), code=error.code, why=raw[:120])
                raise
            except Exception as error:  # noqa: BLE001
                last_error = str(error)[:160]
                self.log("error", key=self._label(key), why=last_error)
                continue
        raise QuotaExhausted("كل المفاتيح ردت بخطأ — آخر خطأ: " + last_error)

    # ---------- صور ----------
    def image(self, prompt, model="gemini-2.0-flash-preview-image-generation"):
        import base64
        data = self.call(f"/v1beta/models/{model}:generateContent", {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
        })
        for part in data.get("candidates", [{}])[0].get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"])
        raise RuntimeError("مفيش صورة في الرد")

    # ---------- صوت ----------
    def speech(self, text, voice="Kore", model="gemini-2.5-flash-preview-tts"):
        import base64
        data = self.call(f"/v1beta/models/{model}:generateContent", {
            "contents": [{"parts": [{"text": text}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
            },
        })
        for part in data.get("candidates", [{}])[0].get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"]), inline.get("mimeType") or inline.get("mime_type")
        raise RuntimeError("مفيش صوت في الرد")

    def status(self):
        now = time.time()
        return {self._label(k): ("متاح" if self.lock[k] <= now else f"مقفول {round((self.lock[k]-now)/60)} دقيقة")
                for k in self.keys}


import urllib.parse  # noqa: E402  (تحت الاستخدام في call)
