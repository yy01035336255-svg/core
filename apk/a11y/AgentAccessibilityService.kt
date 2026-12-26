package com.youssef.a11y

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject

/**
 * خدمة إمكانية الوصول: بتنفّذ أوامر محدودة ومعلنة، وبس لما:
 *  ١) المفتاح الرئيسي مفتوح
 *  ٢) القدرة المطلوبة مسموحة
 * وكل أمر — نجح أو اترفض — بيتسجل في السجل.
 *
 * القدرات: فتح تطبيق · ضغط عنصر بالاسم · كتابة نص · رجوع · قراءة الشاشة.
 * مفيش: تصفح خفي، قراءة رسائل خاصة، إخفاء عن المستخدم، لقطة شاشة.
 */
class AgentAccessibilityService : AccessibilityService() {

    private var channel: CommandChannel? = null

    override fun onServiceConnected() {
        instance = this
        AgentPrefs.log(this, "النظام", "الخدمة", "اتصلت")
        channel = CommandChannel(this).also { it.start() }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // مش بنقرا الأحداث — بننفّذ أوامر بس عند الطلب.
    }

    override fun onInterrupt() {
        AgentPrefs.log(this, "النظام", "الخدمة", "اتقاطعت")
    }

    override fun onDestroy() {
        channel?.stop()
        channel = null
        instance = null
        AgentPrefs.log(this, "النظام", "الخدمة", "اتقفلت")
        super.onDestroy()
    }

    /* ---------- الأمر اليدوي من شاشة الإعدادات ---------- */

    fun runCommand(raw: String): String {
        val cmd = raw.trim()
        if (cmd.isEmpty()) return "اكتب أمر الأول."

        if (!AgentPrefs.isMasterOn(this)) {
            AgentPrefs.log(this, "المستخدم", cmd, "مرفوض: المفتاح الرئيسي مقفول")
            return "مرفوض: المفتاح الرئيسي مقفول"
        }

        val result = try {
            when {
                cmd.startsWith("افتح ") -> openApp(cmd.removePrefix("افتح ").trim()).message
                cmd.startsWith("اضغط ") -> clickByText(cmd.removePrefix("اضغط ").trim()).message
                cmd.startsWith("اكتب ") -> typeText(cmd.removePrefix("اكتب ").trim()).message
                cmd == "رجوع" -> goBack().message
                cmd.startsWith("اقرا") || cmd.startsWith("اقرأ") -> readScreen().message
                else -> "أمر غير معروف. الأوامر: افتح … · اضغط … · اكتب … · رجوع · اقرا الشاشة"
            }
        } catch (e: Exception) {
            "خطأ: " + (e.message ?: "غير معروف")
        }

        AgentPrefs.log(this, "المستخدم", cmd, result)
        return result
    }

    /* ---------- الأوامر الجاية من القناة ---------- */

    /** نتيجة أمر: الحالة (done / rejected / error) والرسالة. */
    class Res(val state: String, val message: String) {
        companion object {
            fun done(m: String) = Res("done", m)
            fun rejected(m: String) = Res("rejected", m)
            fun error(m: String) = Res("error", m)
        }
    }

    fun executeRemote(kind: String, args: JSONObject): Res {
        if (!AgentPrefs.isMasterOn(this)) {
            return Res.rejected("مرفوض: المفتاح الرئيسي مقفول")
        }

        val cap = when (kind) {
            "open_app" -> AgentPrefs.CAP_OPEN
            "tap" -> AgentPrefs.CAP_CLICK
            "type" -> AgentPrefs.CAP_TYPE
            "back" -> AgentPrefs.CAP_BACK
            "read_screen" -> AgentPrefs.CAP_READ
            else -> return Res.rejected("أمر غير معروف: $kind")
        }
        if (!AgentPrefs.isCapOn(this, cap)) {
            return Res.rejected("مرفوض: قدرة «" + AgentPrefs.capLabel(cap) + "» مقفولة في الإعدادات")
        }

        return try {
            when (kind) {
                "open_app" -> openApp(args.optString("app").trim())
                "tap" -> clickByText(args.optString("text").trim())
                "type" -> typeText(args.optString("text"))
                "back" -> goBack()
                "read_screen" -> readScreen()
                else -> Res.rejected("أمر غير معروف: $kind")
            }
        } catch (e: Exception) {
            Res.error("خطأ: " + (e.message ?: "غير معروف"))
        }
    }

    /* ---------- القدرات ---------- */

    private fun openApp(name: String): Res {
        if (name.isBlank()) return Res.error("مفيش اسم تطبيق في الأمر.")

        val pm = packageManager
        val apps = pm.getInstalledApplications(0)
        val target = apps.firstOrNull { app ->
            val label = pm.getApplicationLabel(app).toString()
            label.contains(name, ignoreCase = true) || app.packageName.contains(name, ignoreCase = true)
        } ?: return Res.error("مفيش تطبيق بالاسم ده على الجهاز.")

        val intent = pm.getLaunchIntentForPackage(target.packageName)
            ?: return Res.error("التطبيق «" + pm.getApplicationLabel(target) + "» مش بيفتح من هنا.")
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
        return Res.done("فتحت «" + pm.getApplicationLabel(target) + "»")
    }

    private fun clickByText(text: String): Res {
        if (text.isBlank()) return Res.error("مفيش نص في الأمر.")

        val root = rootInActiveWindow ?: return Res.error("مش قادر أقرا الشاشة الحالية.")
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var guard = 0
        while (queue.isNotEmpty() && guard < 400) {
            guard++
            val node = queue.removeFirst()
            val label = node.text?.toString() ?: node.contentDescription?.toString()
            if (label != null && label.contains(text, ignoreCase = true)) {
                val ok = node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                return if (ok) Res.done("ضغطت «$label»") else Res.error("لقيت «$label» بس الضغط مش متاح.")
            }
            for (i in 0 until node.childCount) {
                node.getChild(i)?.let { queue.add(it) }
            }
        }
        return Res.error("مفيش عنصر مكتوب عليه «$text» في الشاشة الحالية.")
    }

    private fun typeText(text: String): Res {
        if (text.isBlank()) return Res.error("مفيش نص في الأمر.")

        val root = rootInActiveWindow ?: return Res.error("مش قادر أقرا الشاشة الحالية.")
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            ?: return Res.error("مفيش خانة مكتوبة فيها حاليًا — لازم تتفتح الخانة الأول.")

        val args = Bundle()
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        val ok = focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        return if (ok) Res.done("كتبت النص في الخانة المفتوحة") else Res.error("الخانة مش بتقبل الكتابة.")
    }

    private fun goBack(): Res {
        val ok = performGlobalAction(GLOBAL_ACTION_BACK)
        return if (ok) Res.done("رجعت خطوة") else Res.error("الرجوع مش متاح دلوقتي")
    }

    /* تطبيقات المراسلة: قراءة الشاشة مقفولة عليها دائمًا. */
    private val privateApps = setOf(
        "com.whatsapp", "com.whatsapp.w4b", "com.google.android.apps.messaging",
        "com.android.mms", "com.samsung.android.messaging", "org.telegram.messenger",
        "com.facebook.orca", "com.instagram.android", "com.viber.voip", "com.discord",
        "com.google.android.gm", "com.microsoft.office.outlook", "com.snapchat.android",
        "com.twitter.android", "com.facebook.katana"
    )

    private fun readScreen(): Res {
        val root = rootInActiveWindow ?: return Res.error("مش قادر أقرا الشاشة الحالية.")

        val pkg = root.packageName?.toString() ?: ""
        if (privateApps.contains(pkg)) {
            return Res.rejected("مرفوض: قراءة الشاشة متقفلة على تطبيقات الرسائل والخاص")
        }

        val texts = mutableListOf<String>()
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var guard = 0
        while (queue.isNotEmpty() && guard < 400) {
            guard++
            val node = queue.removeFirst()
            val label = node.text?.toString()?.trim()
            if (!label.isNullOrEmpty() && texts.size < 60 && !texts.contains(label)) {
                texts.add(label)
            }
            for (i in 0 until node.childCount) {
                node.getChild(i)?.let { queue.add(it) }
            }
        }
        return if (texts.isEmpty()) Res.done("الشاشة مفيهاش نص مقروء.")
        else Res.done("نص الشاشة:\n" + texts.joinToString("\n"))
    }

    companion object {
        var instance: AgentAccessibilityService? = null
            private set
    }
}
