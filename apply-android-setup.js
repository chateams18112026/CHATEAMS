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

[
  path.join(resDir, 'drawable', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_background.xml')
].forEach(p => { if (fs.existsSync(p)) fs.unlinkSync(p); });

if (fs.existsSync(path.join(resDir, 'values'))) {
  fs.writeFileSync(
    path.join(resDir, 'values', 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D0D0D</color>\n</resources>\n',
    'utf8'
  );
}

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

// 2. Copy permanent debug keystore & append signingConfig + Credential Manager dependencies to android/app/build.gradle
if (fs.existsSync('chateams-debug.keystore')) {
  fs.copyFileSync('chateams-debug.keystore', 'android/app/chateams-debug.keystore');
  console.log('Copied permanent chateams-debug.keystore into android/app/.');
}

const appBuildGradle = 'android/app/build.gradle';
if (fs.existsSync(appBuildGradle)) {
  let gradle = fs.readFileSync(appBuildGradle, 'utf8');
  if (!gradle.includes('chateams-debug.keystore')) {
    gradle += `

android {
    signingConfigs {
        debug {
            storeFile file('chateams-debug.keystore')
            storePassword 'chateams1811'
            keyAlias 'chateams'
            keyPassword 'chateams1811'
        }
    }
}
`;
  }
  if (!gradle.includes('androidx.credentials:credentials:')) {
    gradle += `

dependencies {
    implementation "androidx.credentials:credentials:1.3.0"
    implementation "androidx.credentials:credentials-play-services-auth:1.3.0"
    implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"
}
`;
  }
  fs.writeFileSync(appBuildGradle, gradle, 'utf8');
  console.log('Updated android/app/build.gradle with permanent signingConfig + Credential Manager dependencies.');
}

// 3. Create official Capacitor Plugin: ChateamsAuthPlugin.java
const javaDir = 'android/app/src/main/java/com/chateams/app';
fs.mkdirSync(javaDir, { recursive: true });

const pluginJava = `package com.chateams.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.annotation.NonNull;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ChateamsAuth")
public class ChateamsAuthPlugin extends Plugin {
  private static final String GOOGLE_WEB_CLIENT_ID = "56399299650-d9fgjvannp5emf7ljtcqrj4dsbv3nmr2.apps.googleusercontent.com";
  private final ExecutorService authExecutor = Executors.newSingleThreadExecutor();

  @PluginMethod
  public void signInWithGoogle(final PluginCall call) {
    final Activity activity = getActivity();
    if (activity == null) {
      call.reject("Activity unavailable", "NO_ACTIVITY");
      return;
    }

    activity.runOnUiThread(() -> {
      try {
        CredentialManager credentialManager = CredentialManager.create(activity);
        GetSignInWithGoogleOption googleOption = new GetSignInWithGoogleOption.Builder(GOOGLE_WEB_CLIENT_ID)
          .build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
          .addCredentialOption(googleOption)
          .build();

        credentialManager.getCredentialAsync(
          activity,
          request,
          null,
          authExecutor,
          new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override
            public void onResult(@NonNull GetCredentialResponse result) {
              try {
                Credential credential = result.getCredential();
                if (credential instanceof CustomCredential &&
                    GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                  GoogleIdTokenCredential googleCred = GoogleIdTokenCredential.createFrom(credential.getData());
                  JSObject ret = new JSObject();
                  ret.put("idToken", googleCred.getIdToken());
                  ret.put("email", googleCred.getId());
                  ret.put("displayName", googleCred.getDisplayName() != null ? googleCred.getDisplayName() : "");
                  ret.put("photoUrl", googleCred.getProfilePictureUri() != null ? googleCred.getProfilePictureUri().toString() : "");
                  call.resolve(ret);
                } else {
                  call.reject("Unexpected credential type", "UNEXPECTED_CREDENTIAL");
                }
              } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Credential parse error", "PARSE_ERROR");
              }
            }

            @Override
            public void onError(@NonNull GetCredentialException e) {
              call.reject(e.getMessage() != null ? e.getMessage() : "Google Sign-In failed", e.getType());
            }
          }
        );
      } catch (Exception ex) {
        call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to launch Google Picker", "LAUNCH_ERROR");
      }
    });
  }

  @PluginMethod
  public void createNewGoogleAccount(final PluginCall call) {
    final Activity activity = getActivity();
    if (activity == null) {
      call.reject("Activity unavailable", "NO_ACTIVITY");
      return;
    }
    activity.runOnUiThread(() -> {
      try {
        Intent addAcc = new Intent(Settings.ACTION_ADD_ACCOUNT);
        addAcc.putExtra(Settings.EXTRA_ACCOUNT_TYPES, new String[]{"com.google"});
        activity.startActivity(addAcc);
        call.resolve();
      } catch (Exception ex) {
        try {
          Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse("https://accounts.google.com/signup"));
          activity.startActivity(browser);
          call.resolve();
        } catch (Exception ex2) {
          call.reject("Could not open account creation", "OPEN_FAILED");
        }
      }
    });
  }
}
`;
fs.writeFileSync(path.join(javaDir, 'ChateamsAuthPlugin.java'), pluginJava, 'utf8');
console.log('Created ChateamsAuthPlugin.java.');

// 4. Patch MainActivity.java: register ChateamsAuthPlugin BEFORE super.onCreate() so it is 100% available on page load!
const mainAct = path.join(javaDir, 'MainActivity.java');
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
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(ChateamsAuthPlugin.class);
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

    if (getBridge() != null && getBridge().getWebView() != null) {
      WebSettings ws = getBridge().getWebView().getSettings();
      ws.setMediaPlaybackRequiresUserGesture(false);
      ws.setJavaScriptEnabled(true);
      ws.setDomStorageEnabled(true);
      ws.setJavaScriptCanOpenWindowsAutomatically(true);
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

    if (chateamsBackCallback == null) {
      chateamsBackCallback = new OnBackPressedCallback(true) {
        @Override
        public void handleOnBackPressed() {
          if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
              "(function(){ try { return window.handleAndroidBack ? window.handleAndroidBack() : 'HANDLED'; } catch(e) { return 'HANDLED'; } })()",
              result -> {
                if ("\\"EXIT\\"".equals(result)) {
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
console.log('Patched MainActivity.java with registerPlugin(ChateamsAuthPlugin.class).');

// 5. Patch AndroidManifest.xml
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
