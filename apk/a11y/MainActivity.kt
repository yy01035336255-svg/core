package com.youssef.a11y

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

/**
 * شاشة واحدة بسيطة:
 *  ١) زرار كبير «شغّل الوصولية» بيفتح شاشة إعدادات الوصولية بتاعة النظام على طول.
 *  ٢) الشاشة بتعرف لوحدها إذا كانت الخدمة شغالة، وبتعلّم ✓ أول ما ترجع من الإعدادات.
 *  ٣) المفتاح الرئيسي والقدرات.
 *
 * مفيش أي كتابة ولا توكنز: معرّف الجهاز بيتولّد لوحده والقناة بتشتغل من أول تشغيل.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var statusView: TextView
    private lateinit var hintView: TextView
    private lateinit var master: Switch
    private lateinit var logView: TextView

    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() {
            refreshStatus()
            handler.postDelayed(this, 1500)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B3B36"))
            setPadding(48, 64, 48, 48)
        }

        root.addView(TextView(this).apply {
            text = "مساعد يوسف"
            setTextColor(Color.WHITE)
            textSize = 26f
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 8)
        })

        root.addView(TextView(this).apply {
            text = "محتاج تفعيل واحد بس"
            setTextColor(Color.parseColor("#5EEAD4"))
            textSize = 14f
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 32)
        })

        statusView = TextView(this).apply {
            setTextColor(Color.parseColor("#FDE68A"))
            textSize = 18f
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 6)
        }
        root.addView(statusView)

        hintView = TextView(this).apply {
            setTextColor(Color.parseColor("#94A3B8"))
            textSize = 12f
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 28)
        }
        root.addView(hintView)

        /* الزرار الكبير */
        root.addView(Button(this).apply {
            text = "شغّل الوصولية"
            textSize = 20f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#0F766E"))
            setPadding(0, 36, 0, 36)
            setOnClickListener {
                try {
                    startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                    Toast.makeText(
                        this@MainActivity,
                        "اختار «مساعد يوسف» وفعّله، وبعدين ارجع",
                        Toast.LENGTH_LONG
                    ).show()
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "مش قادر أفتح الإعدادات", Toast.LENGTH_SHORT).show()
                }
            }
        })

        root.addView(Button(this).apply {
            text = "افتح إعدادات التطبيق"
            setTextColor(Color.parseColor("#A7F3D0"))
            setBackgroundColor(Color.parseColor("#134E4A"))
            setOnClickListener {
                try {
                    startActivity(
                        Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + packageName)
                        )
                    )
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "مش قادر أفتح الإعدادات", Toast.LENGTH_SHORT).show()
                }
            }
        })

        /* المفتاح الرئيسي */
        master = Switch(this).apply {
            text = "المفتاح الرئيسي (لازم يكون مفتوح)"
            isChecked = AgentPrefs.isMasterOn(this@MainActivity)
            setTextColor(Color.WHITE)
            textSize = 16f
            setPadding(0, 40, 0, 0)
            setOnCheckedChangeListener { _, on ->
                AgentPrefs.setMaster(this@MainActivity, on)
                refreshLog()
            }
        }
        root.addView(master)

        root.addView(TextView(this).apply {
            text = "المفتاح مقفول = أي أمر بيترفض وبيتسجل. افتحه بس لما تكون عايز المساعد ينفّذ."
            setTextColor(Color.parseColor("#94A3B8"))
            textSize = 11f
            setPadding(0, 4, 0, 16)
        })

        /* القدرات */
        root.addView(sectionLabel("القدرات المسموحة"))

        AgentPrefs.ALL_CAPS.forEach { cap ->
            root.addView(CheckBox(this).apply {
                text = AgentPrefs.capLabel(cap)
                setTextColor(Color.WHITE)
                isChecked = AgentPrefs.isCapOn(this@MainActivity, cap)
                setOnCheckedChangeListener { _, on -> AgentPrefs.setCap(this@MainActivity, cap, on) }
            })
        }

        /* السجل */
        root.addView(sectionLabel("السجل"))

        logView = TextView(this).apply {
            setTextColor(Color.parseColor("#E2E8F0"))
            textSize = 10f
            typeface = android.graphics.Typeface.MONOSPACE
        }
        root.addView(logView)

        setContentView(ScrollView(this).apply { addView(root) })
        refreshStatus()
        refreshLog()
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
        refreshLog()
        handler.post(ticker)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(ticker)
    }

    /** الخدمة مفعّلة في إعدادات النظام؟ (بيشتغل حتى لو التطبيق لسه فاتح) */
    private fun isServiceEnabled(): Boolean {
        val enabled = try {
            Settings.Secure.getString(
                contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            )
        } catch (e: Exception) {
            null
        } ?: return false
        return enabled.split(':').any { it.contains(packageName) }
    }

    private fun refreshStatus() {
        val enabled = isServiceEnabled()
        val connected = AgentAccessibilityService.instance != null
        when {
            enabled && connected -> {
                statusView.text = "الخدمة شغالة ✓"
                statusView.setTextColor(Color.parseColor("#6EE7B7"))
                hintView.text = "تمام — مفيش حاجة تانية"
            }
            enabled -> {
                statusView.text = "مفعّلة — بتربط…"
                statusView.setTextColor(Color.parseColor("#FDE68A"))
                hintView.text = "استنى ثانية"
            }
            else -> {
                statusView.text = "الخدمة مش شغالة"
                statusView.setTextColor(Color.parseColor("#FCA5A5"))
                hintView.text = "دوس الزرار اللي تحت وفعّل «مساعد يوسف»"
            }
        }
        master.isChecked = AgentPrefs.isMasterOn(this)
    }

    private fun refreshLog() {
        val lines = AgentPrefs.readLog(this)
        logView.text = if (lines.isEmpty()) "—" else lines.take(15).joinToString("\n")
    }

    private fun sectionLabel(text: String): TextView = TextView(this).apply {
        this.text = text
        setTextColor(Color.parseColor("#5EEAD4"))
        textSize = 14f
        setPadding(0, 24, 0, 8)
    }
}
