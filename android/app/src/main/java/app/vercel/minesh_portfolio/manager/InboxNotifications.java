package app.vercel.minesh_portfolio.manager;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobScheduler;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.widget.Toast;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class InboxNotifications {
    private static final String API = "https://minesh-portfolio.vercel.app/api/";
    private static final String KEY = "minesh_push_secret";
    private static final String CHANNEL = "inbox";
    private static final int NOTICE = 4212;
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("inbox_notifications", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) { return prefs(c).contains("push_secret"); }
    static String status(Context c) { return enabled(c) ? "Push registration enabled." : "Push registration disabled."; }

    static boolean configured(Context c) {
        try { return !FirebaseApp.getApps(c).isEmpty(); }
        catch (RuntimeException failure) { return false; }
    }

    private static void initialize(Context c, JSONObject config) throws Exception {
        String project = config.getString("projectId");
        if (configured(c)) {
            if (!project.equals(FirebaseApp.getInstance().getOptions().getProjectId())) throw new IllegalStateException("Project mismatch");
            return;
        }
        FirebaseOptions options = new FirebaseOptions.Builder()
                .setApplicationId(config.getString("applicationId"))
                .setGcmSenderId(config.getString("senderId"))
                .setApiKey(config.getString("apiKey")).setProjectId(project).build();
        FirebaseApp.initializeApp(c, options);
    }

    static void initializeCached(Context c) {
        try {
            String config = prefs(c).getString("firebase_config", "");
            if (!config.isEmpty()) initialize(c, new JSONObject(config));
        } catch (Exception ignored) { }
    }

    private static SecretKey key() throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        if (keys.containsAlias(KEY)) return (SecretKey) keys.getKey(KEY, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private static String encrypt(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] data = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(data, Base64.NO_WRAP);
    }

    private static String secret(Context c) throws Exception {
        String[] parts = prefs(c).getString("push_secret", "").split(":");
        if (parts.length != 2) throw new IllegalStateException("Missing push registration");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    private static String fingerprint(String token) throws Exception {
        return Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
    }

    private static JSONObject request(String path, String method, String bearer, JSONObject body) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(API + path).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        conn.setRequestMethod(method);
        conn.setUseCaches(false);
        if (bearer != null) conn.setRequestProperty("Authorization", "Bearer " + bearer);
        try {
            if (body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = conn.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            }
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) throw new IllegalStateException("HTTP " + status);
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (out.size() + n > 65536) throw new IllegalStateException("Response too large");
                    out.write(buffer, 0, n);
                }
                return new JSONObject(out.toString("UTF-8"));
            }
        } finally { conn.disconnect(); }
    }

    static void enable(Activity activity, String username, String password) {
        Context c = activity.getApplicationContext();
        WORK.execute(() -> {
            try {
                JSONObject config = request("push-config", "GET", null, null);
                initialize(c, config);
                prefs(c).edit().putString("firebase_config", config.toString()).commit();
                activity.runOnUiThread(() -> enableConfigured(activity, username, password));
            } catch (Exception failure) {
                activity.runOnUiThread(() -> Toast.makeText(activity, "Firebase setup is incomplete on the server.", Toast.LENGTH_LONG).show());
            }
        });
    }

    private static void enableConfigured(Activity activity, String username, String password) {
        Context c = activity.getApplicationContext();
        try {
            FirebaseMessaging.getInstance().setAutoInitEnabled(true);
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (!task.isSuccessful() || task.getResult() == null) {
                    activity.runOnUiThread(() -> Toast.makeText(activity, "Could not register with Firebase.", Toast.LENGTH_LONG).show());
                    return;
                }
                String pushToken = task.getResult();
                WORK.execute(() -> {
                    String session = null;
                    try {
                        session = request("login", "POST", null, new JSONObject().put("username", username).put("password", password)).getString("token");
                        JSONObject result = request("push-subscription", "POST", session, new JSONObject().put("pushToken", pushToken));
                        prefs(c).edit().putString("push_secret", encrypt(result.getString("token")))
                                .putString("push_fingerprint", fingerprint(pushToken)).commit();
                        createChannel(c);
                        activity.runOnUiThread(() -> Toast.makeText(activity, "Push notifications enabled", Toast.LENGTH_LONG).show());
                    } catch (Exception failure) {
                        activity.runOnUiThread(() -> Toast.makeText(activity, "Could not enable push. Check admin sign-in and Firebase server setup.", Toast.LENGTH_LONG).show());
                    } finally {
                        if (session != null) try { request("logout", "POST", session, null); } catch (Exception ignored) { }
                    }
                });
            });
        } catch (RuntimeException failure) {
            Toast.makeText(activity, "Firebase could not start.", Toast.LENGTH_LONG).show();
        }
    }

    static void refresh(Context c, String pushToken) {
        Context app = c.getApplicationContext();
        WORK.execute(() -> {
            if (!enabled(app)) return;
            try {
                String fingerprint = fingerprint(pushToken);
                if (fingerprint.equals(prefs(app).getString("push_fingerprint", ""))) return;
                request("push-subscription/refresh", "POST", secret(app), new JSONObject().put("pushToken", pushToken));
                prefs(app).edit().putString("push_fingerprint", fingerprint).commit();
            } catch (Exception ignored) { }
        });
    }

    static void resume(Context c) {
        // Cancel polling jobs from older versions. Push delivery is handled by Firebase.
        try {
            JobScheduler jobs = c.getSystemService(JobScheduler.class);
            jobs.cancel(4210);
            jobs.cancel(4211);
        } catch (RuntimeException ignored) { }
        if (!enabled(c) || !configured(c)) return;
        try {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token -> refresh(c, token));
        } catch (RuntimeException ignored) { }
    }

    static void disable(Context c) {
        Context app = c.getApplicationContext();
        WORK.execute(() -> {
            String current = null;
            try { current = secret(app); } catch (Exception ignored) { }
            prefs(app).edit().remove("push_secret").remove("push_fingerprint").commit();
            if (current != null) try { request("push-subscription", "DELETE", current, null); } catch (Exception ignored) { }
            if (configured(app)) {
                try {
                    FirebaseMessaging.getInstance().setAutoInitEnabled(false);
                    FirebaseMessaging.getInstance().deleteToken();
                } catch (RuntimeException ignored) { }
            }
        });
    }

    private static void createChannel(Context c) {
        c.getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "Portfolio inbox", NotificationManager.IMPORTANCE_DEFAULT));
    }

    static boolean test(Context c) { return show(c, true); }
    static boolean show(Context c, boolean test) {
        try {
            NotificationManager manager = c.getSystemService(NotificationManager.class);
            if (manager == null || !manager.areNotificationsEnabled()) return false;
            createChannel(c);
            if (manager.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
            Intent intent = new Intent(c, MainActivity.class).putExtra("open_inbox", true)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent open = PendingIntent.getActivity(c, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification notification = new Notification.Builder(c, CHANNEL)
                    .setSmallIcon(R.drawable.inbox_notification).setContentTitle(test ? "Portfolio notification test" : "New portfolio enquiry")
                    .setContentText(test ? "Android inbox alerts are working." : "Someone sent a message through your contact form.")
                    .setContentIntent(open).setAutoCancel(true).build();
            manager.notify(test ? NOTICE + 1 : NOTICE, notification);
            return true;
        } catch (RuntimeException failure) { return false; }
    }
}
