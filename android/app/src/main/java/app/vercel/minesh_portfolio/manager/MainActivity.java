package app.vercel.minesh_portfolio.manager;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.SubMenu;
import android.view.WindowInsets;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.PopupMenu;
import android.widget.TextView;
import android.widget.Toast;

import java.util.LinkedHashSet;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final String HOST = "minesh-portfolio.vercel.app";
    private static final String HOME = "https://" + HOST + "/#/";
    private static final String[] ROUTES = {"", "about", "projects", "images", "videos", "services", "contact"};
    private static final int[] PAGE_NAMES = {R.string.home, R.string.about, R.string.projects,
            R.string.images, R.string.videos, R.string.services, R.string.contact};
    private static final String[] ADMIN_TABS = {"overview", "profile", "pages", "projects", "images", "videos", "services", "messages", "account"};
    private static final String[] ADMIN_NAMES = {"Overview", "Profile", "Pages", "Projects", "Images", "Videos", "Services", "Inbox", "Security"};
    private static final int PICK_UPLOAD = 100;
    private static final String[] UPLOAD_TYPES = {
            "image/png", "image/jpeg", "image/gif", "image/webp",
            "video/mp4", "video/webm", "application/pdf"
    };
    private FrameLayout root, pages;
    private ProgressBar loading;
    private Page admin, preview;
    private View webFailure;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private ValueCallback<Uri[]> fileCallback;
    private static final int NOTIFICATION_PERMISSION = 101;
    private boolean permissionForTest;
    private final Set<String> accepted = new LinkedHashSet<>();
    private final Handler inboxHandler = new Handler(Looper.getMainLooper());
    private final Runnable inboxCheck = new Runnable() {
        @Override public void run() {
            if (InboxNotifications.enabled(MainActivity.this)) {
                InboxNotifications.WORK.execute(() -> InboxNotifications.check(getApplicationContext()));
                inboxHandler.postDelayed(this, 30000);
            }
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        root = findViewById(R.id.root);
        pages = findViewById(R.id.pages);
        loading = findViewById(R.id.loading);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                findViewById(R.id.tabs).setVisibility(windowInsets.isVisible(WindowInsets.Type.ime())
                        ? View.GONE : View.VISIBLE);
                return WindowInsets.CONSUMED;
            });
            root.requestApplyInsets();
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        findViewById(R.id.menu).setOnClickListener(v -> {
            PopupMenu menu = new PopupMenu(this, v);
            SubMenu review = menu.getMenu().addSubMenu(0, 101, 0, R.string.review);
            for (int i = 0; i < ROUTES.length; i++) {
                review.add(0, i + 2, i, PAGE_NAMES[i]).setCheckable(true)
                        .setChecked(preview != null && pageIndex(preview.web.getUrl()) == i);
            }
            SubMenu management = menu.getMenu().addSubMenu(0, 1, 1, R.string.manage);
            for (int i = 0; i < ADMIN_TABS.length; i++) management.add(0, 200 + i, i, ADMIN_NAMES[i]);
            menu.getMenu().add(0, 100, 100, R.string.inbox_notifications);
            menu.setOnMenuItemClickListener(item -> {
                if (item.getItemId() >= 200 && item.getItemId() < 200 + ADMIN_TABS.length) {
                    if (showAdmin()) admin.navigate(HOME + "admin?tab=" + ADMIN_TABS[item.getItemId() - 200]);
                } else if (item.getItemId() == 100) notificationSettings();
                else if (item.getItemId() >= 2) showPage(item.getItemId() - 2);
                return true;
            });
            menu.show();
        });
        if (getIntent().getBooleanExtra("open_inbox", false)) {
            if (showAdmin()) admin.navigate(HOME + "admin?tab=messages");
        }
        else showPage(0);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra("open_inbox", false)) {
            if (showAdmin()) admin.navigate(HOME + "admin?tab=messages");
        }
    }

    private void notificationSettings() {
        boolean enabled = InboxNotifications.enabled(this);
        new AlertDialog.Builder(this).setTitle(enabled ? "Inbox notifications · On\n" + InboxNotifications.status(this)
                        : "Inbox notifications · Off")
                .setItems(enabled
                                ? new String[]{"Send test notification", "Check inbox now", "Android notification settings", "Disable notifications"}
                                : new String[]{"Enable inbox checks", "Send test notification", "Android notification settings"},
                        (dialog, which) -> {
                            if (enabled) {
                                if (which == 0) requestNotificationAction(true);
                                else if (which == 1) checkInboxNow();
                                else if (which == 2) openNotificationSettings();
                                else InboxNotifications.disable(this);
                            } else {
                                if (which == 0) requestNotificationAction(false);
                                else if (which == 1) requestNotificationAction(true);
                                else openNotificationSettings();
                            }
                        }).setNegativeButton(android.R.string.cancel, null).show();
    }

    private void requestNotificationAction(boolean test) {
        permissionForTest = test;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION);
            return;
        }
        if (test) { testNotification(); return; }
        android.widget.LinearLayout fields = new android.widget.LinearLayout(this);
        fields.setOrientation(android.widget.LinearLayout.VERTICAL);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        fields.setPadding(pad, 0, pad, 0);
        android.widget.EditText username = new android.widget.EditText(this);
        username.setHint("Admin username");
        username.setSingleLine(true);
        android.widget.EditText password = new android.widget.EditText(this);
        password.setHint("Admin password");
        password.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        fields.addView(username);
        fields.addView(password);
        new AlertDialog.Builder(this).setTitle(R.string.inbox_notifications)
                .setMessage("Sign in to enable background inbox checks on this device.")
                .setView(fields).setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton("Enable", (dialog, which) -> {
                    String user = username.getText().toString();
                    String pass = password.getText().toString();
                    password.setText("");
                    InboxNotifications.enable(this, user, pass);
                    inboxHandler.postDelayed(inboxCheck, 30000);
                }).show();
    }

    private void checkInboxNow() {
        InboxNotifications.WORK.execute(() -> {
            InboxNotifications.check(getApplicationContext());
            String status = InboxNotifications.status(getApplicationContext());
            runOnUiThread(() -> Toast.makeText(this, status, Toast.LENGTH_LONG).show());
        });
    }

    private void testNotification() {
        if (!InboxNotifications.test(this)) {
            Toast.makeText(this, "Notifications are blocked. Check Android notification settings.", Toast.LENGTH_LONG).show();
            openNotificationSettings();
        }
    }

    private void openNotificationSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        } catch (ActivityNotFoundException | SecurityException failure) {
            Toast.makeText(this, "Open this app's notification settings in Android Settings.", Toast.LENGTH_LONG).show();
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == NOTIFICATION_PERMISSION) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) requestNotificationAction(permissionForTest);
            else Toast.makeText(this, "Allow notifications in Android settings to enable inbox alerts.", Toast.LENGTH_LONG).show();
        }
    }

    private Page current() { return preview == null ? admin : preview; }

    private int pageIndex(String url) {
        if (url == null) return 0;
        String fragment = Uri.parse(url).getFragment();
        String route = fragment == null ? "" : fragment.replaceFirst("^/", "").split("[/?]", 2)[0];
        for (int i = 0; i < ROUTES.length; i++) if (ROUTES[i].equals(route)) return i;
        return 0;
    }

    private void showPage(int index) {
        if (index < 0 || index >= ROUTES.length) return;
        showPreview(index);
        if (preview == null) return;
        preview.navigate(HOME + ROUTES[index]);
        ((TextView) findViewById(R.id.current_page)).setText(PAGE_NAMES[index]);
    }

    private void showPreview(int index) {
        if (preview != null) return;
        Page next = createPage(false, () -> showPage(index), HOME + ROUTES[index]);
        if (next == null) return;
        if (root.getWindowToken() != null) {
            try { getSystemService(InputMethodManager.class).hideSoftInputFromWindow(root.getWindowToken(), 0); }
            catch (RuntimeException ignored) { }
        }
        // Keep the form and its in-memory session intact while previewing the published site.
        if (admin != null) {
            admin.web.onPause();
            admin.container.setVisibility(View.GONE);
        }
        preview = next;
        ((TextView) findViewById(R.id.current_page)).setText(R.string.home);
    }

    private boolean showAdmin() {
        if (admin == null) {
            admin = createPage(true, this::showAdmin, HOME + "admin");
            if (admin == null) return false;
        }
        if (preview != null) {
            preview.dispose();
            preview = null;
            ((TextView) findViewById(R.id.current_page)).setText(R.string.manage);
            loading.setVisibility(View.GONE);
            admin.container.setVisibility(View.VISIBLE);
            admin.web.onResume();
        }
        // Same-document hash links can bypass shouldOverrideUrlLoading.
        String url = admin.web.getUrl();
        if (url == null || !dashboard(Uri.parse(url))) admin.load();
        return true;
    }

    private Page createPage(boolean managing, Runnable retry, String browserUrl) {
        if (webFailure != null) {
            pages.removeView(webFailure);
            webFailure = null;
        }
        int children = pages.getChildCount();
        try {
            return new Page(managing);
        } catch (RuntimeException | LinkageError failure) {
            // Some devices disable or lack a working system WebView.
            while (pages.getChildCount() > children) pages.removeViewAt(pages.getChildCount() - 1);
            android.util.Log.w("MineshPortfolio", "WebView initialization failed: " + failure.getClass().getSimpleName());
            android.widget.LinearLayout notice = new android.widget.LinearLayout(this);
            notice.setOrientation(android.widget.LinearLayout.VERTICAL);
            notice.setGravity(android.view.Gravity.CENTER);
            notice.setBackgroundColor(0xfff3ecff);
            int padding = (int) (24 * getResources().getDisplayMetrics().density);
            notice.setPadding(padding, padding, padding, padding);
            TextView explanation = new TextView(this);
            explanation.setText("The system WebView could not start. Update or enable Android System WebView, then try again.");
            explanation.setGravity(android.view.Gravity.CENTER);
            explanation.setTextSize(17);
            notice.addView(explanation);
            android.widget.Button again = new android.widget.Button(this);
            again.setText("Try again");
            again.setOnClickListener(v -> retry.run());
            notice.addView(again);
            android.widget.Button browser = new android.widget.Button(this);
            browser.setText("Open in browser");
            browser.setOnClickListener(v -> external(Uri.parse(browserUrl)));
            notice.addView(browser);
            webFailure = notice;
            pages.addView(notice);
            return null;
        }
    }

    private static boolean trusted(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority());
    }

    private static boolean dashboard(Uri uri) {
        String fragment = uri == null ? null : uri.getFragment();
        return trusted(uri) && "/".equals(uri.getPath()) && fragment != null
                && (fragment.equals("/admin") || fragment.startsWith("/admin?"));
    }

    private void external(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"mailto".equals(scheme)) return;
        try {
            startActivity(new Intent("mailto".equals(scheme) ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, uri)
                    .addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(this, R.string.missing_app, Toast.LENGTH_LONG).show();
        }
    }

    private final class Page extends WebViewClient {
        final FrameLayout container = new FrameLayout(MainActivity.this);
        final WebView web = new WebView(MainActivity.this);
        final View error = getLayoutInflater().inflate(R.layout.offline, container, false);
        final boolean managing;
        String destination;

        @SuppressLint("SetJavaScriptEnabled")
        Page(boolean managing) {
            this.managing = managing;
            pages.addView(container);
            container.addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            container.addView(error);
            View retry = error.findViewById(R.id.retry);
            retry.setSelected(true);
            retry.setOnClickListener(v -> { if (destination == null) load(); else navigate(destination); });
            web.setSaveEnabled(false);
            web.setBackgroundColor(0xfff3ecff);
            web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            WebSettings settings = web.getSettings();
            settings.setUserAgentString(settings.getUserAgentString() + " MineshApp/1.4");
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setSupportMultipleWindows(true);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
            web.setWebViewClient(this);
            web.setWebChromeClient(new Chrome());
            web.setDownloadListener((url, agent, disposition, type, length) -> external(Uri.parse(url)));
        }

        void load() {
            navigate(managing ? HOME + "admin" : HOME);
        }

        void navigate(String url) {
            destination = url;
            error.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            try { web.loadUrl(url); }
            catch (RuntimeException failure) { failed(); }
        }

        void failed() {
            if (current() == this) loading.setVisibility(View.GONE);
            web.setVisibility(View.GONE);
            error.setVisibility(View.VISIBLE);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError failure) {
            if (request.isForMainFrame()) failed();
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) failed();
        }

        @Override public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            if (!managing && preview == this && url != null && trusted(Uri.parse(url))) {
                ((TextView) findViewById(R.id.current_page)).setText(PAGE_NAMES[pageIndex(url)]);
            }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            Uri uri = request.getUrl();
            if (trusted(uri) && "/".equals(uri.getPath())) {
                if (managing == dashboard(uri)) return false;
                view.post(() -> { if (managing) showPage(pageIndex(uri.toString())); else showAdmin(); });
            } else if (request.hasGesture()) {
                external(uri);
            }
            return true;
        }

        void dispose() {
            pages.removeView(container);
            container.removeView(web);
            web.stopLoading();
            web.setWebChromeClient(null);
            web.destroy();
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override public void onProgressChanged(WebView view, int percent) {
            if (current() == null || view != current().web) return;
            loading.setProgress(percent);
            loading.setVisibility(percent == 100 ? View.GONE : View.VISIBLE);
        }

        @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, android.os.Message result) {
            if (!gesture) return false;
            // Route target="_blank" previews without replacing the editor or exposing a JS bridge.
            WebView popup;
            try { popup = new WebView(MainActivity.this); }
            catch (RuntimeException | LinkageError failure) { return false; }
            popup.getSettings().setAllowFileAccess(false);
            popup.getSettings().setAllowContentAccess(false);
            popup.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView child, WebResourceRequest req) {
                    Uri uri = req.getUrl();
                    if (trusted(uri) && "/".equals(uri.getPath())) {
                        if (dashboard(uri)) showAdmin(); else showPage(pageIndex(uri.toString()));
                    } else external(uri);
                    root.post(child::destroy);
                    return true;
                }
            });
            ((WebView.WebViewTransport) result.obj).setWebView(popup);
            result.sendToTarget();
            return true;
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                   FileChooserParams params) {
            String url = view.getUrl();
            if (admin == null || view != admin.web || current() != admin || url == null || !dashboard(Uri.parse(url))
                    || params.getMode() != FileChooserParams.MODE_OPEN) return false;
            finishPicker(null);
            for (String entry : params.getAcceptTypes()) {
                for (String type : entry.split(",")) {
                    String mime = type.trim();
                    for (String candidate : UPLOAD_TYPES) {
                        if (mime.equals(candidate) || mime.equals("*/*")
                                || mime.equals(candidate.substring(0, candidate.indexOf('/')) + "/*")) {
                            accepted.add(candidate);
                        }
                    }
                }
            }
            if (accepted.isEmpty()) return false;
            fileCallback = callback;
            Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, accepted.toArray(new String[0]));
            try {
                startActivityForResult(picker, PICK_UPLOAD);
            } catch (ActivityNotFoundException | SecurityException e) {
                finishPicker(null);
                Toast.makeText(MainActivity.this, R.string.picker_error, Toast.LENGTH_LONG).show();
            }
            return true;
        }

        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreen != null) { callback.onCustomViewHidden(); return; }
            fullscreen = view;
            fullscreenCallback = callback;
            findViewById(R.id.shell).setVisibility(View.GONE);
            root.addView(view, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        }

        @Override public void onHideCustomView() { exitFullscreen(); }
    }

    private void finishPicker(Uri selection) {
        ValueCallback<Uri[]> callback = fileCallback;
        fileCallback = null;
        accepted.clear();
        if (callback != null) callback.onReceiveValue(selection == null ? null : new Uri[]{selection});
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_UPLOAD || fileCallback == null) return;
        Uri selection = result == RESULT_OK && data != null ? data.getData() : null;
        if (selection != null) {
            boolean valid = false;
            try {
                valid = "content".equals(selection.getScheme()) && accepted.contains(getContentResolver().getType(selection));
            } catch (SecurityException ignored) { }
            if (!valid) {
                selection = null;
                Toast.makeText(this, R.string.picker_error, Toast.LENGTH_LONG).show();
            }
        }
        finishPicker(selection);
    }

    private void exitFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        findViewById(R.id.shell).setVisibility(View.VISIBLE);
        fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
    }

    private void handleBack() {
        if (fullscreen != null) exitFullscreen();
        else if (webFailure != null) {
            pages.removeView(webFailure);
            webFailure = null;
            if (current() == null) finish();
        }
        else if (preview != null && preview.web.canGoBack()) preview.web.goBack();
        else if (preview != null) showAdmin();
        else new AlertDialog.Builder(this).setTitle(R.string.exit_title).setMessage(R.string.exit_body)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.close, (dialog, which) -> finish()).show();
    }

    @Override public void onBackPressed() { handleBack(); }
    @Override protected void onPause() {
        if (current() != null) current().web.onPause();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (current() != null) current().web.onResume();
        InboxNotifications.resume(this);
    }
    @Override protected void onStart() {
        super.onStart();
        inboxHandler.removeCallbacks(inboxCheck);
        inboxHandler.post(inboxCheck);
    }
    @Override protected void onStop() {
        inboxHandler.removeCallbacks(inboxCheck);
        super.onStop();
    }
    @Override protected void onDestroy() {
        finishPicker(null);
        exitFullscreen();
        if (preview != null) preview.dispose();
        if (admin != null) admin.dispose();
        super.onDestroy();
    }
}
