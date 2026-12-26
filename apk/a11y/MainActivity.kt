package com.youssef.a11y

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * شاشة الإعدادات: المفتاح الرئيسي، القدرات المسموحة، أمر يدوي، السجل،
 * وزرار إيقاف فوري. الخدمة نفسها مش بتنفّذ أي حاجة والمفتاح مقفول.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var statusText: TextView
    private lateinit var master: Switch
    private lateinit var logView: TextView
    private lateinit var commandInput: EditText
    private lateinit var resultView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B3B36"))
            setPadding(40, 48, 40, 48)
        }

        root.addView(title("مساعد يوسف — إمكانية الوصول"))

        master = Switch(this).apply {
            text = "المفتاح الرئيسي (لازم يكون مفتوح)"
            isChecked = AgentPrefs.isMasterOn(this@MainActivity)
            setTextColor(Color.WHITE)
            setOnCheckedChangeListener { _, on ->
                AgentPrefs.setMaster(this@MainActivity, on)
                refresh()
            }
        }
        root.addView(master)

        statusText = TextView(this).apply {
            setTextColor(Color.parseColor("#A7F3D0"))
            textSize = 13f
            setPadding(0, 12, 0, 12)
        }
        root.addView(statusText)

        root.addView(Button(this).apply {
            text = "افتح إعدادات إمكانية الوصول"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        })

        root.addView(sectionLabel("القدرات المسموحة"))

        AgentPrefs.ALL_CAPS.forEach { cap ->
            root.addView(CheckBox(this).apply {
                text = AgentPrefs.capLabel(cap)
                setTextColor(Color.WHITE)
                isChecked = AgentPrefs.isCapOn(this@MainActivity, cap)
                setOnCheckedChangeListener { _, on -> AgentPrefs.setCap(this@MainActivity, cap, on) }
            })
        }

        root.addView(sectionLabel("أمر يدوي"))

        commandInput = EditText(this).apply {
            hint = "مثال: افتح الإعدادات"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.parseColor("#94A3B8"))
            inputType = InputType.TYPE_CLASS_TEXT
        }
        root.addView(commandInput)

        root.addView(Button(this).apply {
            text = "نفّذ"
            setOnClickListener { runManual() }
        })

        resultView = TextView(this).apply {
            setTextColor(Color.parseColor("#FDE68A"))
            textSize = 13f
            setPadding(0, 10, 0, 16)
        }
        root.addView(resultView)

        root.addView(Button(this).apply {
            text = "إيقاف فوري (يقفل المفتاح)"
            setBackgroundColor(Color.parseColor("#B91C1C"))
            setOnClickListener {
                AgentPrefs.setMaster(this@MainActivity, false)
                master.isChecked = false
                AgentPrefs.log(this@MainActivity, "إيقاف فوري", "المفتاح اتقفل")
                refresh()
            }
        })

        root.addView(sectionLabel("السجل (آخر ٢٠٠ أمر)"))

        logView = TextView(this).apply {
            setTextColor(Color.parseColor("#E2E8F0"))
            textSize = 11f
            typeface = android.graphics.Typeface.MONOSPACE
        }
        root.addView(logView)

        root.addView(Button(this).apply {
            text = "امسح السجل"
            setOnClickListener {
                AgentPrefs.clearLog(this@MainActivity)
                refresh()
            }
        })

        setContentView(ScrollView(this).apply { addView(root) })
        refresh()
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun runManual() {
        val cmd = commandInput.text.toString().trim()
        if (cmd.isEmpty()) {
            resultView.text = "اكتب أمر الأول."
            return
        }
        val service = AgentAccessibilityService.instance
        if (service == null) {
            resultView.text = "الخدمة مش متصلة. فعّل «مساعد يوسف» من إعدادات إمكانية الوصول."
            AgentPrefs.log(this, cmd, "الخدمة مش متصلة")
            refresh()
            return
        }
        resultView.text = service.runCommand(cmd)
        refresh()
    }

    private fun refresh() {
        val connected = AgentAccessibilityService.instance != null
        statusText.text = if (connected) "الخدمة متصلة ✓" else "الخدمة مش متصلة — فعّلها من الإعدادات"
        master.isChecked = AgentPrefs.isMasterOn(this)
        val lines = AgentPrefs.readLog(this)
        logView.text = if (lines.isEmpty()) "—" else lines.take(30).joinToString("\n")
    }

    private fun title(text: String): TextView = TextView(this).apply {
        this.text = text
        setTextColor(Color.WHITE)
        textSize = 20f
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, 20)
    }

    private fun sectionLabel(text: String): TextView = TextView(this).apply {
        this.text = text
        setTextColor(Color.parseColor("#5EEAD4"))
        textSize = 14f
        setPadding(0, 24, 0, 8)
    }
}
