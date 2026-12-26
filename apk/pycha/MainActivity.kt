package com.youssef.pycha

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform

/**
 * تطبيق أندرويد أصلي (Kotlin) بمنطق بايثون جواه عبر Chaquopy.
 * Kotlin بينده دالة بايثون حقيقية ويعرض نتيجتها.
 */
class MainActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (!Python.isStarted()) {
            Python.start(AndroidPlatform(this))
        }

        val py = Python.getInstance()
        val module = py.getModule("main")
        val greeting = module.callAttr("greet").toString()
        val total = module.callAttr("add", 17, 25).toString()

        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0B3B36"))
            setPadding(48, 48, 48, 48)
        }

        box.addView(TextView(this).apply {
            text = greeting
            textSize = 22f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        })

        box.addView(TextView(this).apply {
            text = "17 + 25 = $total"
            textSize = 18f
            setTextColor(Color.parseColor("#A7F3D0"))
            gravity = Gravity.CENTER
            setPadding(0, 32, 0, 0)
        })

        box.addView(TextView(this).apply {
            text = "Kotlin + Python"
            textSize = 14f
            setTextColor(Color.parseColor("#94A3B8"))
            gravity = Gravity.CENTER
            setPadding(0, 40, 0, 0)
        })

        setContentView(box)
    }
}
