package com.youssef.a11y

import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * قناة الأوامر.
 *
 * التطبيق بيسأل Supabase كل كام ثانية لو فيه أمر جديد. الأمر بيتنفّذ،
 * والنتيجة بترجع للسيرفر، وكل حاجة بتتسجل محليًا كمان.
 *
 * الجهاز بيتعرف بمعرّفه العشوائي (٣٢ بايت) اللي بيتولّد على الجهاز.
 * التطبيق مش شايل أي سرّ: كتابة الأوامر محتاجة سرّ عند الإيجنت بس.
 * المفتاح الرئيسي مقفول = الأمر بيترفض ويتسجل «مرفوض».
 */
class CommandChannel(private val service: AgentAccessibilityService) {

    private val running = AtomicBoolean(false)
    private var worker: Thread? = null
    private var registered = false
    private var lastNote = ""

    fun start() {
        if (!running.compareAndSet(false, true)) return
        worker = Thread {
            val ctx = service.applicationContext
            var wait = 15000L
            while (running.get()) {
                try {
                    wait = if (!AgentPrefs.isChannelReady(ctx)) {
                        setStatus(ctx, "مستنية الإعدادات: رابط المشروع + المفتاح العام")
                        20000L
                    } else {
                        tick(ctx)
                    }
                } catch (t: Throwable) {
                    setStatus(ctx, "مشكلة في الشبكة: " + (t.message ?: "غير معروف"))
                    wait = 20000L
                }
                try {
                    Thread.sleep(wait)
                } catch (e: InterruptedException) {
                    break
                }
            }
        }.apply {
            isDaemon = true
            name = "a11y-channel"
            start()
        }
    }

    fun stop() {
        running.set(false)
        worker?.interrupt()
        worker = null
    }

    /* ---------- دورة واحدة ---------- */

    private fun tick(ctx: Context): Long {
        val device = AgentPrefs.deviceId(ctx)

        if (!registered) {
            post(
                ctx,
                "a11y_register",
                JSONObject().put("p_device", device).put("p_label", Build.MODEL ?: "android")
            )
            registered = true
        }

        val raw = post(ctx, "a11y_poll", JSONObject().put("p_device", device))
        val fast = if (AgentPrefs.isMasterOn(ctx)) 4000L else 15000L
        setStatus(ctx, if (AgentPrefs.isMasterOn(ctx)) "متصل — المفتاح مفتوح" else "متصل — المفتاح مقفول")

        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed == "null" || trimmed == "{}") return fast

        val obj = JSONObject(trimmed)
        val id = obj.optString("id")
        val kind = obj.optString("kind")
        val args = obj.optJSONObject("args") ?: JSONObject()
        val by = obj.optString("requested_by").ifBlank { "agent" }
        if (id.isBlank() || kind.isBlank()) return fast

        val res = runOnMain { service.executeRemote(kind, args) }

        AgentPrefs.log(ctx, by, describe(kind, args), res.state + " · " + oneLine(res.message))

        try {
            post(
                ctx,
                "a11y_report",
                JSONObject()
                    .put("p_device", device)
                    .put("p_id", id)
                    .put("p_state", res.state)
                    .put("p_result", res.message)
            )
        } catch (t: Throwable) {
            note(ctx, "النتيجة مرجعتش للسيرفر: " + (t.message ?: "غير معروف"))
        }
        return 3000L
    }

    /** التنفيذ لازم يكون على الـmain thread عشان نقرا الشاشة الحالية. */
    private fun runOnMain(block: () -> AgentAccessibilityService.Res): AgentAccessibilityService.Res {
        var out = AgentAccessibilityService.Res.error("مفيش رد من الخدمة")
        val latch = CountDownLatch(1)
        Handler(Looper.getMainLooper()).post {
            try {
                out = block()
            } catch (t: Throwable) {
                out = AgentAccessibilityService.Res.error("خطأ: " + (t.message ?: "غير معروف"))
            } finally {
                latch.countDown()
            }
        }
        latch.await(20, TimeUnit.SECONDS)
        return out
    }

    /* ---------- HTTP ---------- */

    private fun post(ctx: Context, fn: String, body: JSONObject): String {
        val base = AgentPrefs.supabaseUrl(ctx).trimEnd('/')
        val key = AgentPrefs.anonKey(ctx)
        val conn = URL("$base/rest/v1/rpc/$fn").openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = 12000
            conn.readTimeout = 15000
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("apikey", key)
            // المفتاح القديم (JWT) لازم يتبعت كـBearer. المفتاح العام الجديد بيتبعت في apikey وبس.
            if (key.startsWith("eyJ")) {
                conn.setRequestProperty("Authorization", "Bearer $key")
            }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                if (text.contains("not registered")) registered = false
                throw RuntimeException("HTTP $code: " + oneLine(text).take(120))
            }
            return text
        } finally {
            conn.disconnect()
        }
    }

    /* ---------- أدوات صغيرة ---------- */

    private fun setStatus(ctx: Context, text: String) {
        if (AgentPrefs.channelStatus(ctx) != text) AgentPrefs.setChannelStatus(ctx, text)
    }

    private fun note(ctx: Context, text: String) {
        if (lastNote == text) return
        lastNote = text
        AgentPrefs.log(ctx, "القناة", "الشبكة", text)
    }

    private fun describe(kind: String, args: JSONObject): String {
        val extra = when (kind) {
            "open_app" -> args.optString("app")
            "tap", "type" -> args.optString("text")
            else -> ""
        }
        return if (extra.isBlank()) kind else "$kind($extra)"
    }

    private fun oneLine(text: String): String {
        val flat = text.replace("\n", " ⏎ ").trim()
        return if (flat.length > 300) flat.take(300) + "…" else flat
    }
}
