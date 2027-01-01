package com.smallassistant.app;

import java.util.ArrayList;
import java.util.List;

/**
 * Arabic <-> English UI words, and Arabic app names -> the package they mean.
 * Needed because the phone may show Settings in Arabic while another app shows
 * its buttons in English, and the user says the name in Arabic either way.
 */
public final class Synonyms {

    private Synonyms() {
    }

    /** The same UI label in Arabic (already normalized) and in English. */
    private static final String[][] UI = {
            {"البطاريه", "battery"},
            {"وفر الطاقه", "battery saver"},
            {"توفير الطاقه", "battery saver"},
            {"الشبكه والانترنت", "network"},
            {"واي فاي", "wi-fi"},
            {"البلوتوث", "bluetooth"},
            {"التطبيقات", "apps"},
            {"الاشعارات", "notifications"},
            {"الصوت", "sound"},
            {"الشاشه", "display"},
            {"حول الهاتف", "about phone"},
            {"الامان", "security"},
            {"التخزين", "storage"},
            {"الموقع", "location"},
            {"اللغه", "language"},
            {"التاريخ والوقت", "date"},
            {"الحسابات", "passwords"},
            {"البحث", "search"},
            {"تسجيل الدخول", "sign in"},
            {"متابعه", "follow"},
            {"ارسال", "send"},
            {"حفظ", "save"},
            {"التالي", "next"},
            {"تم", "done"},
            {"الاعدادات", "settings"},
            {"وضع الطيران", "airplane"},
            {"الاهتزاز", "vibrate"},
            {"المنبه", "alarm"},
            {"الساعه", "clock"},
            {"الحاسبه", "calculator"},
            {"الرسائل", "messages"},
            {"الكاميرا", "camera"},
            {"المعرض", "photos"},
            {"جهات الاتصال", "contacts"},
            {"الملفات", "files"},
    };

    /** Arabic (or English) app name -> the package it means on Android. */
    private static final String[][] APPS = {
            {"الاعدادات", "com.android.settings"},
            {"settings", "com.android.settings"},
            {"ضبط", "com.android.settings"},
            {"الساعه", "com.google.android.deskclock"},
            {"clock", "com.google.android.deskclock"},
            {"المنبه", "com.google.android.deskclock"},
            {"الحاسبه", "com.google.android.calculator"},
            {"calculator", "com.google.android.calculator"},
            {"واتساب", "com.whatsapp"},
            {"whatsapp", "com.whatsapp"},
            {"جهات الاتصال", "com.google.android.contacts"},
            {"contacts", "com.google.android.contacts"},
            {"الرسائل", "com.google.android.apps.messaging"},
            {"messages", "com.google.android.apps.messaging"},
            {"يوتيوب", "com.google.android.youtube"},
            {"youtube", "com.google.android.youtube"},
            {"كروم", "com.android.chrome"},
            {"chrome", "com.android.chrome"},
            {"فيسبوك", "com.facebook.katana"},
            {"facebook", "com.facebook.katana"},
            {"انستجرام", "com.instagram.android"},
            {"instagram", "com.instagram.android"},
            {"تيك توك", "com.zhiliaoapp.musically"},
            {"tiktok", "com.zhiliaoapp.musically"},
            {"تليجرام", "org.telegram.messenger"},
            {"telegram", "org.telegram.messenger"},
            {"المعرض", "com.google.android.apps.photos"},
            {"photos", "com.google.android.apps.photos"},
            {"الملفات", "com.google.android.documentsui"},
            {"files", "com.google.android.documentsui"},
    };

    /** Every spelling worth trying for one query: itself plus its synonyms. */
    public static List<String> ui(String query) {
        List<String> out = new ArrayList<>();
        String q = TextUtil.normalize(query);
        if (q.isEmpty()) {
            return out;
        }
        out.add(q);
        for (String[] pair : UI) {
            if (q.equals(pair[0]) || q.equals(pair[1])) {
                add(out, pair[0]);
                add(out, pair[1]);
            } else if (q.contains(pair[0])) {
                add(out, q.replace(pair[0], pair[1]));
            } else if (q.contains(pair[1])) {
                add(out, q.replace(pair[1], pair[0]));
            }
        }
        return out;
    }

    /** The package an app name points at, or null when there is no hint for it. */
    public static String appHint(String query) {
        String q = TextUtil.normalize(query);
        if (q.isEmpty()) {
            return null;
        }
        for (String[] pair : APPS) {
            if (q.equals(pair[0]) || q.contains(pair[0])) {
                return pair[1];
            }
        }
        return null;
    }

    private static void add(List<String> list, String value) {
        if (value != null && !value.isEmpty() && !list.contains(value)) {
            list.add(value);
        }
    }
}
