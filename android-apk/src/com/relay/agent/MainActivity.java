package com.relay.agent;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.HashMap;
import java.util.Map;

/**
 * Relay — Native Android wrapper hosting the full Relay Social Media Agent UI
 * with standalone on-device operation and real Android OS runtime permissions.
 */
public class MainActivity extends Activity {
    private static final String CHANNEL_ID = "relay_alerts";
    private static final int FILE_CHOOSER_CODE = 1001;
    private static final int PERM_REQUEST_CODE = 2001;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingPermKey = null;

    private static final Map<String, String> PERM_MAP = new HashMap<>();
    static {
        PERM_MAP.put("device.microphone", Manifest.permission.RECORD_AUDIO);
        PERM_MAP.put("device.camera", Manifest.permission.CAMERA);
        PERM_MAP.put("device.geolocation", Manifest.permission.ACCESS_COARSE_LOCATION);
        if (Build.VERSION.SDK_INT >= 33) {
            PERM_MAP.put("device.notifications", Manifest.permission.POST_NOTIFICATIONS);
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannel();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#FAF9F6"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new RelayBridge(), "RelayNative");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    java.util.List<String> granted = new java.util.ArrayList<>();
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                            granted.add(res);
                        } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                                && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            granted.add(res);
                        }
                    }
                    if (!granted.isEmpty()) {
                        request.grant(granted.toArray(new String[0]));
                    } else {
                        request.deny();
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(
                    WebView wv,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_CODE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        setContentView(webView);
        webView.loadUrl("file:///android_asset/web/index.html");
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Relay Agent Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription("Alerts for sponsorship DMs, daily digests, and Kill Switch actions.");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private void notifyJsPermission(String key, boolean granted) {
        if (webView == null || key == null) return;
        String js = "window.__relayNativePermissionResult && window.__relayNativePermissionResult("
                + quote(key) + "," + granted + ");";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private static String quote(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERM_REQUEST_CODE && pendingPermKey != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            String key = pendingPermKey;
            pendingPermKey = null;
            notifyJsPermission(key, granted);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_CODE && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    public class RelayBridge {
        @JavascriptInterface
        public String getPermissionStatus(String permKey) {
            if ("device.notifications".equals(permKey) && Build.VERSION.SDK_INT < 33) {
                return "granted";
            }
            String androidPerm = PERM_MAP.get(permKey);
            if (androidPerm == null) return "prompt";
            int res = checkSelfPermission(androidPerm);
            return res == PackageManager.PERMISSION_GRANTED ? "granted" : "prompt";
        }

        @JavascriptInterface
        public void requestPermission(String permKey) {
            if ("device.notifications".equals(permKey) && Build.VERSION.SDK_INT < 33) {
                notifyJsPermission(permKey, true);
                return;
            }
            String androidPerm = PERM_MAP.get(permKey);
            if (androidPerm == null) {
                notifyJsPermission(permKey, true);
                return;
            }
            if (checkSelfPermission(androidPerm) == PackageManager.PERMISSION_GRANTED) {
                notifyJsPermission(permKey, true);
                return;
            }
            pendingPermKey = permKey;
            runOnUiThread(() -> requestPermissions(new String[]{androidPerm}, PERM_REQUEST_CODE));
        }

        @JavascriptInterface
        public void showNotification(String title, String body) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(MainActivity.this, CHANNEL_ID)
                    : new Notification.Builder(MainActivity.this);
            b.setSmallIcon(R.mipmap.ic_launcher)
             .setContentTitle(title)
             .setContentText(body)
             .setAutoCancel(true);
            nm.notify((int) (System.currentTimeMillis() & 0x7fffffff), b.build());
        }
    }
}
