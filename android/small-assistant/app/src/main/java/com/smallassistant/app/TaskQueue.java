package com.smallassistant.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** The task queue: kept on the phone, survives a restart, one entry per job. */
public class TaskQueue {

    public static final String KIND_NET = "net";
    public static final String KIND_UI = "ui";

    public static class Task {
        public String id = "";
        public String kind = KIND_NET;
        public String title = "";
        public String command = "";
        public String status = "queued";
        public String result = "";
        public long createdAt = 0L;
    }

    private static final String PREFS = "assistant_queue";
    private static final String KEY_TASKS = "tasks";
    private static final String KEY_REPORT = "last_report";
    private static final String KEY_FROM = "window_from";
    private static final String KEY_TO = "window_to";
    private static final String KEY_NOW = "run_now";

    private final SharedPreferences prefs;

    public TaskQueue(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ------------------------------------------------------------- the tasks

    public synchronized List<Task> all() {
        List<Task> out = new ArrayList<>();
        String raw = prefs.getString(KEY_TASKS, "[]");
        try {
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) {
                    continue;
                }
                Task t = new Task();
                t.id = item.optString("id");
                t.kind = item.optString("kind", KIND_NET);
                t.title = item.optString("title");
                t.command = item.optString("command");
                t.status = item.optString("status", "queued");
                t.result = item.optString("result");
                t.createdAt = item.optLong("createdAt");
                out.add(t);
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    private synchronized void save(List<Task> tasks) {
        JSONArray array = new JSONArray();
        for (Task t : tasks) {
            JSONObject item = new JSONObject();
            try {
                item.put("id", t.id);
                item.put("kind", t.kind);
                item.put("title", t.title);
                item.put("command", t.command);
                item.put("status", t.status);
                item.put("result", t.result);
                item.put("createdAt", t.createdAt);
                array.put(item);
            } catch (Exception ignored) {
            }
        }
        prefs.edit().putString(KEY_TASKS, array.toString()).apply();
    }

    public synchronized Task add(String kind, String title, String command) {
        List<Task> tasks = all();
        Task t = new Task();
        t.id = "t" + System.currentTimeMillis();
        t.kind = kind;
        t.title = title;
        t.command = command;
        t.createdAt = System.currentTimeMillis();
        tasks.add(t);
        save(tasks);
        return t;
    }

    public synchronized Task next() {
        for (Task t : all()) {
            if ("queued".equals(t.status)) {
                return t;
            }
        }
        return null;
    }

    public synchronized void update(Task task) {
        List<Task> tasks = all();
        for (int i = 0; i < tasks.size(); i++) {
            if (tasks.get(i).id.equals(task.id)) {
                tasks.set(i, task);
                break;
            }
        }
        save(tasks);
    }

    public synchronized int count(String status) {
        int n = 0;
        for (Task t : all()) {
            if (status.equals(t.status)) {
                n++;
            }
        }
        return n;
    }

    public synchronized int total() {
        return all().size();
    }

    // ---------------------------------------------------------- the report

    /** One line for the morning: what finished, what failed, what needs a decision. */
    public synchronized String report() {
        int done = 0;
        int failed = 0;
        List<String> decisions = new ArrayList<>();
        for (Task t : all()) {
            if ("done".equals(t.status)) {
                done++;
            } else if ("failed".equals(t.status)) {
                failed++;
                decisions.add(t.title);
            } else if ("queued".equals(t.status)) {
                decisions.add(t.title + " (لسه مستنية)");
            }
        }
        StringBuilder sb = new StringBuilder();
        sb.append("خلص ").append(done).append(" · فشل ").append(failed);
        if (decisions.isEmpty()) {
            sb.append(" · مفيش حاجة محتاجة قرار");
        } else {
            sb.append(" · محتاج قرار: ").append(String.join("، ", decisions));
        }
        return sb.toString();
    }

    public void saveReport(String report) {
        prefs.edit().putString(KEY_REPORT, report).apply();
    }

    public String lastReport() {
        return prefs.getString(KEY_REPORT, "");
    }

    // -------------------------------------------------------- the night window

    public void setWindow(int from, int to) {
        prefs.edit().putInt(KEY_FROM, from).putInt(KEY_TO, to).apply();
    }

    public int windowFrom() {
        return prefs.getInt(KEY_FROM, 2);
    }

    public int windowTo() {
        return prefs.getInt(KEY_TO, 6);
    }

    public boolean insideWindow(int hour) {
        int from = windowFrom();
        int to = windowTo();
        if (from == to) {
            return true;
        }
        if (from < to) {
            return hour >= from && hour < to;
        }
        return hour >= from || hour < to;
    }

    public String windowText() {
        return two(windowFrom()) + ":00–" + two(windowTo()) + ":00";
    }

    public void setRunNow(boolean value) {
        prefs.edit().putBoolean(KEY_NOW, value).apply();
    }

    public boolean runNow() {
        return prefs.getBoolean(KEY_NOW, false);
    }

    private static String two(int value) {
        return value < 10 ? "0" + value : String.valueOf(value);
    }
}
