package eg.daman.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * ضمان — جواز الجهاز
 *
 * قشرة أندرويد رقيقة حول واجهة HTML/JS محلية (assets/www).
 * مفيش إنترنت ولا أي صلاحية: كل حاجة من ملفات التطبيق، والبيانات في localStorage.
 *
 * الجسر الوحيد المكشوف للواجهة اسمه AndroidBridge وفيه 4 دوال بس
 * (مشاركة نص، فتح لينك برّه، معلومات الجهاز، رسالة قصيرة).
 * أي لينك خارجي بيتفتح في تطبيق تاني، فمفيش صفحة من النت تقدر تنادي الجسر.
 */
public class MainActivity extends Activity {

    private static final int FILE_REQ = 4211;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        if (Build.VERSION.SDK_INT >= 26) {
            s.setSafeBrowsingEnabled(false);
        }
        web.setBackgroundColor(0xFFFFFFFF);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return openExternal(req.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openExternal(Uri.parse(url));
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                Intent chooser = Intent.createChooser(pick, "اختار صورة كود الضمان");
                try {
                    startActivityForResult(chooser, FILE_REQ);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
            }
        });

        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");
    }

    /** بيرجّع true لو اللينك اتفتح برّه التطبيق. ملفات التطبيق نفسها بتفضل جوه. */
    private boolean openExternal(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        if (scheme.equals("file")) return false;
        if (!scheme.equals("http") && !scheme.equals("https")
                && !scheme.equals("tel") && !scheme.equals("mailto")
                && !scheme.equals("whatsapp") && !scheme.equals("sms")) {
            return true;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            toast("مفيش تطبيق يفتح اللينك ده");
        }
        return true;
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILE_REQ) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                Uri one = data.getData();
                if (one != null) {
                    out = new Uri[]{one};
                } else if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    out = new Uri[n];
                    for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                }
            }
            if (fileCallback != null) fileCallback.onReceiveValue(out);
            fileCallback = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    /** زر الرجوع: يقفل الشيت المفتوح الأول، وبعدين يخرج. */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript(
                "(function(){try{return window.__damanBack?window.__damanBack():0}catch(e){return 0}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || !value.contains("1")) {
                            finish();
                        }
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("AndroidBridge");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** الجسر: 4 دوال بس، وكلها آمنة على بيانات محلية. */
    private class Bridge {

        @JavascriptInterface
        public void shareText(String text) {
            if (text == null) return;
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, text);
            try {
                startActivity(Intent.createChooser(send, "مشاركة الضمان"));
            } catch (ActivityNotFoundException e) {
                toast("مفيش تطبيق للمشاركة");
            }
        }

        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null) return;
            openExternal(Uri.parse(url));
        }

        @JavascriptInterface
        public void shortToast(String msg) {
            if (msg != null) toast(msg);
        }

        @JavascriptInterface
        public String getDeviceInfo() {
            String webview = "";
            String[] pkgs = new String[]{"com.google.android.webview", "com.android.webview"};
            for (String p : pkgs) {
                try {
                    PackageInfo info = getPackageManager().getPackageInfo(p, 0);
                    webview = info.versionName == null ? "" : info.versionName;
                    break;
                } catch (Exception ignored) {
                }
            }
            String abi = "";
            if (Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0) {
                abi = Build.SUPPORTED_ABIS[0];
            }
            return "{"
                    + "\"android\":" + q("Android " + Build.VERSION.RELEASE) + ","
                    + "\"sdk\":" + q(String.valueOf(Build.VERSION.SDK_INT)) + ","
                    + "\"model\":" + q(Build.MANUFACTURER + " " + Build.MODEL) + ","
                    + "\"abi\":" + q(abi) + ","
                    + "\"webview\":" + q(webview) + ","
                    + "\"app\":" + q("1.2")
                    + "}";
        }

        private String q(String v) {
            if (v == null) return "\"\"";
            StringBuilder b = new StringBuilder("\"");
            for (int i = 0; i < v.length(); i++) {
                char c = v.charAt(i);
                if (c == '"' || c == '\\') b.append('\\').append(c);
                else if (c < 0x20) b.append(' ');
                else b.append(c);
            }
            return b.append('"').toString();
        }
    }
}
