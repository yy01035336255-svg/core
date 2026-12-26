package com.youssef.a11y

import android.content.Context
import android.content.SharedPreferences
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * حالة المساعد على الجهاز: المفتاح الرئيسي، القدرات المسموحة، والسجل.
 * كل حاجة هنا محلية على الموبايل — مفيش أمر بيتنفّذ والمفتاح مقفول.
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

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun isMasterOn(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_MASTER, false)

    fun setMaster(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(KEY_MASTER, on).apply()
        log(ctx, if (on) "المفتاح الرئيسي: مفتوح" else "المفتاح الرئيسي: مقفول", "تم")
    }

    /* أول تشغيل: كل القدرات مقفولة. المستخدم هو اللي بيفتح اللي يحتاجه. */
    fun isCapOn(ctx: Context, cap: String): Boolean = prefs(ctx).getBoolean(cap, false)

    fun setCap(ctx: Context, cap: String, on: Boolean) {
        prefs(ctx).edit().putBoolean(cap, on).apply()
    }

    fun log(ctx: Context, command: String, result: String) {
        val stamp = SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(Date())
        val line = "$stamp · $command · $result"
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
