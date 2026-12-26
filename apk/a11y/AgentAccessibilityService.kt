package com.youssef.a11y

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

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

    override fun onServiceConnected() {
        instance = this
        AgentPrefs.log(this, "الخدمة", "اتصلت")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // مش بنقرا الأحداث — بننفّذ أوامر بس عند الطلب.
    }

    override fun onInterrupt() {
        AgentPrefs.log(this, "الخدمة", "اتقاطعت")
    }

    override fun onDestroy() {
        instance = null
        AgentPrefs.log(this, "الخدمة", "اتقفلت")
        super.onDestroy()
    }

    fun runCommand(raw: String): String {
        val cmd = raw.trim()
        if (cmd.isEmpty()) return "اكتب أمر الأول."

        if (!AgentPrefs.isMasterOn(this)) {
            val msg = "مرفوض: المفتاح الرئيسي مقفول"
            AgentPrefs.log(this, cmd, msg)
            return msg
        }

        val result = try {
            when {
                cmd.startsWith("افتح ") -> openApp(cmd.removePrefix("افتح ").trim())
                cmd.startsWith("اضغط ") -> clickByText(cmd.removePrefix("اضغط ").trim())
                cmd.startsWith("اكتب ") -> typeText(cmd.removePrefix("اكتب ").trim())
                cmd == "رجوع" -> goBack()
                cmd.startsWith("اقرا") || cmd.startsWith("اقرأ") -> readScreen()
                else -> "أمر غير معروف. الأوامر: افتح … · اضغط … · اكتب … · رجوع · اقرا الشاشة"
            }
        } catch (e: Exception) {
            "خطأ: " + (e.message ?: "غير معروف")
        }

        AgentPrefs.log(this, cmd, result)
        return result
    }

    private fun denied(cap: String): String? {
        if (AgentPrefs.isCapOn(this, cap)) return null
        return "مرفوض: قدرة «" + AgentPrefs.capLabel(cap) + "» مقفولة في الإعدادات"
    }

    private fun openApp(name: String): String {
        denied(AgentPrefs.CAP_OPEN)?.let { return it }
        if (name.isBlank()) return "اكتب اسم التطبيق بعد «افتح»."

        val pm = packageManager
        val apps = pm.getInstalledApplications(0)
        val target = apps.firstOrNull { app ->
            val label = pm.getApplicationLabel(app).toString()
            label.contains(name, ignoreCase = true)
        } ?: return "مفيش تطبيق بالاسم ده على الجهاز."

        val intent = pm.getLaunchIntentForPackage(target.packageName)
            ?: return "التطبيق «" + pm.getApplicationLabel(target) + "» مش بيفتح من هنا."
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
        return "فتحت «" + pm.getApplicationLabel(target) + "»"
    }

    private fun clickByText(text: String): String {
        denied(AgentPrefs.CAP_CLICK)?.let { return it }
        if (text.isBlank()) return "اكتب نص العنصر بعد «اضغط»."

        val root = rootInActiveWindow ?: return "مش قادر أقرا الشاشة الحالية."
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var guard = 0
        while (queue.isNotEmpty() && guard < 400) {
            guard++
            val node = queue.removeFirst()
            val label = node.text?.toString() ?: node.contentDescription?.toString()
            if (label != null && label.contains(text, ignoreCase = true)) {
                val ok = node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                return if (ok) "ضغطت «$label»" else "لقيت «$label» بس الضغط مش متاح."
            }
            for (i in 0 until node.childCount) {
                node.getChild(i)?.let { queue.add(it) }
            }
        }
        return "مفيش عنصر مكتوب عليه «$text» في الشاشة الحالية."
    }

    private fun typeText(text: String): String {
        denied(AgentPrefs.CAP_TYPE)?.let { return it }
        if (text.isBlank()) return "اكتب النص بعد «اكتب»."

        val root = rootInActiveWindow ?: return "مش قادر أقرا الشاشة الحالية."
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            ?: return "مفيش خانة مكتوبة فيها حاليًا — اضغط على الخانة الأول."

        val args = Bundle()
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        val ok = focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        return if (ok) "كتبت النص في الخانة المفتوحة" else "الخانة مش بتقبل الكتابة."
    }

    private fun goBack(): String {
        denied(AgentPrefs.CAP_BACK)?.let { return it }
        val ok = performGlobalAction(GLOBAL_ACTION_BACK)
        return if (ok) "رجعت خطوة" else "الرجوع مش متاح دلوقتي"
    }

    private fun readScreen(): String {
        denied(AgentPrefs.CAP_READ)?.let { return it }
        val root = rootInActiveWindow ?: return "مش قادر أقرا الشاشة الحالية."

        val texts = mutableListOf<String>()
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var guard = 0
        while (queue.isNotEmpty() && guard < 400) {
            guard++
            val node = queue.removeFirst()
            val label = node.text?.toString()?.trim()
            if (!label.isNullOrEmpty() && texts.size < 40 && !texts.contains(label)) {
                texts.add(label)
            }
            for (i in 0 until node.childCount) {
                node.getChild(i)?.let { queue.add(it) }
            }
        }
        return if (texts.isEmpty()) "الشاشة مفيهاش نص مقروء." else "نص الشاشة:\n" + texts.joinToString("\n")
    }

    companion object {
        var instance: AgentAccessibilityService? = null
            private set
    }
}
