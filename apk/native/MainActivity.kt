package com.youssef.nativeapp

import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * تطبيق أندرويد أصلي بلغة Kotlin، والواجهة HTML/JS جوه WebView.
 * الجسر بين الاتنين: window.Android.ping() بينده Kotlin ويرجع نص.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = WebViewClient()
        web.addJavascriptInterface(Bridge(), "Android")
        web.loadUrl("file:///android_asset/index.html")
        setContentView(web)
    }

    inner class Bridge {
        @JavascriptInterface
        fun ping(): String = "رد من Kotlin"

        @JavascriptInterface
        fun sum(a: Int, b: Int): Int = a + b
    }
}
