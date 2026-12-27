package com.youssef.nativeapp

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * تطبيق أندرويد أصلي بلغة Kotlin، والواجهة HTML/JS جوه WebView.
 * الجسر بين الاتنين: window.Android.ping() بينده Kotlin ويرجع نص.
 *
 * قاعدة أمان: الجسر (addJavascriptInterface) مكشوف لملفات التطبيق بس.
 * أي رابط خارجي بيتفتح في المتصفح بره الـWebView، فمفيش صفحة من النت
 * تقدر تنادي window.Android.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = true
        web.settings.allowContentAccess = false
        web.settings.allowFileAccessFromFileURLs = false
        web.settings.allowUniversalAccessFromFileURLs = false
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                return openOutside(request.url)
            }

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                return openOutside(Uri.parse(url))
            }
        }
        web.addJavascriptInterface(Bridge(), "Android")
        web.loadUrl("file:///android_asset/index.html")
        setContentView(web)
    }

    /** true = الرابط اتفتح بره، يعني الـWebView ميفتحوش. */
    private fun openOutside(uri: Uri?): Boolean {
        if (uri == null) return true
        val scheme = (uri.scheme ?: "").lowercase()
        // صفحات التطبيق نفسها بس اللي تفضل جوه الـWebView
        if (scheme == "file" || scheme == "about") return false
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (ignored: Exception) {
            // مفيش تطبيق يفتح الرابط
        }
        return true
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (this::web.isInitialized && web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    inner class Bridge {
        @JavascriptInterface
        fun ping(): String = "رد من Kotlin"

        @JavascriptInterface
        fun sum(a: Int, b: Int): Int = a + b
    }
}
