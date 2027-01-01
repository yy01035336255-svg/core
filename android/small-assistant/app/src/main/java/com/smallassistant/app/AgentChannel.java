package com.smallassistant.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.UUID;

/**
 * The line to the platform (the same worker the panel uses).
 *
 * The phone registers itself once, then asks for one command at a time and
 * reports the result back. No key in the app: the device id and its secret are
 * made on the phone and kept there.
 */
public final class AgentChannel {

    private static final String TAG = "SmallAssistant";
    public static final String BASE = "https://core.yy01035336255.workers.dev";

    private AgentChannel() {
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("assistant_channel", Context.MODE_PRIVATE);
    }

    public static String deviceId(Context c) {
        SharedPreferences p = prefs(c);
        String id = p.getString("device_id", "");
        if (id.isEmpty()) {
            id = UUID.randomUUID().toString().replace("-", "").substring(0, 24);
            p.edit().putString("device_id", id).apply();
        }
        return id;
    }

    private static String secret(Context c) {
        SharedPreferences p = prefs(c);
        String s = p.getString("secret", "");
        if (s.length() < 32) {
            byte[] raw = new byte[32];
            new SecureRandom().nextBytes(raw);
            StringBuilder sb = new StringBuilder();
            for (byte b : raw) {
                sb.append(String.format("%02x", b));
            }
            s = sb.toString();
            p.edit().putString("secret", s).apply();
        }
        return s;
    }

    public static boolean ready(Context c) {
        return true;
    }

    private static JSONObject call(Context c, String path, JSONObject body) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(BASE + path).openConnection();
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(15000);
        conn.setRequestMethod("POST");
        conn.setRequestProperty("Content-Type", "application/json");
        conn.setRequestProperty("x-device-id", deviceId(c));
        conn.setRequestProperty("x-device-secret", secret(c));
        conn.setDoOutput(true);
        OutputStream out = conn.getOutputStream();
        out.write(body.toString().getBytes(StandardCharsets.UTF_8));
        out.close();
        int code = conn.getResponseCode();
        InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
        StringBuilder sb = new StringBuilder();
        if (in != null) {
            byte[] buffer = new byte[4096];
            int read;
            while ((read = in.read(buffer)) > 0) {
                sb.append(new String(buffer, 0, read, StandardCharsets.UTF_8));
            }
            in.close();
        }
        if (code >= 400) {
            throw new IllegalStateException("http_" + code + "_" + sb);
        }
        return new JSONObject(sb.toString());
    }

    /** Registers once; a 409 means the device is already known, which is fine. */
    public static boolean register(Context c) {
        try {
            JSONObject body = new JSONObject();
            body.put("device_id", deviceId(c));
            body.put("secret", secret(c));
            body.put("label", android.os.Build.MODEL == null ? "android" : android.os.Build.MODEL);
            call(c, "/a11y/register", body);
            Log.i(TAG, "CHANNEL registered id=" + deviceId(c));
            return true;
        } catch (Exception e) {
            if (String.valueOf(e.getMessage()).contains("device_exists")
                    || String.valueOf(e.getMessage()).contains("http_409")) {
                Log.i(TAG, "CHANNEL registered id=" + deviceId(c) + " (already)");
                return true;
            }
            Log.i(TAG, "CHANNEL register failed " + e.getMessage());
            return false;
        }
    }

    /** One command or null. */
    public static JSONObject poll(Context c, boolean loud) {
        try {
            JSONObject body = new JSONObject();
            JSONObject reply = call(c, "/a11y/poll", body);
            if (loud) {
                Log.i(TAG, "CHANNEL poll ok");
            }
            return reply.optJSONObject("command");
        } catch (Exception e) {
            Log.i(TAG, "CHANNEL poll failed " + e.getMessage());
            return null;
        }
    }

    public static void report(Context c, String commandId, boolean ok, String text) {
        try {
            JSONObject body = new JSONObject();
            body.put("command_id", commandId);
            body.put("status", ok ? "done" : "error");
            JSONObject result = new JSONObject();
            result.put("ok", ok);
            result.put("text", text == null ? "" : text);
            result.put("note", ok ? "done" : "error");
            body.put("result", result);
            call(c, "/a11y/report", body);
            Log.i(TAG, "CHANNEL report ok id=" + commandId + " ok=" + ok);
        } catch (Exception e) {
            Log.i(TAG, "CHANNEL report failed " + e.getMessage());
        }
    }
}
