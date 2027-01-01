package com.smallassistant.app;

import android.accessibilityservice.AccessibilityService;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.accessibilityservice.GestureDescription;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.animation.DecelerateInterpolator;
import android.widget.TextView;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * The real muscle: it reads what is on screen (package, title, every label),
 * opens apps, taps, types, scrolls and goes back through the accessibility
 * APIs, without root and without recording the screen.
 */
public class AssistantAccessibilityService extends AccessibilityService {

    private static final String TAG = "SmallAssistant";
    private static volatile AssistantAccessibilityService instance;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private WindowManager windowManager;
    private CursorView cursor;
    private WindowManager.LayoutParams cursorParams;
    private TextView stopChip;
    private WindowManager.LayoutParams stopParams;
    private volatile boolean cancelled = false;
    private Thread channelThread;
    private boolean channelRegistered = false;
    private int pollCount = 0;

    public static AssistantAccessibilityService get() {
        return instance;
    }

    public static boolean isReady() {
        return instance != null;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        startChannel();
    }

    private volatile String lastOtherPackage = "";

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getPackageName() == null) {
            return;
        }
        String pkg = event.getPackageName().toString();
        if (pkg.isEmpty() || pkg.equals(getPackageName())) {
            return;
        }
        if (isChrome(pkg)) {
            return;
        }
        if (!pkg.equals(lastOtherPackage)) {
            Log.i(TAG, "SEE app=" + pkg);
        }
        lastOtherPackage = pkg;
    }

    /** System furniture that is never the app the user means: launcher, keyboard, status bar. */
    private static boolean isChrome(String pkg) {
        if (pkg.equals("android") || pkg.equals("com.android.settings.intelligence")) {
            return true;
        }
        String[] skip = {"com.android.systemui", "launcher", "inputmethod", "keyboard", "gboard",
                "latin", "permissioncontroller", "com.google.android.apps.wellbeing"};
        for (String part : skip) {
            if (pkg.contains(part)) {
                return true;
            }
        }
        return false;
    }

    /** The last real app the user was in, before coming back to our own screen. */
    public String lastOtherPackage() {
        return lastOtherPackage;
    }

    @Override
    public void onInterrupt() {
    }

    @Override
    public boolean onUnbind(Intent intent) {
        instance = null;
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    // ------------------------------------------------------- which app is it

    /** The package of the app in front of the user, read from the screen itself. */
    public String foregroundPackage() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || root.getPackageName() == null) {
            return "";
        }
        return root.getPackageName().toString();
    }

    /** The name the user sees for that package. */
    public String foregroundLabel() {
        String pkg = foregroundPackage();
        if (pkg.isEmpty()) {
            return "مش عارف";
        }
        try {
            PackageManager pm = getPackageManager();
            return pm.getApplicationInfo(pkg, 0).loadLabel(pm).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    /** Every label on screen, joined — used to check that a step changed the screen. */
    public String screenSignature() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        ArrayDeque<AccessibilityNodeInfo> queue = new ArrayDeque<>();
        queue.add(root);
        int visited = 0;
        while (!queue.isEmpty() && visited < 800 && sb.length() < 4000) {
            AccessibilityNodeInfo node = queue.poll();
            visited++;
            if (node == null) {
                continue;
            }
            String label = labelOf(node);
            if (!label.isEmpty()) {
                sb.append(TextUtil.normalize(label)).append('|');
            }
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    queue.add(child);
                }
            }
        }
        return sb.toString();
    }

    // ---------------------------------------------------------------- apps

    public String openApp(String query) {
        String q = TextUtil.normalize(query);
        if (q.isEmpty()) {
            return "مفيش اسم تطبيق في الأمر — بستخدم اللي قدامي: " + foregroundLabel();
        }
        PackageManager pm = getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> apps = pm.queryIntentActivities(main, 0);
        String bestPkg = null;
        String bestLabel = null;
        int bestScore = 0;
        for (ResolveInfo info : apps) {
            if (info.activityInfo == null) {
                continue;
            }
            String label = info.loadLabel(pm).toString();
            String pkg = info.activityInfo.packageName;
            String nl = TextUtil.normalize(label);
            String np = TextUtil.normalize(pkg);
            int score = 0;
            if (np.equals(q) || np.endsWith("." + q) || np.contains(q)) {
                score = 90;
            } else if (nl.equals(q)) {
                score = 100;
            } else if (nl.startsWith(q)) {
                score = 80;
            } else if (nl.contains(q) && q.length() >= 3) {
                score = 60;
            } else if (q.contains(nl) && nl.length() >= 3) {
                score = 40;
            }
            if (score > bestScore) {
                bestScore = score;
                bestPkg = pkg;
                bestLabel = label;
            }
        }
        if (bestPkg == null) {
            return "مفيش تطبيق اسمه «" + query + "» على الموبايل.";
        }
        Intent launch = pm.getLaunchIntentForPackage(bestPkg);
        if (launch == null) {
            return "لقيت «" + bestLabel + "» بس مقدرتش أفتحه.";
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(launch);
            return "فتحت «" + bestLabel + "».";
        } catch (Exception e) {
            return "مقدرتش أفتح «" + bestLabel + "».";
        }
    }

    // --------------------------------------------------------------- taps

    /**
     * Finds the best match for a phrase on screen and taps it.
     * Returns the label it tapped, or null when nothing matched.
     * When deep is true it scrolls the screen once before giving up.
     */
    public String findAndClick(String query, boolean deep) {
        String hit = tryClick(query);
        if (hit != null) {
            return hit;
        }
        if (deep) {
            scroll(true);
            sleepQuiet(500);
            hit = tryClick(query);
            if (hit != null) {
                return hit;
            }
            scroll(false);
            sleepQuiet(400);
            hit = tryClick(query);
            if (hit != null) {
                return hit;
            }
        }
        return null;
    }

    private String tryClick(String query) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) {
            return null;
        }
        List<String> queries = Synonyms.ui(query);
        AccessibilityNodeInfo best = null;
        int bestScore = 0;
        String bestLabel = "";
        ArrayDeque<AccessibilityNodeInfo> queue = new ArrayDeque<>();
        queue.add(root);
        int visited = 0;
        while (!queue.isEmpty() && visited < 4000) {
            AccessibilityNodeInfo node = queue.poll();
            visited++;
            if (node == null) {
                continue;
            }
            String label = labelOf(node);
            if (!label.isEmpty()) {
                int score = scoreOf(TextUtil.normalize(label), queries);
                if (score > bestScore) {
                    bestScore = score;
                    best = node;
                    bestLabel = label;
                }
            }
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    queue.add(child);
                }
            }
        }
        if (best == null || bestScore < 40) {
            return null;
        }
        Rect rect = new Rect();
        best.getBoundsInScreen(rect);
        if (rect.width() > 0 && rect.height() > 0 && pointAndClick(rect.centerX(), rect.centerY())) {
            return TextUtil.shorten(bestLabel, 40);
        }
        AccessibilityNodeInfo clickable = clickableSelfOrAncestor(best);
        if (clickable != null && clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            return TextUtil.shorten(bestLabel, 40);
        }
        return null;
    }

    private static int scoreOf(String label, List<String> queries) {
        int best = 0;
        for (String q : queries) {
            if (q.isEmpty()) {
                continue;
            }
            int s = 0;
            if (label.equals(q)) {
                s = 100;
            } else if (label.startsWith(q)) {
                s = 90;
            } else if (label.contains(q)) {
                s = 75;
            } else if (q.length() >= 4 && label.length() >= 4 && q.contains(label)) {
                s = 55;
            }
            if (s > best) {
                best = s;
            }
        }
        return best;
    }

    public String clickByText(String query) {
        String hit = findAndClick(query, true);
        if (hit == null) {
            return "مفيش حاجة على الشاشة اسمها «" + query + "».";
        }
        return "دوست على «" + hit + "».";
    }

    private AccessibilityNodeInfo clickableSelfOrAncestor(AccessibilityNodeInfo node) {
        AccessibilityNodeInfo current = node;
        for (int i = 0; i < 6 && current != null; i++) {
            if (current.isClickable()) {
                return current;
            }
            current = current.getParent();
        }
        return null;
    }

    private boolean tap(float x, float y) {
        Path path = new Path();
        path.moveTo(x, y);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, 60);
        GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
        return dispatchGesture(gesture, null, null);
    }

    private boolean swipe(float x1, float y1, float x2, float y2) {
        Path path = new Path();
        path.moveTo(x1, y1);
        path.lineTo(x2, y2);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, 280);
        GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
        return dispatchGesture(gesture, null, null);
    }

    // --------------------------------------------------------------- typing

    public String typeText(String text) {
        if (text == null || text.isEmpty()) {
            return "مفيش نص في الأمر.";
        }
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) {
            return "مش شايف الشاشة.";
        }
        AccessibilityNodeInfo target = findEditable(root, true);
        if (target == null) {
            target = findEditable(root, false);
        }
        if (target == null) {
            return "مفيش خانة كتابة على الشاشة.";
        }
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        if (target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) {
            return "كتبت: " + TextUtil.shorten(text, 40);
        }
        target.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        ClipboardManager clipboard =
                (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard != null) {
            clipboard.setPrimaryClip(ClipData.newPlainText("assistant", text));
            if (target.performAction(AccessibilityNodeInfo.ACTION_PASTE)) {
                return "كتبت: " + TextUtil.shorten(text, 40);
            }
        }
        return "مقدرتش أكتب في الخانة.";
    }

    private AccessibilityNodeInfo findEditable(AccessibilityNodeInfo root, boolean focusedOnly) {
        ArrayDeque<AccessibilityNodeInfo> queue = new ArrayDeque<>();
        queue.add(root);
        AccessibilityNodeInfo first = null;
        int visited = 0;
        while (!queue.isEmpty() && visited < 4000) {
            AccessibilityNodeInfo node = queue.poll();
            visited++;
            if (node == null) {
                continue;
            }
            if (node.isEditable()) {
                if (node.isFocused()) {
                    return node;
                }
                if (first == null) {
                    first = node;
                }
            }
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    queue.add(child);
                }
            }
        }
        return focusedOnly ? null : first;
    }

    // ------------------------------------------------------- navigation

    public String pressBack() {
        if (performGlobalAction(GLOBAL_ACTION_BACK)) {
            return "رجعت خطوة.";
        }
        return "مقدرتش أرجع.";
    }

    public String pressHome() {
        if (performGlobalAction(GLOBAL_ACTION_HOME)) {
            return "روحت للشاشة الرئيسية.";
        }
        return "مقدرتش أروح للرئيسية.";
    }

    public String scroll(boolean down) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) {
            return "مش شايف الشاشة.";
        }
        AccessibilityNodeInfo scrollable = findScrollable(root);
        if (scrollable != null) {
            boolean ok = scrollable.performAction(down
                    ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                    : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD);
            if (ok) {
                return down ? "نزلت لتحت." : "طلعت لفوق.";
            }
        }
        DisplayMetrics metrics = getResources().getDisplayMetrics();
        float x = metrics.widthPixels / 2f;
        float fromY = down ? metrics.heightPixels * 0.72f : metrics.heightPixels * 0.30f;
        float toY = down ? metrics.heightPixels * 0.30f : metrics.heightPixels * 0.72f;
        if (swipe(x, fromY, x, toY)) {
            return down ? "نزلت لتحت." : "طلعت لفوق.";
        }
        return "مفيش حاجة تتحرك على الشاشة.";
    }

    private AccessibilityNodeInfo findScrollable(AccessibilityNodeInfo root) {
        ArrayDeque<AccessibilityNodeInfo> queue = new ArrayDeque<>();
        queue.add(root);
        int visited = 0;
        while (!queue.isEmpty() && visited < 4000) {
            AccessibilityNodeInfo node = queue.poll();
            visited++;
            if (node == null) {
                continue;
            }
            if (node.isScrollable()) {
                return node;
            }
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    queue.add(child);
                }
            }
        }
        return null;
    }

    // --------------------------------------------------------------- reading

    public String readScreen() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) {
            return "مش شايف الشاشة.";
        }
        Set<String> labels = new LinkedHashSet<>();
        ArrayDeque<AccessibilityNodeInfo> queue = new ArrayDeque<>();
        queue.add(root);
        int visited = 0;
        while (!queue.isEmpty() && visited < 4000 && labels.size() < 40) {
            AccessibilityNodeInfo node = queue.poll();
            visited++;
            if (node == null) {
                continue;
            }
            String label = labelOf(node);
            if (!label.isEmpty()) {
                labels.add(TextUtil.shorten(label, 40));
            }
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    queue.add(child);
                }
            }
        }
        if (labels.isEmpty()) {
            return "الشاشة فيها عناصر مفيش عليها كلام.";
        }
        StringBuilder sb = new StringBuilder("في «" + foregroundLabel() + "» على الشاشة: ");
        int i = 0;
        for (String label : labels) {
            if (i++ > 0) {
                sb.append(" · ");
            }
            sb.append(label);
        }
        return sb.toString();
    }

    private String labelOf(AccessibilityNodeInfo node) {
        String text = node.getText() == null ? "" : node.getText().toString();
        String desc = node.getContentDescription() == null ? "" : node.getContentDescription().toString();
        String hint = node.getHintText() == null ? "" : node.getHintText().toString();
        return TextUtil.join(text, desc, hint);
    }

    // ------------------------------------------------------------- the pointer

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void ensureWindowManager() {
        if (windowManager == null) {
            windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        }
    }

    private void ensureCursor() {
        ensureWindowManager();
        if (cursor != null || windowManager == null) {
            return;
        }
        int size = dp(34);
        cursor = new CursorView(this);
        cursorParams = new WindowManager.LayoutParams(size, size,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        cursorParams.gravity = Gravity.TOP | Gravity.START;
        cursorParams.x = Math.round(getResources().getDisplayMetrics().widthPixels / 2f);
        cursorParams.y = Math.round(getResources().getDisplayMetrics().heightPixels / 2f);
        try {
            windowManager.addView(cursor, cursorParams);
        } catch (Exception e) {
            cursor = null;
        }
    }

    private void hideCursor() {
        if (cursor != null && windowManager != null) {
            try {
                windowManager.removeView(cursor);
            } catch (Exception ignored) {
            }
        }
        cursor = null;
    }

    /** The stop chip: one tap and the running command gives up. */
    private void showStopChip() {
        ensureWindowManager();
        if (stopChip != null || windowManager == null) {
            return;
        }
        stopChip = new TextView(this);
        stopChip.setText("إيقاف");
        stopChip.setTextSize(16);
        stopChip.setTextColor(0xFFFFFFFF);
        stopChip.setPadding(dp(22), dp(10), dp(22), dp(10));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFFB71C1C);
        bg.setCornerRadius(dp(18));
        stopChip.setBackground(bg);
        stopChip.setOnClickListener(v -> cancelNow());
        stopParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        stopParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        stopParams.y = dp(48);
        try {
            windowManager.addView(stopChip, stopParams);
            stopChip.post(() -> {
                int[] at = new int[2];
                stopChip.getLocationOnScreen(at);
                Log.i(TAG, "POINTER stop chip at x=" + at[0] + ",y=" + at[1]
                        + ",w=" + stopChip.getWidth() + ",h=" + stopChip.getHeight());
            });
        } catch (Exception e) {
            stopChip = null;
            Log.i(TAG, "POINTER stop chip failed " + e.getClass().getSimpleName());
        }
    }

    private void hideStopChip() {
        if (stopChip != null && windowManager != null) {
            try {
                windowManager.removeView(stopChip);
            } catch (Exception ignored) {
            }
        }
        stopChip = null;
    }

    public void beginSession() {
        cancelled = false;
        mainHandler.post(this::showStopChip);
    }

    public void endSession() {
        mainHandler.post(() -> {
            hideStopChip();
            hideCursor();
        });
    }

    public void cancelNow() {
        cancelled = true;
        Log.i(TAG, "POINTER stop pressed");
    }

    public boolean isCancelled() {
        return cancelled;
    }

    /** Moves the pointer to the point, then taps it — the user sees it happen. */
    public boolean pointAndClick(final float x, final float y) {
        if (cancelled) {
            return false;
        }
        final CountDownLatch moved = new CountDownLatch(1);
        mainHandler.post(() -> {
            ensureCursor();
            if (cursor == null || cursorParams == null) {
                moved.countDown();
                return;
            }
            final float fromX = cursorParams.x;
            final float fromY = cursorParams.y;
            final float toX = x - cursor.getWidth() / 2f;
            final float toY = y - cursor.getHeight() / 2f;
            ValueAnimator animator = ValueAnimator.ofFloat(0f, 1f);
            animator.setDuration(420);
            animator.setInterpolator(new DecelerateInterpolator());
            animator.addUpdateListener(animation -> {
                float f = (float) animation.getAnimatedValue();
                cursorParams.x = Math.round(fromX + (toX - fromX) * f);
                cursorParams.y = Math.round(fromY + (toY - fromY) * f);
                try {
                    windowManager.updateViewLayout(cursor, cursorParams);
                } catch (Exception ignored) {
                }
            });
            animator.addListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    moved.countDown();
                }
            });
            animator.start();
            Log.i(TAG, "POINTER move to=" + (int) x + "," + (int) y);
        });
        try {
            moved.await(1500, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
        }
        if (cancelled) {
            Log.i(TAG, "POINTER cancelled before click");
            return false;
        }
        boolean ok = tap(x, y);
        Log.i(TAG, "POINTER click x=" + (int) x + " y=" + (int) y + " ok=" + ok);
        return ok;
    }

    // ------------------------------------------------------- the platform line

    private void startChannel() {
        if (channelThread != null) {
            return;
        }
        channelThread = new Thread(() -> {
            while (true) {
                try {
                    if (!channelRegistered) {
                        channelRegistered = AgentChannel.register(this);
                        if (!channelRegistered) {
                            Thread.sleep(600000);
                            continue;
                        }
                    }
                    if (channelRegistered) {
                        pollCount++;
                        org.json.JSONObject command = AgentChannel.poll(this, pollCount % 12 == 1);
                        if (command != null) {
                            runRemote(command);
                        }
                        Thread.sleep(5000);
                    } else {
                        Thread.sleep(15000);
                    }
                } catch (Throwable t) {
                    Log.i(TAG, "CHANNEL loop " + t.getClass().getSimpleName());
                    try {
                        Thread.sleep(15000);
                    } catch (InterruptedException ignored) {
                    }
                }
            }
        });
        channelThread.setDaemon(true);
        channelThread.start();
    }

    /** A command that came from the panel: run it here and report the result back. */
    private void runRemote(org.json.JSONObject command) {
        String id = command.optString("id");
        String action = command.optString("action");
        org.json.JSONObject payload = command.optJSONObject("payload");
        String arg = "";
        if (payload != null) {
            arg = payload.optString("text", payload.optString("app", payload.optString("command", "")));
        }
        Log.i(TAG, "CHANNEL cmd action=" + action + " arg=" + arg);
        Runner runner = new Runner(this);
        beginSession();
        String text;
        switch (action) {
            case "open_app":
                text = runner.openApp(arg);
                break;
            case "tap":
                text = runner.tap(arg);
                break;
            case "type":
                text = runner.type(arg);
                break;
            case "read_screen":
                text = runner.read();
                break;
            case "back":
                text = runner.back();
                break;
            case "scroll":
                text = runner.scroll(true);
                break;
            case "swipe":
                text = runner.scroll(true);
                break;
            case "screenshot":
                text = "القراءة بس متاحة: " + runner.read();
                break;
            default:
                text = "أمر مش معروف: " + action;
                break;
        }
        endSession();
        boolean ok = text != null && text.contains("✅");
        Log.i(TAG, "CHANNEL result ok=" + ok + " " + TextUtil.shorten(text == null ? "" : text.replace('\n', ' '), 120));
        AgentChannel.report(this, id, ok, text);
    }

    private static void sleepQuiet(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
