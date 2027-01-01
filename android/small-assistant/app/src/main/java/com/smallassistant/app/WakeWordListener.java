package com.smallassistant.app;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;

/** Listens for the wake word the user chose in settings and calls back when it hears it. */
public class WakeWordListener {

    public interface Callback {
        void onWakeWord();
    }

    private final Context context;
    private final SettingsStore settings;
    private final Callback callback;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private boolean listening;
    private boolean enabled;
    private long lastTriggerAt;
    private int failures;

    public WakeWordListener(Context context, Callback callback) {
        this.context = context.getApplicationContext();
        this.settings = new SettingsStore(this.context);
        this.callback = callback;
    }

    public boolean isSupported() {
        return SpeechRecognizer.isRecognitionAvailable(context);
    }

    public void start() {
        enabled = true;
        if (recognizer == null) {
            if (!isSupported()) {
                return;
            }
            try {
                recognizer = SpeechRecognizer.createSpeechRecognizer(context);
                recognizer.setRecognitionListener(listener);
            } catch (Exception e) {
                recognizer = null;
                return;
            }
        }
        startListening();
    }

    public void stop() {
        enabled = false;
        listening = false;
        handler.removeCallbacksAndMessages(null);
        if (recognizer != null) {
            try {
                recognizer.cancel();
            } catch (Exception ignored) {
            }
        }
    }

    public void release() {
        stop();
        if (recognizer != null) {
            try {
                recognizer.destroy();
            } catch (Exception ignored) {
            }
            recognizer = null;
        }
    }

    private void startListening() {
        if (!enabled || listening || recognizer == null) {
            return;
        }
        if (LockState.isLocked(context)) {
            return;
        }
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG");
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        try {
            recognizer.startListening(intent);
            listening = true;
        } catch (Exception e) {
            listening = false;
            failures++;
        }
    }

    private void restartSoon() {
        listening = false;
        // back off instead of hammering the recognizer, which can freeze a slow phone
        long delay = Math.min(30000L, 1200L * (1L + failures));
        handler.postDelayed(this::startListening, delay);
    }

    private void handleHeard(String text) {
        if (text == null) {
            return;
        }
        String wake = TextUtil.normalize(settings.getWakeWord());
        if (wake.isEmpty() || !TextUtil.normalize(text).contains(wake)) {
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastTriggerAt < 5000) {
            return;
        }
        lastTriggerAt = now;
        callback.onWakeWord();
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override
        public void onReadyForSpeech(Bundle params) {
        }

        @Override
        public void onBeginningOfSpeech() {
        }

        @Override
        public void onRmsChanged(float rmsdB) {
        }

        @Override
        public void onBufferReceived(byte[] buffer) {
        }

        @Override
        public void onEndOfSpeech() {
        }

        @Override
        public void onError(int error) {
            failures++;
            restartSoon();
        }

        @Override
        public void onResults(Bundle results) {
            failures = 0;
            handleHeard(firstResult(results));
            restartSoon();
        }

        @Override
        public void onPartialResults(Bundle partialResults) {
            handleHeard(firstResult(partialResults));
        }

        @Override
        public void onEvent(int eventType, Bundle params) {
        }
    };

    private String firstResult(Bundle bundle) {
        if (bundle == null) {
            return null;
        }
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null || matches.isEmpty()) {
            return null;
        }
        return matches.get(0);
    }
}
