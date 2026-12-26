package com.youssef.javaapp;

import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.appcompat.app.AppCompatActivity;

/**
 * تطبيق أندرويد أصلي بلغة Java، والواجهة HTML/JS جوه WebView.
 * الجسر بين الاتنين: window.Android.ping() بينده Java ويرجع نص.
 */
public class MainActivity extends AppCompatActivity {

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/index.html");
        setContentView(web);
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
