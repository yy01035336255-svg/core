package com.youssef.ohda

import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity

/**
 * عُهدة — إيصال تسليم متبادل بين جهازين، بدون نت.
 * المفتاح الرئيسي لازم يكون مفتوح لأي عملية.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var listBox: LinearLayout
    private lateinit var statusText: TextView
    private lateinit var master: Switch

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
        refresh()
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun buildUi(): ScrollView {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B3B36"))
            setPadding(40, 48, 40, 48)
        }

        root.addView(TextView(this).apply {
            text = "عُهدة"
            setTextColor(Color.WHITE)
            textSize = 26f
            gravity = Gravity.CENTER
        })
        root.addView(TextView(this).apply {
            text = "إيصال تسليم بتوقيع الطرفين — من غير نت"
            setTextColor(Color.parseColor("#A7F3D0"))
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, 6, 0, 20)
        })

        master = Switch(this).apply {
            text = "المفتاح الرئيسي"
            isChecked = CustodyStore.isMasterOn(this@MainActivity)
            setTextColor(Color.WHITE)
            setOnCheckedChangeListener { _, on -> CustodyStore.setMaster(this@MainActivity, on); refresh() }
        }
        root.addView(master)

        statusText = TextView(this).apply {
            setTextColor(Color.parseColor("#FDE68A"))
            textSize = 12f
            setPadding(0, 8, 0, 12)
        }
        root.addView(statusText)

        root.addView(Button(this).apply {
            text = "عهدة جديدة (تبادل كودين)"
            setBackgroundColor(Color.parseColor("#14B8A6"))
            setTextColor(Color.parseColor("#052E2B"))
            textSize = 15f
            setOnClickListener { startNew() }
        })

        root.addView(TextView(this).apply {
            text = "السجل"
            setTextColor(Color.parseColor("#5EEAD4"))
            textSize = 14f
            setPadding(0, 24, 0, 8)
        })

        listBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(listBox)

        return ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0B3B36"))
            isFillViewport = true
            addView(root)
        }
    }

    private fun refresh() {
        val on = CustodyStore.isMasterOn(this)
        statusText.text = if (on) "المفتاح مفتوح — تقدر تعمل عُهد" else "المفتاح مقفول — افتحه عشان تعمل عهدة"
        listBox.removeAllViews()
        val records = CustodyStore.load(this)
        if (records.isEmpty()) {
            listBox.addView(TextView(this).apply {
                text = "مفيش عُهد لسه."
                setTextColor(Color.parseColor("#94A3B8"))
                textSize = 12f
            })
            return
        }
        records.forEach { r ->
            listBox.addView(TextView(this).apply {
                text = "• ${r.item} — ${r.price}\n  بصمة: ${r.fingerprint}  ·  ${r.mineCode}-${r.theirCode}"
                setTextColor(Color.parseColor("#E2E8F0"))
                textSize = 12f
                typeface = Typeface.MONOSPACE
                setPadding(0, 6, 0, 6)
                setOnClickListener { showRecord(r) }
            })
        }
    }

    private fun showRecord(r: Custody) {
        AlertDialog.Builder(this)
            .setTitle(r.item)
            .setMessage(r.summary())
            .setPositiveButton("مشاركة") { _, _ ->
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, r.summary())
                }
                startActivity(Intent.createChooser(send, "ابعت الإيصال"))
            }
            .setNegativeButton("قفل", null)
            .show()
    }

    private fun startNew() {
        if (!CustodyStore.isMasterOn(this)) {
            toastDialog("المفتاح مقفول", "افتح المفتاح الرئيسي الأول عشان تعمل عهدة.")
            return
        }

        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 0)
        }
        fun field(hint: String, numeric: Boolean = false): EditText {
            val e = EditText(this).apply {
                this.hint = hint
                inputType = if (numeric) InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                else InputType.TYPE_CLASS_TEXT
            }
            form.addView(e)
            return e
        }

        val item = field("الصنف (مثال: موبايل سامسونج A12)")
        val price = field("السعر المتفق عليه", numeric = true)
        val days = field("مدة الاستلام بالأيام", numeric = true)
        val penalty = field("شرط الغرامة (مثال: 10% لو اتأخر)")

        AlertDialog.Builder(this)
            .setTitle("عهدة جديدة")
            .setView(form)
            .setPositiveButton("التالي") { _, _ ->
                val name = item.text.toString().trim()
                if (name.isBlank()) {
                    toastDialog("ناقص", "اكتب اسم الصنف.")
                    return@setPositiveButton
                }
                val draft = "$name|${price.text}|${days.text}|${penalty.text}|${System.currentTimeMillis()}"
                val myCode = CustodyStore.code(draft + CustodyStore.deviceSecret(this))
                askTheirCode(name, price.text.toString(), days.text.toString(), penalty.text.toString(), myCode)
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun askTheirCode(item: String, price: String, days: String, penalty: String, myCode: String) {
        val input = EditText(this).apply {
            hint = "الكود اللي على جهاز الطرف التاني"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 0)
            addView(TextView(context).apply {
                text = "الكود بتاعك: $myCode\n\nقول الكود ده للطرف التاني، وخد منه الكوده واكتبه تحت."
                textSize = 14f
                setTextColor(Color.parseColor("#0F172A"))
                typeface = Typeface.MONOSPACE
                setPadding(0, 0, 0, 20)
            })
            addView(input)
        }

        AlertDialog.Builder(this)
            .setTitle("تبادل الكودين")
            .setView(box)
            .setPositiveButton("توقيع وتخزين") { _, _ ->
                val their = input.text.toString().trim().uppercase()
                if (their.length != 6) {
                    toastDialog("الكود غلط", "الكود ٦ حروف. راجع الطرف التاني.")
                    return@setPositiveButton
                }
                val stamp = System.currentTimeMillis()
                val fp = CustodyStore.fingerprint("$item|$price|$days|$penalty|$myCode|$their|$stamp")
                CustodyStore.add(
                    this,
                    Custody(item, price, days, penalty, myCode, their, stamp, fp)
                )
                refresh()
                toastDialog("تم", "الإيصال اتقفل بتوقيعين.\nالبصمة: $fp")
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun toastDialog(title: String, message: String) {
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("تمام", null).show()
    }
}
