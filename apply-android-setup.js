const fs = require('fs');
const path = require('path');

const resDir = 'android/app/src/main/res';

// 1. Copy all custom CHATEAMS monochrome launcher PNGs into mipmap-*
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

// Remove default Capacitor vector foregrounds that override our PNG icons on Android 8-15!
[
  path.join(resDir, 'drawable', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_background.xml')
].forEach(p => { if (fs.existsSync(p)) fs.unlinkSync(p); });

// Set solid #0D0D0D adaptive icon background color
if (fs.existsSync(path.join(resDir, 'values'))) {
  fs.writeFileSync(
    path.join(resDir, 'values', 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D0D0D</color>\n</resources>\n',
    'utf8'
  );
}

// Point mipmap-anydpi-v26/ic_launcher.xml & ic_launcher_round.xml directly to our custom CHATEAMS PNG foreground!
const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
fs.mkdirSync(anydpiDir, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
console.log('Installed CHATEAMS Adaptive Launcher Icon for Android 8-15.');

// 2. Patch MainActivity.java:
//    - Grant WebView Camera & Mic PermissionRequest (FIXES Video Call & Circular Video Note camera!)
//    - Register OnBackPressedCallback in onStart() so it ALWAYS takes priority over Capacitor!
//    - Create High-Importance NotificationChannel with sound & vibration
const mainAct = 'android/app/src/main/java/com/chateams/app/MainActivity.java';
if (fs.existsSync(mainAct)) {
  const javaCode = `package com.chateams.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private OnBackPressedCallback chateamsBackCallback;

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
  }

  @Override
  public void onStart() {
    super.onStart();

    // 1. Grant WebView getUserMedia() Camera & Mic permissions + allow autoplay for Video Calls & Circular Video Notes!
    if (getBridge() != null && getBridge().getWebView() != null) {
      WebSettings ws = getBridge().getWebView().getSettings();
      ws.setMediaPlaybackRequiresUserGesture(false);
      ws.setJavaScriptEnabled(true);
      ws.setDomStorageEnabled(true);
      ws.setJavaScriptCanOpenWindowsAutomatically(true);
      String cleanUa = ws.getUserAgentString().replace("; wv", "").replace("Version/4.0 ", "");
      ws.setUserAgentString(cleanUa);
      CookieManager cm = CookieManager.getInstance();
      cm.setAcceptCookie(true);
      cm.setAcceptThirdPartyCookies(getBridge().getWebView(), true);
      getBridge().getWebView().setWebChromeClient(new WebChromeClient() {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
          runOnUiThread(() -> request.grant(request.getResources()));
        }
      });
    }

    // 2. Register Back Button Callback in onStart() so it sits on TOP of Capacitor's internal handler!
    if (chateamsBackCallback == null) {
      chateamsBackCallback = new OnBackPressedCallback(true) {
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
      };
      getOnBackPressedDispatcher().addCallback(this, chateamsBackCallback);
    }
  }
}
`;
  fs.writeFileSync(mainAct, javaCode, 'utf8');
  console.log('Patched MainActivity.java with WebChromeClient camera/mic grant + top-priority Back handler.');
}

// 3. Patch AndroidManifest.xml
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
  console.log('Updated AndroidManifest.xml.');
}
