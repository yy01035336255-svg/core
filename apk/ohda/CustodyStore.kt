package com.youssef.ohda

import android.content.Context
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** سجل العُهد: تخزين محلي بالكامل — مفيش نت ولا سيرفر. */
object CustodyStore {

    private const val FILE = "ohda_store"
    private const val KEY_LIST = "records"
    private const val KEY_MASTER = "master"
    private const val KEY_DEVICE = "device_secret"

    fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun isMasterOn(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_MASTER, false)

    fun setMaster(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean(KEY_MASTER, on).apply()

    /** مفتاح الجهاز: بيتعمل أول مرة وبيفضل محلي. */
    fun deviceSecret(ctx: Context): String {
        val p = prefs(ctx)
        var s = p.getString(KEY_DEVICE, null)
        if (s.isNullOrBlank()) {
            val bytes = ByteArray(32)
            SecureRandom().nextBytes(bytes)
            s = bytes.joinToString("") { "%02x".format(it) }
            p.edit().putString(KEY_DEVICE, s).apply()
        }
        return s
    }

    fun hmac(ctx: Context, text: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(deviceSecret(ctx).toByteArray(), "HmacSHA256"))
        return mac.doFinal(text.toByteArray()).joinToString("") { "%02x".format(it) }.take(16)
    }

    fun fingerprint(text: String): String {
        val md = MessageDigest.getInstance("SHA-256")
        return md.digest(text.toByteArray()).joinToString("") { "%02x".format(it) }.take(16)
    }

    fun code(seed: String): String {
        val alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        val h = fingerprint(seed)
        val sb = StringBuilder()
        for (i in 0 until 6) {
            val v = Integer.parseInt(h.substring(i * 2, i * 2 + 2), 16)
            sb.append(alphabet[v % alphabet.length])
        }
        return sb.toString()
    }

    fun load(ctx: Context): MutableList<Custody> {
        val raw = prefs(ctx).getString(KEY_LIST, "") ?: ""
        if (raw.isBlank()) return mutableListOf()
        return raw.split("\u001e").filter { it.isNotBlank() }.mapNotNull { Custody.decode(it) }.toMutableList()
    }

    fun save(ctx: Context, list: List<Custody>) {
        prefs(ctx).edit().putString(KEY_LIST, list.joinToString("\u001e") { it.encode() }).apply()
    }

    fun add(ctx: Context, custody: Custody) {
        val list = load(ctx)
        list.add(0, custody)
        save(ctx, list.take(200))
    }
}

data class Custody(
    val item: String,
    val price: String,
    val dueDays: String,
    val penalty: String,
    val mineCode: String,
    val theirCode: String,
    val stamp: Long,
    val fingerprint: String
) {
    fun encode(): String = listOf(item, price, dueDays, penalty, mineCode, theirCode, stamp.toString(), fingerprint)
        .joinToString("\u001f")

    fun summary(): String =
        "الصنف: $item\nالسعر المتفق عليه: $price\nمدة الاستلام: $dueDays يوم\nشرط الغرامة: $penalty\n" +
        "بصمة الإيصال: $fingerprint\nالكود المشترك: $mineCode-$theirCode\nالوقت: ${java.util.Date(stamp)}"

    companion object {
        fun decode(s: String): Custody? {
            val p = s.split("\u001f")
            if (p.size < 8) return null
            return Custody(p[0], p[1], p[2], p[3], p[4], p[5], p[6].toLongOrNull() ?: 0L, p[7])
        }
    }
}
