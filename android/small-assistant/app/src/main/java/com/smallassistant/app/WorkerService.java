package com.smallassistant.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/**
 * The worker that keeps going after the screen goes off.
 *
 * Network and file tasks run straight away, screen on or off. Screen tasks wait
 * until the phone is idle, or on the charger, or the user says «نفّذ دلوقتي».
 * A night window limits when anything runs at all, and the guard stops on a low
 * battery or a hot phone. When the queue is empty it writes one report and stops.
 */
public class WorkerService extends Service {

    public static final String ACTION_START = "com.smallassistant.app.QUEUE_START";
    public static final String ACTION_STOP = "com.smallassistant.app.QUEUE_STOP";
    public static final String ACTION_NOW = "com.smallassistant.app.QUEUE_NOW";

    private static final String TAG = "SmallAssistant";
    private static final String CHANNEL = "assistant-queue";
    private static final int NOTIF_ID = 77;
    private static final int MIN_BATTERY = 20;
    private static final float MAX_TEMP = 45f;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private TaskQueue queue;
    private boolean running;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (!running) {
                return;
            }
            step();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        queue = new TaskQueue(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            Log.i(TAG, "QUEUE stop by user");
            running = false;
            handler.removeCallbacks(tick);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_NOW.equals(action)) {
            queue.setRunNow(true);
            Log.i(TAG, "QUEUE run-now asked");
        }
        startForegroundSafe("الشغل في الخلفية شغال");
        if (!running) {
            running = true;
            Log.i(TAG, "QUEUE started tasks=" + queue.total());
        }
        handler.removeCallbacks(tick);
        // A short pause so the phone can settle (or the screen go off) before the first step.
        handler.postDelayed(tick, 3000);
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacks(tick);
        super.onDestroy();
    }

    // ------------------------------------------------------------- one step

    private void step() {
        TaskQueue.Task task = queue.next();
        boolean screenOn = isScreenOn();
        boolean charging = isCharging();
        int level = batteryLevel();
        float temp = batteryTemp();
        Log.i(TAG, "QUEUE tick screen=" + (screenOn ? "on" : "off") + " level=" + level
                + " temp=" + temp + " charging=" + charging
                + " next=" + (task == null ? "none" : task.kind));

        if (task == null) {
            finishQueue("خلص الطابور");
            return;
        }
        if (!queue.insideWindow(hourNow())) {
            Log.i(TAG, "QUEUE window outside hour=" + hourNow() + " window=" + queue.windowText());
            notifyNow("برّه النافذة " + queue.windowText() + " — مستني");
            handler.postDelayed(tick, 10000);
            return;
        }
        if (level < MIN_BATTERY) {
            Log.i(TAG, "QUEUE guard battery=" + level + " — stopped");
            notifyNow("بطارية " + level + "% — وقفت الشغل");
            finishQueue("وقف حارس البطارية عند " + level + "%");
            return;
        }
        if (temp > MAX_TEMP) {
            Log.i(TAG, "QUEUE guard temp=" + temp + " — stopped");
            notifyNow("حرارة " + temp + "° — وقفت الشغل");
            finishQueue("وقف حارس الحرارة عند " + temp + "°");
            return;
        }
        if (TaskQueue.KIND_NET.equals(task.kind)) {
            Log.i(TAG, "QUEUE net start id=" + task.id + " screen=" + (screenOn ? "on" : "off"));
            runNet(task);
            return;
        }
        boolean runNow = queue.runNow();
        if (!screenOn && !charging && !runNow) {
            Log.i(TAG, "QUEUE ui waiting screen=off charging=false");
            notifyNow("مهمة محتاجة الشاشة — بتستنى التليفون يبقى فاضي");
            handler.postDelayed(tick, 8000);
            return;
        }
        Log.i(TAG, "QUEUE ui start id=" + task.id + " charging=" + charging + " runNow=" + runNow);
        runUi(task);
    }

    // ----------------------------------------------------------- the tasks

    private void runNet(final TaskQueue.Task task) {
        task.status = "running";
        queue.update(task);
        new Thread(() -> {
            String result;
            boolean ok;
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(task.command).openConnection();
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("User-Agent", "small-assistant");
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
                String body = sb.toString().trim();
                File file = new File(getFilesDir(), "net-" + task.id + ".txt");
                FileOutputStream out = new FileOutputStream(file);
                out.write(body.getBytes(StandardCharsets.UTF_8));
                out.close();
                ok = code == 200 && body.length() > 0;
                result = "HTTP " + code + " · " + body.length() + " حرف · اتحفظ في " + file.getName();
            } catch (Exception e) {
                ok = false;
                result = "فشل: " + e.getClass().getSimpleName();
            }
            task.status = ok ? "done" : "failed";
            task.result = result;
            queue.update(task);
            Log.i(TAG, "QUEUE net " + task.status + " " + result);
            handler.postDelayed(tick, 800);
        }).start();
    }

    private void runUi(final TaskQueue.Task task) {
        queue.setRunNow(false);
        task.status = "running";
        queue.update(task);
        new CommandEngine(this).execute(task.command, new CommandEngine.Callback() {
            @Override
            public void onResult(String text) {
                // progress only — the final answer comes through onFinished
            }

            @Override
            public void onFinished(String result) {
                boolean ok = result != null && result.contains("✅");
                task.status = ok ? "done" : "failed";
                task.result = result == null ? "" : result.replace('\n', ' ');
                queue.update(task);
                Log.i(TAG, "QUEUE ui " + task.status + " " + oneLine(result));
                handler.postDelayed(tick, 1200);
            }
        });
    }

    private void finishQueue(String why) {
        String report = queue.report();
        queue.saveReport(report);
        Log.i(TAG, "QUEUE REPORT " + report + " · " + why);
        notifyNow("تقرير: " + report);
        running = false;
        handler.removeCallbacks(tick);
        stopSelf();
    }

    // ------------------------------------------------------------- the phone

    private boolean isScreenOn() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isInteractive();
    }

    private Intent battery() {
        return registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
    }

    private int batteryLevel() {
        Intent intent = battery();
        if (intent == null) {
            return 100;
        }
        int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, 100);
        int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        return scale <= 0 ? level : Math.round(level * 100f / scale);
    }

    private float batteryTemp() {
        Intent intent = battery();
        if (intent == null) {
            return 0f;
        }
        return intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10f;
    }

    private boolean isCharging() {
        Intent intent = battery();
        if (intent == null) {
            return false;
        }
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        return status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL;
    }

    private int hourNow() {
        return Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
    }

    // ------------------------------------------------------------ the notice

    private void startForegroundSafe(String text) {
        Notification notification = build(text);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_ID, notification);
        }
    }

    private Notification build(String text) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "طابور المهام",
                    NotificationManager.IMPORTANCE_LOW);
            manager.createNotificationChannel(channel);
        }
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setContentTitle("المساعد الصغير")
                .setContentText(text)
                .setSmallIcon(R.drawable.ic_spark)
                .setOngoing(true)
                .setContentIntent(open)
                .build();
    }

    private void notifyNow(String text) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) {
            return;
        }
        Notification notification = build(text);
        manager.notify(NOTIF_ID + 1, notification);
    }

    private static String oneLine(String text) {
        if (text == null) {
            return "";
        }
        String t = text.replace('\n', ' ').trim();
        return t.length() > 160 ? t.substring(0, 160) + "…" : t;
    }
}
