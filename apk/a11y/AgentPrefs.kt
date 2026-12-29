package com.youssef.a11y

import android.content.Context
import android.content.SharedPreferences
import android.util.Base64
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * حالة المساعد على الجهاز: المفتاح الرئيسي، القدرات المسموحة، معرّف الجهاز، والسجل.
 *
 * معرّف الجهاز بيتولّد على الجهاز نفسه (٣٢ بايت عشوائي) من غير أي إدخال من المستخدم.
 * التطبيق مش شايل أي سرّ: المصادقة على كتابة الأوامر بسرّ عند الإيجنت،
 * والجهاز بيتعرف بمعرّفه العشوائي بس.
 */
object AgentPrefs {

    const val CAP_OPEN = "cap.open"
    const val CAP_CLICK = "cap.click"
    const val CAP_TYPE = "cap.type"
    const val CAP_BACK = "cap.back"
    const val CAP_READ = "cap.read"

    val ALL_CAPS = listOf(CAP_OPEN, CAP_CLICK, CAP_TYPE, CAP_BACK, CAP_READ)

    private const val FILE = "agent_a11y"
    private const val KEY_MASTER = "master"
    private const val KEY_LOG = "log"
    private const val KEY_DEVICE = "device_id"
    private const val KEY_SECRET = "device_secret"
    private const val KEY_LAST = "channel_last"

    /* عنوان المشروع. المفتاح العام (publishable) مفتاح عام بطبيعته ومش سر:
       هو بيسمح ينادي الدوال بس، والدوال نفسها بترفض أي أمر من غير سرّ الإيجنت. */
    const val WORKER_URL = "https://core.yy01035336255.workers.dev"
    const val DEFAULT_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co"
    const val DEFAULT_ANON = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa"

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun isMasterOn(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_MASTER, false)

    fun setMaster(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(KEY_MASTER, on).apply()
        log(ctx, "المستخدم", "المفتاح الرئيسي", if (on) "مفتوح" else "مقفول")
    }

    /* أول تشغيل: كل القدرات مقفولة. المستخدم هو اللي بيفتح اللي يحتاجه. */
    fun isCapOn(ctx: Context, cap: String): Boolean = prefs(ctx).getBoolean(cap, false)

    fun setCap(ctx: Context, cap: String, on: Boolean) {
        prefs(ctx).edit().putBoolean(cap, on).apply()
        log(ctx, "المستخدم", "قدرة " + capLabel(cap), if (on) "اتفتحت" else "اتقفلت")
    }

    /* ---------- معرّف الجهاز ---------- */

    fun deviceId(ctx: Context): String {
        val stored = prefs(ctx).getString(KEY_DEVICE, null)
        if (stored != null && stored.length >= 32) return stored
        return newDeviceId(ctx)
    }

    /** معرّف جديد — بيستخدم لو المستخدم عايز يقطع أي وصول قديم للجهاز. */
    fun newDeviceId(ctx: Context): String {
        val bytes = ByteArray(32)
        SecureRandom().nextBytes(bytes)
        val id = Base64.encodeToString(
            bytes,
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
        prefs(ctx).edit().putString(KEY_DEVICE, id).apply()
        log(ctx, "النظام", "معرّف الجهاز", "اتولّد معرّف جديد")
        return id
    }

    /* ---------- إعدادات القناة ---------- */

    fun supabaseUrl(ctx: Context): String {
        val v = prefs(ctx).getString("supabase_url", DEFAULT_URL) ?: DEFAULT_URL
        return if (v.isBlank()) DEFAULT_URL else v.trim()
    }

    fun anonKey(ctx: Context): String {
        val v = prefs(ctx).getString("supabase_anon", "") ?: ""
        return if (v.isBlank()) DEFAULT_ANON else v.trim()
    }

    /* ---------- قناة الـworker (البروتوكول الحالي) ---------- */

    fun workerUrl(ctx: Context): String {
        val v = prefs(ctx).getString("worker_url", WORKER_URL) ?: WORKER_URL
        return if (v.isBlank()) WORKER_URL else v.trim().trimEnd('/')
    }

    /** سرّ الجهاز — 32 بايت عشوائية، بيتولّد مرة واحدة وبيفضل على الجهاز.
     *  الـworker بيحتفظ بالـhash بتاعه بس، ومش بيقدر يعيد تكوين السرّ. */
    fun deviceSecret(ctx: Context): String {
        val stored = prefs(ctx).getString(KEY_SECRET, null)
        if (stored != null && stored.length >= 32) return stored
        val bytes = ByteArray(32)
        SecureRandom().nextBytes(bytes)
        val secret = Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        prefs(ctx).edit().putString(KEY_SECRET, secret).apply()
        return secret
    }

    fun isChannelReady(ctx: Context): Boolean =
        workerUrl(ctx).startsWith("http") && deviceSecret(ctx).length >= 32

    fun setChannelStatus(ctx: Context, text: String) {
        prefs(ctx).edit().putString(KEY_LAST, text).apply()
    }

    fun channelStatus(ctx: Context): String =
        prefs(ctx).getString(KEY_LAST, "لسه مفيش اتصال") ?: "لسه مفيش اتصال"

    /* ---------- السجل ---------- */

    /** كل سطر: الوقت · مين طلب · الأمر · النتيجة. */
    fun log(ctx: Context, source: String, command: String, result: String) {
        val stamp = SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(Date())
        val line = "$stamp · $source · $command · $result"
        val old = prefs(ctx).getString(KEY_LOG, "") ?: ""
        val lines = (listOf(line) + old.split("\n")).filter { it.isNotBlank() }.take(200)
        prefs(ctx).edit().putString(KEY_LOG, lines.joinToString("\n")).apply()
    }

    fun readLog(ctx: Context): List<String> {
        val raw = prefs(ctx).getString(KEY_LOG, "") ?: ""
        return raw.split("\n").filter { it.isNotBlank() }
    }

    fun clearLog(ctx: Context) {
        prefs(ctx).edit().putString(KEY_LOG, "").apply()
    }

    fun capLabel(cap: String): String = when (cap) {
        CAP_OPEN -> "فتح تطبيق"
        CAP_CLICK -> "ضغط عنصر بالاسم"
        CAP_TYPE -> "كتابة نص"
        CAP_BACK -> "رجوع"
        CAP_READ -> "قراءة الشاشة"
        else -> cap
    }
}
