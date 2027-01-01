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

        findViewById(R.id.btnSaveKey).setOnClickListener(v -> {
            saveSettings(true);
            Toast.makeText(this, "تم الحفظ", Toast.LENGTH_SHORT).show();
        });

        String incoming = getIntent() == null ? null : getIntent().getStringExtra("cmd");
        if (incoming != null && !incoming.trim().isEmpty()) {
            runQuick(incoming.trim());
        }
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
