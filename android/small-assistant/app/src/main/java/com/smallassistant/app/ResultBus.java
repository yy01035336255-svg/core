package com.smallassistant.app;

import java.util.concurrent.CopyOnWriteArrayList;

/** Small in-process channel so screens can report back to the floating assistant. */
public final class ResultBus {

    public interface Listener {
        void onMessage(String text);
    }

    private static final CopyOnWriteArrayList<Listener> LISTENERS = new CopyOnWriteArrayList<>();

    private ResultBus() {
    }

    public static void register(Listener listener) {
        if (listener != null && !LISTENERS.contains(listener)) {
            LISTENERS.add(listener);
        }
    }

    public static void unregister(Listener listener) {
        LISTENERS.remove(listener);
    }

    public static void publish(String text) {
        if (text == null) {
            return;
        }
        for (Listener listener : LISTENERS) {
            try {
                listener.onMessage(text);
            } catch (Exception ignored) {
            }
        }
    }
}
