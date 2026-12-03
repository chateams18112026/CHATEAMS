const fs = require('fs');
const path = require('path');

function copyRecursiveSync(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const child of fs.readdirSync(src)) {
      copyRecursiveSync(path.join(src, child), path.join(dest, child));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function removeIfExists(targetPath) {
  try {
    if (fs.existsSync(targetPath)) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    }
  } catch (e) {}
}

const androidRes = path.join(__dirname, 'android', 'app', 'src', 'main', 'res');
const customRes = path.join(__dirname, 'android-res');

if (fs.existsSync(androidRes) && fs.existsSync(customRes)) {
  removeIfExists(path.join(androidRes, 'drawable', 'ic_launcher_background.xml'));
  removeIfExists(path.join(androidRes, 'drawable', 'ic_launcher_foreground.xml'));
  removeIfExists(path.join(androidRes, 'drawable-v24', 'ic_launcher_foreground.xml'));
  removeIfExists(path.join(androidRes, 'mipmap-anydpi-v26', 'ic_launcher.xml'));
  removeIfExists(path.join(androidRes, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'));

  copyRecursiveSync(customRes, androidRes);
  console.log('[CHATEAMS] Applied outer launcher icons to Android res/');
}

// 1. Inject required Android permissions (Notifications, Mic, Camera, Audio) into AndroidManifest.xml
const manifestPath = path.join(__dirname, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const requiredPerms = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.RECORD_AUDIO',
    'android.permission.CAMERA',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.VIBRATE',
    'android.permission.WAKE_LOCK'
  ];
  const toInsert = requiredPerms
    .filter(p => !manifest.includes(p))
    .map(p => `    <uses-permission android:name="${p}" />`)
    .join('\n');
  if (toInsert) {
    manifest = manifest.replace(/<application\b/, `${toInsert}\n\n    <application`);
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log('[CHATEAMS] Injected Notification, Mic & Camera permissions into AndroidManifest.xml');
  }
}

// 2. Patch MainActivity.java with runtime permissions + Android Back Button handler
const mainActivityPath = path.join(__dirname, 'android', 'app', 'src', 'main', 'java', 'com', 'chateams', 'app', 'MainActivity.java');
if (fs.existsSync(mainActivityPath)) {
  const mainActivitySrc = `package com.chateams.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestChateamsPermissions();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.evaluateJavascript(
                        "(function(){ return window.handleChateamsBackButton ? window.handleChateamsBackButton() : 'exit'; })();",
                        result -> {
                            if (result != null && result.contains("exit")) {
                                moveTaskToBack(true);
                            }
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    private void requestChateamsPermissions() {
        List<String> needed = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), 1001);
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivitySrc, 'utf8');
  console.log('[CHATEAMS] Patched MainActivity.java with Back button handler + runtime permissions');
}

// 3. Bump versionCode & versionName in android/app/build.gradle
const gradleFile = path.join(__dirname, 'android', 'app', 'build.gradle');
if (fs.existsSync(gradleFile)) {
  let gradle = fs.readFileSync(gradleFile, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 330');
  gradle = gradle.replace(/versionName\s+"[^"]*"/, 'versionName "3.3.0"');
  fs.writeFileSync(gradleFile, gradle, 'utf8');
  console.log('[CHATEAMS] Updated versionCode 330 & versionName 2.9.5 in build.gradle');
}
