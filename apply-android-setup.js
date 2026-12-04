const fs = require('fs');
const path = require('path');

// 1. Copy all custom CHATEAMS monochrome launcher icons into Android res/mipmap-*
const resDir = 'android/app/src/main/res';
['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].forEach(d => {
  const srcD = path.join('icons', 'mipmap-' + d);
  const dstD = path.join(resDir, 'mipmap-' + d);
  if (fs.existsSync(srcD) && fs.existsSync(dstD)) {
    ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'].forEach(f => {
      const sp = path.join(srcD, f);
      if (fs.existsSync(sp)) fs.copyFileSync(sp, path.join(dstD, f));
    });
  }
});
if (fs.existsSync(path.join(resDir, 'values'))) {
  fs.writeFileSync(path.join(resDir, 'values', 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D0D0D</color>\n</resources>\n', 'utf8');
}

// 2. Patch MainActivity.java: Bulletproof Native Back Button (NEVER closes app unless JS returns "EXIT" on double-back at Home!)
const mainAct = 'android/app/src/main/java/com/chateams/app/MainActivity.java';
if (fs.existsSync(mainAct)) {
  const javaCode = `package com.chateams.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      NotificationChannel ch = new NotificationChannel(
        "chateams_messages",
        "CHATEAMS Messages & Calls",
        NotificationManager.IMPORTANCE_HIGH
      );
      ch.setDescription("Incoming CHATEAMS messages and call alerts");
      ch.enableVibration(true);
      NotificationManager nm = getSystemService(NotificationManager.class);
      if (nm != null) nm.createNotificationChannel(ch);
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ActivityCompat.requestPermissions(this, new String[]{
        Manifest.permission.POST_NOTIFICATIONS,
        Manifest.permission.CAMERA,
        Manifest.permission.RECORD_AUDIO,
        Manifest.permission.MODIFY_AUDIO_SETTINGS
      }, 101);
    } else {
      ActivityCompat.requestPermissions(this, new String[]{
        Manifest.permission.CAMERA,
        Manifest.permission.RECORD_AUDIO,
        Manifest.permission.MODIFY_AUDIO_SETTINGS
      }, 101);
    }

    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        if (getBridge() != null && getBridge().getWebView() != null) {
          getBridge().getWebView().evaluateJavascript(
            "(function(){ try { return window.handleAndroidBack ? window.handleAndroidBack() : 'HANDLED'; } catch(e) { return 'HANDLED'; } })()",
            result -> {
              if ("\"EXIT\"".equals(result)) {
                finish();
              }
            }
          );
        }
      }
    });
  }
}
`;
  fs.writeFileSync(mainAct, javaCode, 'utf8');
  console.log('Patched MainActivity.java with bulletproof double-back EXIT guard.');
}

// 3. Patch AndroidManifest.xml: disable Android 14+ predictive back bypass + add permissions
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (!xml.includes('enableOnBackInvokedCallback')) {
    xml = xml.replace('<application', '<application android:enableOnBackInvokedCallback="false"');
  }
  [
    'android.permission.INTERNET',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.VIBRATE',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS'
  ].forEach(p => {
    if (!xml.includes(p)) xml = xml.replace('<application', `    <uses-permission android:name="${p}" />\n    <application`);
  });
  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('Updated AndroidManifest.xml with enableOnBackInvokedCallback=false + permissions.');
}
