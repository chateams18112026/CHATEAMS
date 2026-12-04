const fs = require('fs');
const path = require('path');

// 1. Copy all custom CHATEAMS monochrome launcher icons into Android res/mipmap-*
const resDir = 'android/app/src/main/res';
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
densities.forEach(d => {
  const srcD = path.join('icons', 'mipmap-' + d);
  const dstD = path.join(resDir, 'mipmap-' + d);
  if (fs.existsSync(srcD) && fs.existsSync(dstD)) {
    ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'].forEach(f => {
      const sp = path.join(srcD, f);
      if (fs.existsSync(sp)) fs.copyFileSync(sp, path.join(dstD, f));
    });
  }
});

// Set crisp solid #0D0D0D launcher background color
const bgXmlPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
if (fs.existsSync(path.join(resDir, 'values'))) {
  fs.writeFileSync(bgXmlPath, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D0D0D</color>\n</resources>\n', 'utf8');
}

// 2. Patch MainActivity.java: High-Importance NotificationChannel (with sound + vibration) + Runtime Permissions + Native OnBackPressedCallback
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

    // Create High-Importance Outside-App Notification Channel with Sound & Vibration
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

    // Request runtime permissions for Notifications, Camera & Microphone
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

    // Proper Native Back Button Dispatch
    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        if (getBridge() != null && getBridge().getWebView() != null) {
          getBridge().getWebView().evaluateJavascript(
            "(function(){ return window.handleAndroidBack ? window.handleAndroidBack() : false; })()",
            result -> { if ("false".equals(result)) finish(); }
          );
        } else {
          finish();
        }
      }
    });
  }
}
`;
  fs.writeFileSync(mainAct, javaCode, 'utf8');
  console.log('Patched MainActivity.java with NotificationChannel, Permissions & OnBackPressedCallback.');
}

// 3. Ensure all required AndroidManifest.xml permissions
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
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
  console.log('Updated AndroidManifest.xml permissions.');
}
