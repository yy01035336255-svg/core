package com.smallassistant.app;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Turns one Arabic sentence into concrete phone actions and runs them.
 *
 * The rule is: never stop to ask. Whatever the sentence leaves open is decided
 * here (which app, which button) and the decision is written into the reply as
 * «اخترت: ...». A step that lands in the wrong place is retried, then undone and
 * retried once more before the engine reports a real failure.
 */
public class CommandEngine {

    private static final String TAG = "SmallAssistant";

    public interface Callback {
        /** Called every time the log grows. */
        void onResult(String text);

        /** Called once, when the whole sentence is finished (or given up on). */
        default void onFinished(String text) {
            onResult(text);
        }
    }

    private static class Step {
        final String action;
        final String arg;

        Step(String action, String arg) {
            this.action = action;
            this.arg = arg;
        }
    }

    private static final String[] OPEN_WORDS = {"افتح", "خش", "ادخل", "روح", "شغل", "open", "launch", "start"};
    private static final String[] CLICK_WORDS = {"دوس", "اضغط", "انقر", "كليك", "اختار", "click", "tap", "press"};
    private static final String[] TYPE_WORDS = {"اكتب", "اكتبلي", "حط", "type", "write"};
    private static final String[] FILLERS = {"لي", "لى", "على", "الي", "في", "تطبيق", "برنامج",
            "ابليكيشن", "فضلك", "لو", "سمحت", "من", "زر", "الزرار", "خانة", "خانه", "علي"};
    private static final String[] POLITE = {"يا مساعد", "مساعد", "من فضلك", "لو سمحت", "بليز", "please"};

    /**
     * Where one instruction ends and the next begins. "و" only splits when what
     * follows is a verb or a definite noun ("واضغط البطارية", "والبطارية"), so a
     * name like "واتساب" is never cut in half.
     */
    private static final String CONJUNCTION =
            "(?:\\s+ثم\\s+|\\s+و(?=(?:افتح|اضغط|دوس|اكتب|ارجع|انزل|اطلع|اقرا|اختار|شغل|روح|خش|ادخل|حط|صور|اقفل|سيب))"
            + "|\\s+وبعدين\\s+|\\s*،\\s*|\\s*,\\s*|\\n+)";

    private final Context context;
    private final SettingsStore settings;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    public CommandEngine(Context context) {
        this.context = context.getApplicationContext();
        this.settings = new SettingsStore(this.context);
    }

    /** Runs off the main thread: walking the screen tree and waiting is slow. */
    public void execute(String raw, Callback callback) {
        worker.execute(() -> executeBlocking(raw, callback));
    }

    private void reply(Callback callback, String text) {
        mainHandler.post(() -> callback.onResult(text));
    }

    private void finish(Callback callback, String text) {
        mainHandler.post(() -> {
            callback.onResult(text);
            callback.onFinished(text);
        });
    }

    private void executeBlocking(String raw, Callback callback) {
        String text = raw == null ? "" : raw.trim();
        if (text.isEmpty()) {
            reply(callback, "اكتب أمر الأول.");
            return;
        }
        if (LockState.isLocked(context)) {
            reply(callback, LockState.lockedMessage());
            return;
        }
        List<Step> steps = parseLocally(text);
        if (!steps.isEmpty()) {
            runSteps(text, steps, callback);
            return;
        }
        if (settings.hasKey()) {
            askModel(text, callback);
            return;
        }
        reply(callback, "مش فاهم الأمر ده.\nجرب: افتح الإعدادات واضغط على البطارية · اكتب اسمك · ارجع · اقرا الشاشة");
    }

    // ------------------------------------------------------------ parsing

    private List<Step> parseLocally(String text) {
        String[] parts = text.split(CONJUNCTION);
        List<Step> steps = new ArrayList<>();
        for (String part : parts) {
            String p = stripPoliteness(part);
            if (p.isEmpty()) {
                continue;
            }
            String[] pair = splitAfterOpen(p);
            if (pair != null) {
                Step first = parseOne(pair[0]);
                if (first != null) {
                    steps.add(first);
                }
                Step second = parseOne(pair[1]);
                steps.add(second != null ? second : new Step("click", pair[1]));
                continue;
            }
            Step step = parseOne(p);
            if (step == null) {
                // No verb at all: the words themselves are what to tap on the screen.
                step = new Step("click", p);
            }
            steps.add(step);
        }
        return steps;
    }

    /** "افتح الإعدادات والبطارية" -> open the settings, then tap the battery. */
    private static String[] splitConjunction(String part) {
        String t = TextUtil.normalize(part);
        boolean startsWithOpen = false;
        for (String word : OPEN_WORDS) {
            if (t.equals(word) || t.startsWith(word + " ")) {
                startsWithOpen = true;
                break;
            }
        }
        if (!startsWithOpen) {
            return null;
        }
        int idx = part.indexOf(" وال");
        if (idx <= 0) {
            return null;
        }
        String first = part.substring(0, idx).trim();
        String second = "ال" + part.substring(idx + 4).trim();
        if (second.trim().length() < 3) {
            return null;
        }
        return new String[]{first, second};
    }

    /**
     * "افتح الإعدادات والبطارية" -> open the settings, then tap the battery.
     * Only splits when what comes before " وال" is a real open instruction, so a
     * name like "الشبكة والإنترنت" stays in one piece.
     */
    private String[] splitAfterOpen(String part) {
        int idx = part.indexOf(" وال");
        if (idx <= 0) {
            return null;
        }
        String first = part.substring(0, idx).trim();
        String second = "ال" + part.substring(idx + 4).trim();
        if (second.trim().length() < 4) {
            return null;
        }
        Step head = parseOne(first);
        if (head == null || !"open".equals(head.action)) {
            return null;
        }
        return new String[]{first, second};
    }

    private static String stripPoliteness(String part) {
        String t = part.trim();
        boolean changed = true;
        while (changed && !t.isEmpty()) {
            changed = false;
            for (String word : POLITE) {
                if (t.equals(word)) {
                    return "";
                }
                if (t.startsWith(word + " ")) {
                    t = t.substring(word.length()).trim();
                    changed = true;
                }
            }
        }
        return t;
    }

    private Step parseOne(String part) {
        String t = TextUtil.normalize(part);
        if (t.isEmpty()) {
            return null;
        }
        if (t.equals("ارجع") || t.equals("رجوع") || t.equals("back") || t.startsWith("ارجع ")) {
            return new Step("back", "");
        }
        if (t.equals("هوم") || t.equals("الرئيسيه") || t.contains("الشاشه الرئيسيه") || t.contains("الهوم")) {
            return new Step("home", "");
        }
        if (t.equals("مساعده") || t.equals("الاوامر") || t.equals("help") || t.equals("ايه اللي تعرفه")) {
            return new Step("help", "");
        }
        if (t.contains("صور") || t.contains("التقط") || t.contains("خد صوره") || t.contains("photo")) {
            boolean front = t.contains("امامي") || t.contains("سيلفي") || t.contains("front");
            return new Step("photo", front ? "front" : "back");
        }
        if (t.contains("كاميرا") && (t.contains("خلفي") || t.contains("ورا") || t.contains("امامي") || t.contains("سيلفي"))) {
            boolean front = t.contains("امامي") || t.contains("سيلفي");
            return new Step("lens", front ? "front" : "back");
        }
        if (t.contains("انزل") || t.contains("نزل لتحت") || t.contains("سكرول تحت") || t.contains("scroll down")) {
            return new Step("scroll_down", "");
        }
        if (t.contains("اطلع") || t.contains("طلع لفوق") || t.contains("سكرول فوق") || t.contains("scroll up")) {
            return new Step("scroll_up", "");
        }
        if (t.contains("اقرا الشاشه") || t.contains("شوف الشاشه") || t.contains("ايه علي الشاشه")
                || t.contains("read screen") || t.contains("فين انا") || t.contains("انا فين")) {
            return new Step("read", "");
        }
        for (String word : TYPE_WORDS) {
            if (startsWithWord(t, word)) {
                String arg = stripFillers(t.substring(word.length()).trim());
                if (!arg.isEmpty()) {
                    return new Step("type", arg);
                }
            }
        }
        for (String word : CLICK_WORDS) {
            if (startsWithWord(t, word)) {
                String arg = stripFillers(t.substring(word.length()).trim());
                if (!arg.isEmpty()) {
                    return new Step("click", arg);
                }
            }
        }
        for (String word : OPEN_WORDS) {
            if (startsWithWord(t, word)) {
                String arg = stripFillers(t.substring(word.length()).trim());
                if (!arg.isEmpty()) {
                    return new Step("open", arg);
                }
            }
        }
        return null;
    }

    private static boolean startsWithWord(String text, String word) {
        return text.equals(word) || text.startsWith(word + " ");
    }

    private static String stripFillers(String value) {
        String t = value.trim();
        boolean changed = true;
        while (changed && !t.isEmpty()) {
            changed = false;
            for (String filler : FILLERS) {
                if (t.equals(filler)) {
                    return "";
                }
                if (t.startsWith(filler + " ")) {
                    t = t.substring(filler.length()).trim();
                    changed = true;
                }
            }
        }
        return t;
    }

    // ---------------------------------------------------------- execution

    private void runSteps(String command, List<Step> steps, Callback callback) {
        Runner runner = new Runner(context);
        StringBuilder log = new StringBuilder();
        log.append("الأمر: ").append(command).append('\n');
        log.append("البرنامج اللي قدامي: ").append(runner.currentApp()).append('\n');
        reply(callback, log.toString().trim());
        Log.i(TAG, "CMD start: " + command);
        AssistantAccessibilityService active = AssistantAccessibilityService.get();
        if (active != null) {
            active.beginSession();
        }

        for (int i = 0; i < steps.size(); i++) {
            Step step = steps.get(i);
            if (active != null && active.isCancelled()) {
                log.append("وقفت بأمرك.").append('\n');
                finish(callback, log.toString().trim());
                active.endSession();
                Log.i(TAG, "CMD cancelled by user");
                return;
            }
            if (LockState.isLocked(context)) {
                log.append(LockState.lockedMessage());
                finish(callback, log.toString().trim());
                return;
            }
            if (needsAccessibility(step) && !AssistantAccessibilityService.isReady()) {
                log.append("صلاحية الوصول مقفولة. من شاشة التطبيق دوس «فعّل صلاحية الوصول» مرة واحدة.");
                finish(callback, log.toString().trim());
                return;
            }
            String line;
            boolean stop = false;
            switch (step.action) {
                case "open":
                    line = runner.openApp(step.arg);
                    break;
                case "click":
                    line = runner.tap(step.arg);
                    break;
                case "type":
                    line = runner.type(step.arg);
                    break;
                case "back":
                    line = runner.back();
                    break;
                case "home":
                    line = runner.home();
                    break;
                case "scroll_down":
                    line = runner.scroll(true);
                    break;
                case "scroll_up":
                    line = runner.scroll(false);
                    break;
                case "read":
                    line = runner.read();
                    break;
                case "lens":
                    settings.setFrontCamera("front".equals(step.arg));
                    line = "front".equals(step.arg) ? "الكاميرا الأمامية جاهزة." : "الكاميرا الخلفية جاهزة.";
                    break;
                case "photo":
                    settings.setFrontCamera("front".equals(step.arg));
                    openCamera("front".equals(step.arg));
                    line = "بفتح الكاميرا وأصوّر.";
                    stop = true;
                    break;
                case "help":
                    line = "الأوامر: افتح [تطبيق] · دوس على [نص] · اكتب [نص] · ارجع · انزل · اطلع · "
                            + "صور · اقرا الشاشة · الرئيسية";
                    break;
                default:
                    line = "أمر مش معروف: " + step.action;
                    break;
            }
            log.append(stepNumber(i)).append(". ").append(line).append('\n');
            reply(callback, log.toString().trim());
            if (stop) {
                if (active != null) {
                    active.endSession();
                }
                finish(callback, log.toString().trim());
                return;
            }
            if (active != null && active.isCancelled()) {
                log.append("وقفت بأمرك.").append('\n');
                finish(callback, log.toString().trim());
                active.endSession();
                Log.i(TAG, "CMD cancelled by user");
                return;
            }
            sleepQuiet(400);
        }
        if (active != null) {
            active.endSession();
        }
        finish(callback, log.toString().trim());
        Log.i(TAG, "CMD done: " + steps.size() + " steps");
    }

    private static String stepNumber(int index) {
        String[] digits = {"١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "١٠"};
        if (index >= 0 && index < digits.length) {
            return digits[index];
        }
        return String.valueOf(index + 1);
    }

    private boolean needsAccessibility(Step step) {
        switch (step.action) {
            case "open":
            case "click":
            case "type":
            case "back":
            case "home":
            case "scroll_down":
            case "scroll_up":
            case "read":
                return true;
            default:
                return false;
        }
    }

    private void openCamera(boolean front) {
        Intent intent = new Intent(context, CameraActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        intent.putExtra(CameraActivity.EXTRA_LENS, front ? "front" : "back");
        intent.putExtra(CameraActivity.EXTRA_AUTO, true);
        try {
            context.startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private static void sleepQuiet(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }

    // ------------------------------------------------------- model fallback

    private void askModel(String command, Callback callback) {
        String screen = "";
        if (AssistantAccessibilityService.isReady()) {
            try {
                screen = AssistantAccessibilityService.get().readScreen();
            } catch (Exception ignored) {
            }
        }
        String prompt = "الأمر: " + command + "\n" + TextUtil.shorten(screen, 700);
        LlmClient.ask(settings, prompt, new LlmClient.Callback() {
            @Override
            public void onText(String text) {
                List<Step> steps = parseModelSteps(text);
                if (steps.isEmpty()) {
                    reply(callback, "مش فاهم الأمر ده. جرب صيغة أبسط.");
                    return;
                }
                runSteps(command, steps, callback);
            }

            @Override
            public void onError(String message) {
                reply(callback, message);
            }
        });
    }

    private List<Step> parseModelSteps(String content) {
        List<Step> steps = new ArrayList<>();
        if (content == null) {
            return steps;
        }
        int start = content.indexOf('[');
        int end = content.lastIndexOf(']');
        if (start < 0 || end <= start) {
            return steps;
        }
        try {
            JSONArray array = new JSONArray(content.substring(start, end + 1));
            for (int i = 0; i < array.length() && i < 8; i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) {
                    continue;
                }
                String action = item.optString("action", "").trim();
                String arg = item.optString("arg", "").trim();
                if (!action.isEmpty()) {
                    steps.add(new Step(action, arg));
                }
            }
        } catch (Exception ignored) {
        }
        return steps;
    }
}
