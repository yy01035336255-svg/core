package com.smallassistant.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.util.Log;

import java.util.List;

/**
 * The no-questions executor.
 *
 * It works out which app the sentence means by itself (from the name in the
 * sentence, or from the screen in front of it), runs every step, checks that
 * the screen really changed, and when a step lands in the wrong place it goes
 * back one step and tries again. Whatever it had to choose is written into the
 * reply as «اخترت: ...» — it never stops to ask the user.
 */
public class Runner {

    private static final String TAG = "SmallAssistant";

    private final Context ctx;

    public Runner(Context context) {
        this.ctx = context.getApplicationContext();
    }

    /** What the resolver picked, and how sure it is. */
    public static class AppChoice {
        public String pkg;
        public String label;
        public int score;
        public int candidates;
    }

    /** The app on screen right now, read from the accessibility service. */
    public String currentApp() {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "مش شايف الشاشة (صلاحية الوصول مقفولة)";
        }
        String pkg = svc.foregroundPackage();
        if (pkg == null || pkg.isEmpty()) {
            return "مش عارف";
        }
        return svc.foregroundLabel() + " (" + pkg + ")";
    }

    // ------------------------------------------------------------ app choice

    public AppChoice resolveApp(String phrase) {
        String hint = Synonyms.appHint(phrase);
        if (hint != null && installed(hint)) {
            AppChoice choice = new AppChoice();
            choice.pkg = hint;
            choice.label = labelOf(hint);
            choice.score = 100;
            choice.candidates = 1;
            return choice;
        }
        PackageManager pm = ctx.getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> apps = pm.queryIntentActivities(main, 0);
        List<String> queries = Synonyms.ui(phrase);
        AppChoice best = null;
        int candidates = 0;
        for (ResolveInfo info : apps) {
            if (info.activityInfo == null) {
                continue;
            }
            String pkg = info.activityInfo.packageName;
            String label = info.loadLabel(pm).toString();
            int score = scoreOf(TextUtil.normalize(label), TextUtil.normalize(pkg), queries);
            if (score > 0) {
                candidates++;
            }
            if (best == null || score > best.score) {
                best = new AppChoice();
                best.pkg = pkg;
                best.label = label;
                best.score = score;
            }
        }
        if (best != null) {
            best.candidates = candidates;
        }
        return best;
    }

    private static int scoreOf(String label, String pkg, List<String> queries) {
        int best = 0;
        for (String q : queries) {
            if (q.isEmpty()) {
                continue;
            }
            int s = 0;
            if (label.equals(q)) {
                s = 100;
            } else if (pkg.equals(q) || pkg.endsWith("." + q)) {
                s = 95;
            } else if (label.startsWith(q)) {
                s = 85;
            } else if (label.contains(q) && q.length() >= 3) {
                s = 70;
            } else if (pkg.contains(q) && q.length() >= 3) {
                s = 60;
            } else if (q.length() >= 4 && label.length() >= 3 && q.contains(label)) {
                s = 45;
            }
            if (s > best) {
                best = s;
            }
        }
        return best;
    }

    private boolean installed(String pkg) {
        try {
            ctx.getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private String labelOf(String pkg) {
        try {
            PackageManager pm = ctx.getPackageManager();
            return pm.getApplicationInfo(pkg, 0).loadLabel(pm).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    // --------------------------------------------------------------- actions

    public String openApp(String phrase) {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة، مقدرتش أفتح حاجة.";
        }
        AppChoice choice = resolveApp(phrase);
        if (choice == null || choice.score <= 0) {
            return "مفيش تطبيق اسمه «" + phrase + "» — اللي قدامي دلوقتي: " + currentApp();
        }
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(choice.pkg);
        if (launch == null) {
            return "لقيت «" + choice.label + "» بس مفيش زرار يفتحه.";
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(launch);
        } catch (Exception e) {
            return "مقدرتش أفتح «" + choice.label + "».";
        }
        boolean ok = waitForPackage(choice.pkg, 7000);
        Log.i(TAG, "STEP open pkg=" + choice.pkg + " ok=" + ok);
        String head = (choice.candidates > 1 || choice.score < 100)
                ? "اخترت «" + choice.label + "» (" + choice.pkg + ")"
                : "فتحت «" + choice.label + "» (" + choice.pkg + ")";
        return head + (ok ? " — الشاشة بقت عليه ✅" : " — اتفتح بس الشاشة لسه مش عليه");
    }

    /**
     * The user talks to us from our own screen, so before acting we step back
     * into the app they were in. That is the app the command is about.
     */
    public String returnToUserApp() {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "";
        }
        String fg = svc.foregroundPackage();
        String last = svc.lastOtherPackage();
        if (!fg.isEmpty() && !ctx.getPackageName().equals(fg)) {
            return "";
        }
        if (last == null || last.isEmpty()) {
            Log.i(TAG, "STEP return-to none (fg=" + fg + ")");
            return "";
        }
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(last);
        if (launch == null) {
            Log.i(TAG, "STEP return-to no-launch " + last);
            return "";
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(launch);
        } catch (Exception e) {
            Log.i(TAG, "STEP return-to blocked " + last + " " + e.getClass().getSimpleName());
            return "";
        }
        boolean ok = waitForPackage(last, 6000);
        Log.i(TAG, "STEP return-to pkg=" + last + " ok=" + ok);
        return ok ? "رجعت لـ«" + labelOf(last) + "» اللي كنت فيه." : "";
    }

    public String tap(String phrase) {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة، مقدرتش أدوس.";
        }
        String back = returnToUserApp();
        sleep(800);
        String appBefore = svc.foregroundLabel();
        String before = svc.screenSignature();
        for (int attempt = 0; attempt < 3; attempt++) {
            if (svc.isCancelled()) {
                Log.i(TAG, "STEP tap cancelled");
                return "وقفت بأمرك قبل ما أدوس على «" + phrase + "».";
            }
            if (attempt == 2) {
                svc.pressBack();
                sleep(900);
            }
            String hit = svc.findAndClick(phrase, attempt > 0);
            if (hit != null) {
                boolean changed = waitForChange(before, 2500);
                Log.i(TAG, "STEP tap target=" + phrase + " hit=" + hit + " attempt=" + attempt + " changed=" + changed);
                String line = "دوست على «" + hit + "» في «" + appBefore + "»";
                if (attempt == 2) {
                    line = "رجعت خطوة وصلّحت: " + line;
                }
                if (!back.isEmpty()) {
                    line = back + "\n" + line;
                }
                return line + (changed ? " — الشاشة اتغيّرت ✅" : " — الشاشة ما اتغيّرتش");
            }
        }
        Log.i(TAG, "STEP tap target=" + phrase + " hit=null");
        return "مش لاقي «" + phrase + "» على الشاشة بعد ما جربت السكرول والرجوع — اللي قدامي: "
                + svc.foregroundLabel();
    }

    public String type(String text) {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة، مقدرتش أكتب.";
        }
        String line = svc.typeText(text);
        boolean ok = waitForText(text, 2500);
        Log.i(TAG, "STEP type ok=" + ok);
        return line + (ok ? " — النص ظهر في الخانة ✅" : "");
    }

    public String back() {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة.";
        }
        String line = svc.pressBack();
        sleep(600);
        Log.i(TAG, "STEP back app=" + svc.foregroundPackage());
        return line + " — بقيت في: " + svc.foregroundLabel();
    }

    public String home() {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة.";
        }
        String line = svc.pressHome();
        sleep(600);
        Log.i(TAG, "STEP home");
        return line;
    }

    public String scroll(boolean down) {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة.";
        }
        String line = svc.scroll(down);
        sleep(400);
        Log.i(TAG, "STEP scroll down=" + down);
        return line;
    }

    public String read() {
        AssistantAccessibilityService svc = AssistantAccessibilityService.get();
        if (svc == null) {
            return "صلاحية الوصول مقفولة، مقدرتش أقرا الشاشة.";
        }
        String back = returnToUserApp();
        sleep(400);
        Log.i(TAG, "STEP read app=" + svc.foregroundPackage());
        String text = svc.readScreen();
        return back.isEmpty() ? text : back + "\n" + text;
    }

    // --------------------------------------------------------------- waiting

    private boolean waitForPackage(String pkg, long timeoutMs) {
        long end = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < end) {
            AssistantAccessibilityService svc = AssistantAccessibilityService.get();
            if (svc != null && pkg.equals(svc.foregroundPackage())) {
                return true;
            }
            sleep(200);
        }
        return false;
    }

    private boolean waitForChange(String before, long timeoutMs) {
        long end = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < end) {
            AssistantAccessibilityService svc = AssistantAccessibilityService.get();
            if (svc != null) {
                String now = svc.screenSignature();
                if (!now.isEmpty() && !now.equals(before)) {
                    return true;
                }
            }
            sleep(200);
        }
        return false;
    }

    private boolean waitForText(String text, long timeoutMs) {
        String q = TextUtil.normalize(text);
        if (q.isEmpty()) {
            return false;
        }
        long end = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < end) {
            AssistantAccessibilityService svc = AssistantAccessibilityService.get();
            if (svc != null && svc.screenSignature().contains(q)) {
                return true;
            }
            sleep(200);
        }
        return false;
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
