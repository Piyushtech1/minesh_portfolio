package app.vercel.minesh_portfolio.manager;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class InboxNotifications {
    private static final String API = "https://minesh-portfolio.vercel.app/api/";
    private static final String KEY = "minesh_inbox_token";
    private static final String CHANNEL = "inbox";
    private static final int PERIODIC = 4210, IMMEDIATE = 4211, NOTICE = 4212;
    static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("inbox_notifications", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) { return prefs(c).contains("token"); }
    static String status(Context c) {
        return prefs(c).getString("status", "Waiting for the first inbox check.");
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
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                + Base64.encodeToString(data, Base64.NO_WRAP);
    }

    private static String token(Context c) throws Exception {
        String[] parts = prefs(c).getString("token", "").split(":");
        if (parts.length != 2) throw new IllegalStateException("Missing notification token");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    private static final class RequestError extends Exception {
        final int status;
        RequestError(int status) { this.status = status; }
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
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) throw new RequestError(status);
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
            String session = null;
            try {
                JSONObject credentials = new JSONObject().put("username", username).put("password", password);
                session = request("login", "POST", null, credentials).getString("token");
                JSONObject result = request("inbox-notifications", "POST", session, null);
                String encrypted = encrypt(result.getString("token"));
                prefs(c).edit().putString("token", encrypted).putString("cursor", result.optString("cursor")).commit();
                resume(c);
                activity.runOnUiThread(() -> Toast.makeText(activity, "Inbox notifications enabled", Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                activity.runOnUiThread(() -> Toast.makeText(activity, "Could not enable notifications. Check your sign-in and connection.", Toast.LENGTH_LONG).show());
            } finally {
                if (session != null) try { request("logout", "POST", session, null); } catch (Exception ignored) { }
            }
        });
    }

    private static JobScheduler scheduler(Context c) { return c.getSystemService(JobScheduler.class); }

    static void resume(Context c) {
        if (!enabled(c)) return;
        try {
        ComponentName service = new ComponentName(c, InboxJobService.class);
        JobScheduler jobs = scheduler(c);
        if (jobs.getPendingJob(PERIODIC) == null) {
            jobs.schedule(new JobInfo.Builder(PERIODIC, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(15 * 60 * 1000L).setPersisted(true).build());
        }
        jobs.schedule(new JobInfo.Builder(IMMEDIATE, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setMinimumLatency(0).build());
        } catch (RuntimeException failure) {
            prefs(c).edit().putString("status", "Android could not schedule background checks.").apply();
        }
    }

    static void disable(Context c) {
        WORK.execute(() -> {
            String current = null;
            try { if (enabled(c)) current = token(c); } catch (Exception ignored) { }
            clear(c);
            if (current != null) try { request("inbox-notifications", "DELETE", current, null); } catch (Exception ignored) { }
        });
    }

    private static void clear(Context c) {
        prefs(c).edit().clear().commit();
        scheduler(c).cancel(PERIODIC);
        scheduler(c).cancel(IMMEDIATE);
        c.getSystemService(NotificationManager.class).cancel(NOTICE);
    }

    static void check(Context c) {
        if (!enabled(c)) return;
        try {
            JSONObject state = request("inbox-notifications", "GET", token(c), null);
            prefs(c).edit().putString("status", "Last checked at "
                    + android.text.format.DateFormat.getTimeFormat(c).format(new java.util.Date()) + ".").apply();
            String cursor = state.optString("cursor");
            String previous = prefs(c).getString("cursor", "");
            if (cursor.compareTo(previous) > 0) {
                if (state.optInt("unread") > 0 && !notifyAdmin(c, false)) return;
                prefs(c).edit().putString("cursor", cursor).commit();
            }
        } catch (RequestError e) {
            if (e.status == 401) clear(c);
            else prefs(c).edit().putString("status", "Server check failed (HTTP " + e.status + ").").apply();
        } catch (Exception ignored) {
            prefs(c).edit().putString("status", "Could not reach the server. Check your connection.").apply();
        }
    }

    static boolean test(Context c) { return notifyAdmin(c, true); }

    private static boolean notifyAdmin(Context c, boolean test) {
        try {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Portfolio inbox", NotificationManager.IMPORTANCE_DEFAULT));
            if (manager.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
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
