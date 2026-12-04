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

// Remove default Capacitor vector foregrounds that override our PNG icons on Android 8-15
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

// Point mipmap-anydpi-v26/ic_launcher.xml & ic_launcher_round.xml directly to custom CHATEAMS PNG foreground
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

// 2. Copy fixed debug keystore & patch android/app/build.gradle with permanent signingConfig + Credential Manager dependencies
if (fs.existsSync('chateams-debug.keystore')) {
  fs.copyFileSync('chateams-debug.keystore', 'android/app/chateams-debug.keystore');
  console.log('Copied permanent chateams-debug.keystore into android/app/.');
}

const appBuildGradle = 'android/app/build.gradle';
if (fs.existsSync(appBuildGradle)) {
  let gradle = fs.readFileSync(appBuildGradle, 'utf8');

  // Add permanent debug signingConfig so SHA-1 stays identical across every GitHub Actions build
  if (!gradle.includes('chateams-debug.keystore')) {
    const signingBlock = `    signingConfigs {
        debug {
            storeFile file('chateams-debug.keystore')
            storePassword 'chateams1811'
            keyAlias 'chateams'
            keyPassword 'chateams1811'
        }
    }
    buildTypes {`;
    gradle = gradle.replace(/\bbuildTypes\s*\{/, signingBlock.trim());
  }

  // Add Android Jetpack Credential Manager + Google Identity Services dependencies for Native 1-Tap Account Picker
  if (!gradle.includes('androidx.credentials:credentials:')) {
    const credDeps = `    implementation "androidx.credentials:credentials:1.3.0"
    implementation "androidx.credentials:credentials-play-services-auth:1.3.0"
    implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"
}`;
    const lastBrace = gradle.lastIndexOf('}');
    if (lastBrace !== -1) {
      // Insert inside dependencies { ... }
      const depIdx = gradle.indexOf('dependencies {');
      if (depIdx !== -1) {
        const depClose = gradle.indexOf('}', depIdx);
        if (depClose !== -1) {
          gradle = gradle.slice(0, depClose) + '\n    implementation "androidx.credentials:credentials:1.3.0"\n    implementation "androidx.credentials:credentials-play-services-auth:1.3.0"\n    implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"\n' + gradle.slice(depClose);
        }
      }
    }
  }
  fs.writeFileSync(appBuildGradle, gradle, 'utf8');
  console.log('Patched android/app/build.gradle with permanent signingConfig + Credential Manager dependencies.');
}

// 3. Patch MainActivity.java with:
//    - Native Android Google Account Picker (CredentialManager + GetSignInWithGoogleOption)
//    - Native Add/Create Google Account launcher (Settings.ACTION_ADD_ACCOUNT + Chrome fallback)
//    - WebChromeClient Camera & Mic grant + top-priority Back handler + NotificationChannel
const mainAct = 'android/app/src/main/java/com/chateams/app/MainActivity.java';
if (fs.existsSync(mainAct)) {
  const javaCode = `package com.chateams.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.BridgeActivity;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
  private static final String GOOGLE_WEB_CLIENT_ID = "56399299650-d9fgjvannp5emf7ljtcqrj4dsbv3nmr2.apps.googleusercontent.com";
  private OnBackPressedCallback chateamsBackCallback;
  private boolean nativeAuthAttached = false;
  private final ExecutorService authExecutor = Executors.newSingleThreadExecutor();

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

  private void dispatchJs(final String js) {
    runOnUiThread(() -> {
      if (getBridge() != null && getBridge().getWebView() != null) {
        getBridge().getWebView().evaluateJavascript(js, null);
      }
    });
  }

  private void notifyAuthError(String code, String message) {
    try {
      JSONObject err = new JSONObject();
      err.put("code", code != null ? code : "ERROR");
      err.put("message", message != null ? message : "Sign-in failed");
      dispatchJs("window.onNativeGoogleSignInError && window.onNativeGoogleSignInError(" + err.toString() + ");");
    } catch (Exception ignored) {}
  }

  public class NativeAuthBridge {
    @JavascriptInterface
    public void signInWithGoogle() {
      runOnUiThread(() -> {
        try {
          CredentialManager credentialManager = CredentialManager.create(MainActivity.this);
          GetSignInWithGoogleOption googleOption = new GetSignInWithGoogleOption.Builder(GOOGLE_WEB_CLIENT_ID)
            .build();
          GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(googleOption)
            .build();

          credentialManager.getCredentialAsync(
            MainActivity.this,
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
                    JSONObject payload = new JSONObject();
                    payload.put("idToken", googleCred.getIdToken());
                    payload.put("email", googleCred.getId());
                    payload.put("displayName", googleCred.getDisplayName() != null ? googleCred.getDisplayName() : "");
                    payload.put("photoUrl", googleCred.getProfilePictureUri() != null ? googleCred.getProfilePictureUri().toString() : "");
                    dispatchJs("window.onNativeGoogleSignInSuccess && window.onNativeGoogleSignInSuccess(" + payload.toString() + ");");
                  } else {
                    notifyAuthError("UNEXPECTED_CREDENTIAL", "Unexpected credential type returned.");
                  }
                } catch (Exception ex) {
                  notifyAuthError("PARSE_ERROR", ex.getMessage());
                }
              }

              @Override
              public void onError(@NonNull GetCredentialException e) {
                notifyAuthError(e.getType(), e.getMessage());
              }
            }
          );
        } catch (Exception ex) {
          notifyAuthError("LAUNCH_ERROR", ex.getMessage());
        }
      });
    }

    @JavascriptInterface
    public void createNewGoogleAccount() {
      runOnUiThread(() -> {
        try {
          Intent addAcc = new Intent(Settings.ACTION_ADD_ACCOUNT);
          addAcc.putExtra(Settings.EXTRA_ACCOUNT_TYPES, new String[]{"com.google"});
          startActivity(addAcc);
        } catch (Exception ex) {
          try {
            Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse("https://accounts.google.com/signup"));
            startActivity(browser);
          } catch (Exception ignored) {}
        }
      });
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
      String cleanUa = ws.getUserAgentString().replace("; wv", "").replace("Version/4.0 ", "");
      ws.setUserAgentString(cleanUa);
      CookieManager cm = CookieManager.getInstance();
      cm.setAcceptCookie(true);
      cm.setAcceptThirdPartyCookies(getBridge().getWebView(), true);
      if (!nativeAuthAttached) {
        getBridge().getWebView().addJavascriptInterface(new NativeAuthBridge(), "ChateamsNativeAuth");
        nativeAuthAttached = true;
      }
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
  console.log('Patched MainActivity.java with Native Android Google Account Picker + Create Account launcher.');
}

// 4. Patch AndroidManifest.xml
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
