package com.youssef.javaapp;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * تطبيق أندرويد أصلي بلغة Java، والواجهة HTML/JS جوه WebView.
 * الجسر بين الاتنين: window.Android.ping() بينده Java ويرجع نص.
 *
 * قاعدة أمان: الجسر (addJavascriptInterface) مكشوف لملفات التطبيق بس.
 * أي رابط خارجي (http/https/أي scheme تاني) بيتفتح في المتصفح بره الـWebView،
 * فمفيش صفحة من النت تقدر تنادي window.Android.
 */
public class MainActivity extends Activity {

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(true);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openOutside(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openOutside(Uri.parse(url));
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/index.html");
        setContentView(web);
    }

    /** بيرجّع true لو الرابط اتفتح بره (يعني الـWebView ميفتحوش). */
    private boolean openOutside(Uri uri) {
        if (uri == null) return true;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        // صفحات التطبيق نفسها بس اللي تفضل جوه الـWebView
        if ("file".equals(scheme) || "about".equals(scheme)) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // مفيش تطبيق يفتح الرابط — بنبلعه بدل ما نقع
        }
        return true;
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    public class Bridge {
        @JavascriptInterface
        public String ping() {
            return "رد من Java";
        }

        @JavascriptInterface
        public int sum(int a, int b) {
            return a + b;
        }
    }
}
