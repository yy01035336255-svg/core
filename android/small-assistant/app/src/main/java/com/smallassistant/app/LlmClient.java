package com.smallassistant.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Optional deeper understanding. Uses whatever OpenAI-compatible endpoint and key
 * the user saved in the app settings. No key ships with the app.
 */
public final class LlmClient {

    public interface Callback {
        void onText(String text);

        void onError(String message);
    }

    private static final String SYSTEM_PROMPT =
            "أنت محرك أوامر لتطبيق أندرويد. حوّل أمر المستخدم إلى مصفوفة JSON فقط بدون أي شرح.\n"
                    + "كل عنصر: {\"action\":\"...\",\"arg\":\"...\"}.\n"
                    + "الأكشنات المسموحة: open (arg اسم التطبيق)، click (arg نص العنصر)، type (arg النص)، "
                    + "back، home، scroll_down، scroll_up، photo (arg front أو back)، read، say (arg نص ترد بيه).\n"
                    + "لو الأمر مش واضح رجّع [{\"action\":\"say\",\"arg\":\"مش فاهم الأمر\"}].";

    private LlmClient() {
    }

    public static void ask(SettingsStore settings, String userPrompt, Callback callback) {
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                JSONObject body = new JSONObject();
                body.put("model", settings.getModel());
                body.put("temperature", 0.1);
                JSONArray messages = new JSONArray();
                messages.put(new JSONObject().put("role", "system").put("content", SYSTEM_PROMPT));
                messages.put(new JSONObject().put("role", "user").put("content", userPrompt));
                body.put("messages", messages);

                connection = (HttpURLConnection) new URL(settings.getEndpoint()).openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Authorization", "Bearer " + settings.getApiKey());
                connection.setDoOutput(true);
                OutputStream out = connection.getOutputStream();
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                out.flush();
                out.close();

                int code = connection.getResponseCode();
                InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
                String response = readAll(stream);
                if (code >= 400) {
                    callback.onError("المزود رفض الطلب (" + code + "). راجع المفتاح في الإعدادات.");
                    return;
                }
                JSONObject json = new JSONObject(response);
                String content = json.getJSONArray("choices")
                        .getJSONObject(0)
                        .getJSONObject("message")
                        .getString("content");
                callback.onText(content);
            } catch (Exception e) {
                callback.onError("مش قادر أوصل للمزود: " + e.getClass().getSimpleName());
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        }).start();
    }

    private static String readAll(InputStream stream) throws Exception {
        if (stream == null) {
            return "";
        }
        BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = reader.readLine()) != null) {
            sb.append(line).append('\n');
        }
        reader.close();
        return sb.toString();
    }
}
