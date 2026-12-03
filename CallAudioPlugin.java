package com.chateams.app;

import android.content.Context;
import android.media.AudioManager;
import android.os.PowerManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CallAudio")
public class CallAudioPlugin extends Plugin {
    private PowerManager.WakeLock proximityLock;

    @PluginMethod
    public void setAudioMode(PluginCall call) {
        boolean speakerOn = Boolean.TRUE.equals(call.getBoolean("speaker", false));
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        am.setMode(AudioManager.MODE_IN_COMMUNICATION);
        am.setSpeakerphoneOn(speakerOn);

        if (!speakerOn) {
            enableProximitySensor();
        } else {
            disableProximitySensor();
        }
        call.resolve();
    }

    @PluginMethod
    public void resetAudio(PluginCall call) {
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        am.setMode(AudioManager.MODE_NORMAL);
        am.setSpeakerphoneOn(false);
        disableProximitySensor();
        call.resolve();
    }

    private void enableProximitySensor() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (proximityLock == null && pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
            proximityLock = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "CHATEAMS:ProximityLock");
        }
        if (proximityLock != null && !proximityLock.isHeld()) {
            proximityLock.acquire();
        }
    }

    private void disableProximitySensor() {
        if (proximityLock != null && proximityLock.isHeld()) {
            proximityLock.release();
        }
    }
}
