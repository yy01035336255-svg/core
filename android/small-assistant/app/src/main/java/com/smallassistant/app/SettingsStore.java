package com.smallassistant.app;

import android.content.Context;
import android.content.SharedPreferences;

/** Local settings. The API key is entered by the user in the app and never ships in the code. */
public class SettingsStore {

    private static final String FILE = "assistant_settings";
    private static final String KEY_API = "api_key";
    private static final String KEY_ENDPOINT = "endpoint";
    private static final String KEY_MODEL = "model";
    private static final String KEY_LENS = "camera_lens";
    private static final String KEY_WAKE = "wake_word";
    private static final String KEY_LISTEN = "listening_enabled";

    public static final String DEFAULT_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
    public static final String DEFAULT_MODEL = "openrouter/auto";
    public static final String DEFAULT_WAKE_WORD = "يا مساعد";

    private final SharedPreferences prefs;

    public SettingsStore(Context context) {
        this.prefs = context.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    public String getApiKey() {
        return prefs.getString(KEY_API, "");
    }

    public void setApiKey(String value) {
        prefs.edit().putString(KEY_API, value == null ? "" : value.trim()).apply();
    }

    public boolean hasKey() {
        return !getApiKey().isEmpty();
    }

    public String getEndpoint() {
        String v = prefs.getString(KEY_ENDPOINT, "");
        return v == null || v.isEmpty() ? DEFAULT_ENDPOINT : v;
    }

    public void setEndpoint(String value) {
        prefs.edit().putString(KEY_ENDPOINT, value == null ? "" : value.trim()).apply();
    }

    public String getModel() {
        String v = prefs.getString(KEY_MODEL, "");
        return v == null || v.isEmpty() ? DEFAULT_MODEL : v;
    }

    public void setModel(String value) {
        prefs.edit().putString(KEY_MODEL, value == null ? "" : value.trim()).apply();
    }

    public boolean isFrontCamera() {
        return "front".equals(prefs.getString(KEY_LENS, "back"));
    }

    public void setFrontCamera(boolean front) {
        prefs.edit().putString(KEY_LENS, front ? "front" : "back").apply();
    }

    public String getWakeWord() {
        String v = prefs.getString(KEY_WAKE, "");
        return v == null || v.trim().isEmpty() ? DEFAULT_WAKE_WORD : v.trim();
    }

    public void setWakeWord(String value) {
        prefs.edit().putString(KEY_WAKE, value == null ? "" : value.trim()).apply();
    }

    public boolean isListeningEnabled() {
        return prefs.getBoolean(KEY_LISTEN, true);
    }

    public void setListeningEnabled(boolean enabled) {
        prefs.edit().putBoolean(KEY_LISTEN, enabled).apply();
    }
}
