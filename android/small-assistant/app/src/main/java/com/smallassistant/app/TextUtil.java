package com.smallassistant.app;

/** Arabic-friendly text helpers. */
public final class TextUtil {

    private TextUtil() {
    }

    /** Normalizes Arabic (and Latin) text so command matching is forgiving. */
    public static String normalize(String input) {
        if (input == null) {
            return "";
        }
        String t = input.trim();
        t = t.replace('\u0640', ' ');                        // tatweel
        t = t.replaceAll("[\u064B-\u0652\u0670]", "");        // harakat
        t = t.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ٱ', 'ا');
        t = t.replace('ى', 'ي').replace('ئ', 'ي').replace('ؤ', 'و').replace('ة', 'ه');
        t = t.replace('ﻻ', 'ل').replace('ﻷ', 'ل');
        t = t.replaceAll("[\\p{Punct}«»]+", " ");
        t = t.replaceAll("\\s+", " ").trim();
        return t.toLowerCase();
    }

    public static boolean contains(String haystack, String needle) {
        String h = normalize(haystack);
        String n = normalize(needle);
        return !n.isEmpty() && h.contains(n);
    }

    public static String join(String... parts) {
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (p == null) {
                continue;
            }
            String t = p.trim();
            if (t.isEmpty()) {
                continue;
            }
            if (sb.length() > 0) {
                sb.append(' ');
            }
            sb.append(t);
        }
        return sb.toString();
    }

    public static String shorten(String text, int max) {
        if (text == null) {
            return "";
        }
        String t = text.trim();
        return t.length() <= max ? t : t.substring(0, max) + "…";
    }
}
