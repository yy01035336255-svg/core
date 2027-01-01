package com.smallassistant.app;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.PowerManager;

/**
 * The assistant never works on a locked phone: it does not wake it, does not try
 * to get past the PIN, and does not touch anything until the owner unlocks it.
 */
public final class LockState {

    private LockState() {
    }

    public static boolean isLocked(Context context) {
        KeyguardManager keyguard = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard != null && keyguard.isKeyguardLocked();
    }

    public static boolean isScreenOff(Context context) {
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return power != null && !power.isInteractive();
    }

    public static boolean canWork(Context context) {
        return !isLocked(context) && !isScreenOff(context);
    }

    public static String lockedMessage() {
        return "التليفون مقفول. أنا مش بشتغل على شاشة القفل — افتح التليفون الأول.";
    }
}
