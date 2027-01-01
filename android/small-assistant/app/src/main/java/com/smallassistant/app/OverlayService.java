package com.smallassistant.app;

import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Floating bubble above every app: drag it anywhere, talk to it, watch it pulse while it works. */
public class OverlayService extends Service implements ResultBus.Listener {

    public static final String CHANNEL_ID = "assistant_overlay";
    public static final String ACTION_SHOW_PANEL = "com.smallassistant.app.SHOW_PANEL";
    public static final String ACTION_REFRESH = "com.smallassistant.app.REFRESH";
    public static final String ACTION_RUN_COMMAND = "com.smallassistant.app.RUN_COMMAND";
    public static final String EXTRA_COMMAND = "command";
    private static final int NOTIFICATION_ID = 42;

    private WindowManager windowManager;
    private View bubbleView;
    private View ringView;
    private View iconView;
    private View panelView;
    private WindowManager.LayoutParams bubbleParams;
    private EditText input;
    private TextView logView;
    private ScrollView logScroll;
    private CommandEngine engine;
    private WakeWordListener wakeWord;
    private ObjectAnimator ringAnimator;
    private ObjectAnimator iconAnimator;
    private boolean bubbleVisible = true;
    private BroadcastReceiver screenReceiver;

    @Override
    public void onCreate() {
        super.onCreate();
        engine = new CommandEngine(this);
        startForeground(NOTIFICATION_ID, buildNotification());
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "لازم صلاحية الظهور فوق التطبيقات", Toast.LENGTH_LONG).show();
            stopSelf();
            return;
        }
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        addBubble();
        ResultBus.register(this);
        registerScreenReceiver();
        wakeWord = new WakeWordListener(this, this::onWakeWord);
        if (new SettingsStore(this).isListeningEnabled()) {
            wakeWord.start();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_RUN_COMMAND.equals(action)) {
                runCommand(intent.getStringExtra(EXTRA_COMMAND));
            } else if (ACTION_SHOW_PANEL.equals(action)) {
                showAssistant();
            } else if (ACTION_REFRESH.equals(action)) {
                refreshListening();
            }
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        ResultBus.unregister(this);
        stopPulse();
        if (wakeWord != null) {
            wakeWord.release();
            wakeWord = null;
        }
        if (screenReceiver != null) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (Exception ignored) {
            }
        }
        try {
            if (panelView != null && panelView.getParent() != null) {
                windowManager.removeView(panelView);
            }
            if (bubbleView != null && bubbleView.getParent() != null) {
                windowManager.removeView(bubbleView);
            }
        } catch (Exception ignored) {
        }
        panelView = null;
        bubbleView = null;
        super.onDestroy();
    }

    @Override
    public void onMessage(String text) {
        append("📷 " + text);
    }

    // ------------------------------------------------------ wake word / lock

    private void onWakeWord() {
        if (!LockState.canWork(this)) {
            return;
        }
        showAssistant();
        vibrate();
    }

    private void showAssistant() {
        if (!bubbleVisible) {
            setBubbleVisible(true);
        }
        if (panelView == null) {
            openPanel();
        }
        startPulse();
        new android.os.Handler(getMainLooper()).postDelayed(this::stopPulse, 2200);
    }

    private void refreshListening() {
        if (wakeWord == null) {
            return;
        }
        if (new SettingsStore(this).isListeningEnabled() && LockState.canWork(this)) {
            wakeWord.start();
        } else {
            wakeWord.stop();
        }
    }

    private void registerScreenReceiver() {
        screenReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent.getAction();
                if (Intent.ACTION_SCREEN_OFF.equals(action) || Intent.ACTION_USER_PRESENT.equals(action)
                        || Intent.ACTION_SCREEN_ON.equals(action)) {
                    boolean locked = !LockState.canWork(OverlayService.this);
                    setBubbleVisible(!locked);
                    if (wakeWord != null) {
                        if (locked) {
                            wakeWord.stop();
                        } else {
                            refreshListening();
                        }
                    }
                }
            }
        };
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenReceiver, filter);
        }
    }

    private void vibrate() {
        try {
            Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (vibrator != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(40, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    vibrator.vibrate(40);
                }
            }
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------- bubble

    private void addBubble() {
        bubbleParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        bubbleParams.gravity = Gravity.TOP | Gravity.START;
        android.util.DisplayMetrics metrics = getResources().getDisplayMetrics();
        bubbleParams.x = 0;
        bubbleParams.y = (int) (metrics.heightPixels * 0.35f);
        android.util.Log.i("SmallAssistant", "bubble at " + bubbleParams.x + "," + bubbleParams.y
                + " density " + metrics.density);

        bubbleView = LayoutInflater.from(this).inflate(R.layout.overlay_bubble, null);
        ringView = bubbleView.findViewById(R.id.bubbleRing);
        iconView = bubbleView.findViewById(R.id.bubbleIcon);

        bubbleView.setOnTouchListener(new View.OnTouchListener() {
            private float downX;
            private float downY;
            private int startX;
            private int startY;
            private boolean dragging;

            @Override
            public boolean onTouch(View view, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = event.getRawX();
                        downY = event.getRawY();
                        startX = bubbleParams.x;
                        startY = bubbleParams.y;
                        dragging = false;
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        int dx = (int) (event.getRawX() - downX);
                        int dy = (int) (event.getRawY() - downY);
                        if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
                            dragging = true;
                        }
                        if (dragging) {
                            bubbleParams.x = Math.max(0, startX + dx);
                            bubbleParams.y = Math.max(0, startY + dy);
                            try {
                                windowManager.updateViewLayout(bubbleView, bubbleParams);
                            } catch (Exception ignored) {
                            }
                        }
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                        if (!dragging) {
                            togglePanel();
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });

        try {
            windowManager.addView(bubbleView, bubbleParams);
            bubbleView.post(() -> {
                int[] location = new int[2];
                bubbleView.getLocationOnScreen(location);
                int centerX = location[0] + bubbleView.getWidth() / 2;
                int centerY = location[1] + bubbleView.getHeight() / 2;
                android.util.Log.i("SmallAssistant", "bubble center " + centerX + "," + centerY);
            });
        } catch (Exception e) {
            Toast.makeText(this, "مقدرتش أعرض البكرة", Toast.LENGTH_LONG).show();
            stopSelf();
        }
    }

    private void setBubbleVisible(boolean visible) {
        if (bubbleView == null || bubbleVisible == visible) {
            return;
        }
        bubbleView.setVisibility(visible ? View.VISIBLE : View.GONE);
        bubbleVisible = visible;
        if (!visible) {
            closePanel();
        }
    }

    /** A visible heartbeat: the ring breathes out while the assistant is working. */
    private void startPulse() {
        if (ringView == null || ringAnimator != null) {
            return;
        }
        ringAnimator = ObjectAnimator.ofPropertyValuesHolder(ringView,
                PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.9f),
                PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.9f),
                PropertyValuesHolder.ofFloat(View.ALPHA, 0.75f, 0f));
        ringAnimator.setDuration(950);
        ringAnimator.setRepeatCount(ValueAnimator.INFINITE);
        ringAnimator.start();

        iconAnimator = ObjectAnimator.ofPropertyValuesHolder(iconView,
                PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.12f),
                PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.12f),
                PropertyValuesHolder.ofFloat(View.ROTATION, 0f, 10f));
        iconAnimator.setDuration(420);
        iconAnimator.setRepeatMode(ValueAnimator.REVERSE);
        iconAnimator.setRepeatCount(ValueAnimator.INFINITE);
        iconAnimator.start();
    }

    private void stopPulse() {
        if (ringAnimator != null) {
            ringAnimator.cancel();
            ringAnimator = null;
        }
        if (iconAnimator != null) {
            iconAnimator.cancel();
            iconAnimator = null;
        }
        if (ringView != null) {
            ringView.setScaleX(1f);
            ringView.setScaleY(1f);
            ringView.setAlpha(0.75f);
        }
        if (iconView != null) {
            iconView.setScaleX(1f);
            iconView.setScaleY(1f);
            iconView.setRotation(0f);
        }
    }

    // -------------------------------------------------------------- panel

    private void togglePanel() {
        if (panelView != null) {
            closePanel();
        } else {
            if (!LockState.canWork(this)) {
                Toast.makeText(this, LockState.lockedMessage(), Toast.LENGTH_LONG).show();
                return;
            }
            openPanel();
        }
    }

    private void openPanel() {
        panelView = LayoutInflater.from(this).inflate(R.layout.overlay_panel, null);
        input = panelView.findViewById(R.id.panelInput);
        logView = panelView.findViewById(R.id.panelLog);
        logScroll = panelView.findViewById(R.id.panelLogScroll);

        panelView.findViewById(R.id.panelSend).setOnClickListener(v -> sendCommand());
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == android.view.inputmethod.EditorInfo.IME_ACTION_SEND
                    || (event != null && event.getKeyCode() == android.view.KeyEvent.KEYCODE_ENTER)) {
                sendCommand();
                return true;
            }
            return false;
        });
        panelView.findViewById(R.id.panelClose).setOnClickListener(v -> closePanel());
        panelView.findViewById(R.id.panelStop).setOnClickListener(v -> {
            closePanel();
            stopSelf();
        });

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.BOTTOM;
        params.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;

        try {
            windowManager.addView(panelView, params);
        } catch (Exception e) {
            panelView = null;
            Toast.makeText(this, "مقدرتش أفتح اللوحة", Toast.LENGTH_SHORT).show();
            return;
        }
        String wake = new SettingsStore(this).getWakeWord();
        append("قول أمرك، أو ناديني بكلمة «" + wake + "».");
        input.requestFocus();
    }

    private void closePanel() {
        if (panelView == null) {
            return;
        }
        try {
            windowManager.removeView(panelView);
        } catch (Exception ignored) {
        }
        panelView = null;
        input = null;
        logView = null;
        logScroll = null;
    }

    private void sendCommand() {
        if (input == null) {
            return;
        }
        String text = input.getText().toString().trim();
        if (text.isEmpty()) {
            return;
        }
        input.setText("");
        runCommand(text);
    }

    /** Same path a typed command takes: show the panel, echo it, run it, print the answer. */
    private void runCommand(String command) {
        if (command == null || command.trim().isEmpty()) {
            return;
        }
        if (panelView == null) {
            if (!bubbleVisible) {
                setBubbleVisible(true);
            }
            openPanel();
        }
        append("أنت: " + command.trim());
        startPulse();
        engine.execute(command.trim(), result -> {
            append(result);
            stopPulse();
        });
    }

    private void append(String text) {
        if (logView == null || text == null || text.isEmpty()) {
            return;
        }
        logView.append("\n" + text);
        if (logScroll != null) {
            logScroll.post(() -> logScroll.fullScroll(View.FOCUS_DOWN));
        }
    }

    // ------------------------------------------------------- notification

    private Notification buildNotification() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "المساعد الصغير", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("بكرة المساعد فوق التطبيقات");
            manager.createNotificationChannel(channel);
        }
        Intent open = new Intent(this, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getActivity(this, 0, open, flags);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        builder.setContentTitle("المساعد الصغير شغال")
                .setContentText("دوس على البكرة في أي تطبيق، أو ناديه بكلمة التنبيه")
                .setSmallIcon(R.drawable.ic_bubble)
                .setContentIntent(pending)
                .setOngoing(true);
        return builder.build();
    }
}
