package com.smallassistant.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

/** Setup screen: one-tap accessibility, permissions, quick commands and the live log. */
public class MainActivity extends AppCompatActivity {

    private static final int REQUEST_MIC = 88;

    private TextView statusText;
    private EditText commandInput;
    private TextView commandResult;
    private EditText apiKey;
    private EditText endpoint;
    private EditText model;
    private EditText wakeWord;
    private CheckBox listenSwitch;
    private SettingsStore settings;
    private CommandEngine engine;
    private TaskQueue queue;
    private TextView queueText;
    private EditText winFrom;
    private EditText winTo;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        settings = new SettingsStore(this);
        engine = new CommandEngine(this);

        statusText = findViewById(R.id.statusText);
        commandInput = findViewById(R.id.commandInput);
        commandResult = findViewById(R.id.commandResult);
        apiKey = findViewById(R.id.apiKey);
        endpoint = findViewById(R.id.endpoint);
        model = findViewById(R.id.model);
        wakeWord = findViewById(R.id.wakeWord);
        listenSwitch = findViewById(R.id.listenSwitch);

        endpoint.setText(settings.getEndpoint());
        model.setText(settings.getModel());
        wakeWord.setText(settings.getWakeWord());
        listenSwitch.setChecked(settings.isListeningEnabled());
        if (settings.hasKey()) {
            apiKey.setHint("المفتاح محفوظ (اكتب مفتاح جديد لتغييره)");
        }

        // One tap: opens the accessibility page of this app itself, so the switch is one toggle away.
        findViewById(R.id.btnAccessibility).setOnClickListener(v -> openAccessibilityPage());

        findViewById(R.id.btnOverlay).setOnClickListener(v -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getPackageName()));
                try {
                    startActivity(intent);
                } catch (Exception e) {
                    Toast.makeText(this, "افتح الإعدادات يدويًا: التطبيقات > خصائص خاصة", Toast.LENGTH_LONG).show();
                }
            }
        });

        findViewById(R.id.btnMic).setOnClickListener(v -> {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                    == PackageManager.PERMISSION_GRANTED) {
                Toast.makeText(this, "صلاحية المايك مسموحة", Toast.LENGTH_SHORT).show();
                return;
            }
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_MIC);
        });

        findViewById(R.id.btnStart).setOnClickListener(v -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
                Toast.makeText(this, "فعّل «الظهور فوق التطبيقات» الأول", Toast.LENGTH_LONG).show();
                return;
            }
            saveSettings(false);
            Intent service = new Intent(this, OverlayService.class);
            ContextCompat.startForegroundService(this, service);
            Toast.makeText(this, "المساعد اشتغل — البكرة ظهرت", Toast.LENGTH_SHORT).show();
        });

        findViewById(R.id.btnStop).setOnClickListener(v -> {
            stopService(new Intent(this, OverlayService.class));
            Toast.makeText(this, "المساعد وقف", Toast.LENGTH_SHORT).show();
        });

        findViewById(R.id.btnRun).setOnClickListener(v -> runTypedCommand());

        findViewById(R.id.chipA).setOnClickListener(v -> runQuick(getString(R.string.chip_a)));
        findViewById(R.id.chipB).setOnClickListener(v -> runQuick(getString(R.string.chip_b)));
        findViewById(R.id.chipC).setOnClickListener(v -> runQuick(getString(R.string.chip_c)));

        queue = new TaskQueue(this);
        queueText = findViewById(R.id.queueText);
        winFrom = findViewById(R.id.winFrom);
        winTo = findViewById(R.id.winTo);
        winFrom.setText(String.valueOf(queue.windowFrom()));
        winTo.setText(String.valueOf(queue.windowTo()));

        findViewById(R.id.btnAddNet).setOnClickListener(v -> {
            queue.add(TaskQueue.KIND_NET, "جلب صفحة من النت", "https://api.github.com/zen");
            showQueue();
        });
        findViewById(R.id.btnAddUi).setOnClickListener(v -> {
            queue.add(TaskQueue.KIND_UI, "افتح الإعدادات واضغط البطارية", "افتح الإعدادات واضغط البطارية");
            showQueue();
        });
        findViewById(R.id.btnQueueStart).setOnClickListener(v -> startQueue(WorkerService.ACTION_START));
        findViewById(R.id.btnQueueStop).setOnClickListener(v -> startQueue(WorkerService.ACTION_STOP));
        findViewById(R.id.btnRunNow).setOnClickListener(v -> startQueue(WorkerService.ACTION_NOW));
        findViewById(R.id.btnWindowAll).setOnClickListener(v -> {
            queue.setWindow(0, 0);
            winFrom.setText("0");
            winTo.setText("0");
            showQueue();
        });
        findViewById(R.id.btnWindowNight).setOnClickListener(v -> {
            queue.setWindow(2, 6);
            winFrom.setText("2");
            winTo.setText("6");
            showQueue();
        });
        findViewById(R.id.btnSaveWindow).setOnClickListener(v -> {
            queue.setWindow(readHour(winFrom, 2), readHour(winTo, 6));
            showQueue();
            Toast.makeText(this, "النافذة: " + queue.windowText(), Toast.LENGTH_SHORT).show();
        });

        findViewById(R.id.btnSaveKey).setOnClickListener(v -> {
            saveSettings(true);
            Toast.makeText(this, "تم الحفظ", Toast.LENGTH_SHORT).show();
        });

        String incoming = getIntent() == null ? null : getIntent().getStringExtra("cmd");
        if (incoming != null && !incoming.trim().isEmpty()) {
            runQuick(incoming.trim());
        }
    }

    private int readHour(EditText field, int fallback) {
        try {
            int value = Integer.parseInt(field.getText().toString().trim());
            return Math.max(0, Math.min(23, value));
        } catch (Exception e) {
            return fallback;
        }
    }

    private void startQueue(String action) {
        Intent intent = new Intent(this, WorkerService.class).setAction(action);
        try {
            if (WorkerService.ACTION_STOP.equals(action)) {
                startService(intent);
            } else {
                ContextCompat.startForegroundService(this, intent);
            }
        } catch (Exception e) {
            Toast.makeText(this, "مقدرتش أشغّل الطابور: " + e.getClass().getSimpleName(),
                    Toast.LENGTH_LONG).show();
        }
        showQueue();
    }

    private void showQueue() {
        if (queueText == null || queue == null) {
            return;
        }
        StringBuilder sb = new StringBuilder();
        sb.append("النافذة الليلية: ").append(queue.windowText()).append('\n');
        int queued = queue.count("queued");
        int running = queue.count("running");
        int done = queue.count("done");
        int failed = queue.count("failed");
        sb.append("الطابور: ").append(queued).append(" مستنية · ").append(running).append(" شغالة · ")
                .append(done).append(" خلصت · ").append(failed).append(" فشلت\n");
        for (TaskQueue.Task t : queue.all()) {
            sb.append("• ").append(t.title).append(" — ").append(t.status);
            if (!t.result.isEmpty()) {
                sb.append(" · ").append(t.result.length() > 60 ? t.result.substring(0, 60) + "…" : t.result);
            }
            sb.append('\n');
        }
        String report = queue.lastReport();
        if (!report.isEmpty()) {
            sb.append("آخر تقرير: ").append(report);
        }
        queueText.setText(sb.toString().trim());
    }

    private void openAccessibilityPage() {
        try {
            Intent intent = new Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS");
            intent.putExtra(Intent.EXTRA_COMPONENT_NAME,
                    new ComponentName(this, AssistantAccessibilityService.class));
            startActivity(intent);
            Toast.makeText(this, "دوس على المفتاح اللي فوق يمين وخلاص", Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
                Toast.makeText(this, "اختار «المساعد الصغير» وفعّلها", Toast.LENGTH_LONG).show();
            } catch (Exception ignored) {
                Toast.makeText(this, "افتح الإعدادات يدويًا: إمكانية الوصول", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void runQuick(String command) {
        commandInput.setText(command);
        start(command);
    }

    private void runTypedCommand() {
        String text = commandInput.getText().toString().trim();
        if (text.isEmpty()) {
            return;
        }
        start(text);
    }

    /**
     * Steps out of the way first: the sentence is about the app the user was in,
     * so our own screen goes to the back and that app comes forward before the
     * first tap. Nobody is asked which app they meant.
     */
    private void start(String command) {
        commandResult.setText("…");
        moveTaskToBack(true);
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                () -> engine.execute(command, this::showResult), 900);
    }

    private void showResult(String result) {
        commandResult.setText(result);
    }

    private void saveSettings(boolean notifyService) {
        String key = apiKey.getText().toString().trim();
        if (!key.isEmpty()) {
            settings.setApiKey(key);
            apiKey.setText("");
            apiKey.setHint("المفتاح محفوظ (اكتب مفتاح جديد لتغييره)");
        }
        settings.setEndpoint(endpoint.getText().toString());
        settings.setModel(model.getText().toString());
        settings.setWakeWord(wakeWord.getText().toString());
        settings.setListeningEnabled(listenSwitch.isChecked());
        if (notifyService) {
            Intent refresh = new Intent(this, OverlayService.class);
            refresh.setAction(OverlayService.ACTION_REFRESH);
            try {
                startService(refresh);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions,
                                           @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_MIC) {
            boolean granted = grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            Toast.makeText(this, granted ? "تم السماح للمايك" : "المايك مرفوض — كلمة التنبيه مش هتشتغل",
                    Toast.LENGTH_LONG).show();
            refreshStatus();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatus();
        showQueue();
    }

    private void refreshStatus() {
        boolean access = AssistantAccessibilityService.isReady() || accessibilityEnabledInSettings();
        boolean overlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
        boolean mic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        boolean camera = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED;
        statusText.setText("صلاحية الوصول: " + (access ? "شغالة ✅" : "مقفولة ❌")
                + "\nالظهور فوق التطبيقات: " + (overlay ? "مسموح ✅" : "مرفوض ❌")
                + "\nالمايك (كلمة التنبيه): " + (mic ? "مسموح ✅" : "مرفوض ❌")
                + "\nالكاميرا: " + (camera ? "مسموح ✅" : "لسه متطلبتش ❌")
                + "\nكلمة التنبيه: " + (listenSwitch.isChecked() ? "السماع شغال ✅" : "السماع مقفول ⏸")
                + "\nالفهم العميق: " + (settings.hasKey() ? "مفتاح محفوظ ✅" : "من غير مفتاح (الأوامر المحلية شغالة)"));
    }

    private boolean accessibilityEnabledInSettings() {
        String enabled = Settings.Secure.getString(getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        return enabled != null && enabled.contains(getPackageName() + "/");
    }
}
