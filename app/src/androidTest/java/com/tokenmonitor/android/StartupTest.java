package com.tokenmonitor.android;

import android.content.Intent;
import android.graphics.Insets;
import android.graphics.Rect;
import android.os.Build;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.net.Uri;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.filters.SdkSuppress;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** Runs against Android's actual WebView and native bridge on a test emulator. */
@RunWith(AndroidJUnit4.class)
public final class StartupTest {
    private static final long WEBVIEW_TIMEOUT_MS = 20_000;
    private ActivityScenario<MainActivity> scenario;

    @Before public void launchFreshViewer() {
        SessionMonitorService.stop(InstrumentationRegistry.getInstrumentation().getTargetContext(), "测试重置", true);
        clearConnection();
        InstrumentationRegistry.getInstrumentation().getTargetContext().getSharedPreferences("app-updates", 0)
                .edit().clear().putBoolean("automatic", false).commit();
        scenario = ActivityScenario.launch(MainActivity.class);
    }

    @After public void closeViewer() {
        SessionMonitorService.stop(InstrumentationRegistry.getInstrumentation().getTargetContext(), "测试结束", true);
        try {
            if (scenario != null) scenario.close();
        } finally {
            clearConnection();
        }
    }

    private void clearConnection() {
        android.content.Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        context.getSharedPreferences("hub-connection", 0).edit().clear().commit();
        context.getSharedPreferences("limits-prefs", 0).edit().clear().commit();
        context.getSharedPreferences("display-prefs", 0).edit().clear().commit();
        context.getSharedPreferences("recap-prefs", 0).edit().clear().commit();
    }

    private static WebView web(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = web(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    private String evaluate(String script) throws Exception {
        return evaluate(script, WEBVIEW_TIMEOUT_MS);
    }

    private String evaluate(String script, long timeoutMs) throws Exception {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch callback = new CountDownLatch(1);
        scenario.onActivity(activity -> {
            WebView view = web(activity.getWindow().getDecorView());
            assertNotNull("Activity must contain its WebView", view);
            view.evaluateJavascript(script, value -> { result.set(value); callback.countDown(); });
        });
        assertTrue("WebView JS callback timed out", callback.await(timeoutMs, TimeUnit.MILLISECONDS));
        return result.get();
    }

    private void awaitScript(String expression) throws Exception {
        long deadline = android.os.SystemClock.elapsedRealtime() + WEBVIEW_TIMEOUT_MS;
        String last;
        do {
            // Page readiness owns one 20-second budget, including a cold renderer's callback.
            last = evaluate("Boolean(" + expression + ")",
                    Math.max(1, deadline - android.os.SystemClock.elapsedRealtime()));
            if ("true".equals(last)) return;
            Thread.sleep(100);
        } while (android.os.SystemClock.elapsedRealtime() < deadline);
        fail("WebView did not reach expected state: " + expression + "; result=" + last);
    }

    private void awaitConnectionPage() throws Exception {
        awaitScript("typeof window.receiveNative === 'function' && document.getElementById('settings') && !document.getElementById('settings').hidden");
    }

    private void awaitClipboardText(String expected) throws Exception {
        // Android can temporarily deny clipboard reads while the window is regaining focus.
        long start = android.os.SystemClock.elapsedRealtime();
        long deadline = start + WEBVIEW_TIMEOUT_MS;
        AtomicReference<String> actual = new AtomicReference<>();
        java.util.concurrent.atomic.AtomicBoolean lastFocus = new java.util.concurrent.atomic.AtomicBoolean(false);
        boolean nudgedFocus = false;
        do {
            scenario.onActivity(activity -> {
                boolean focused = activity.hasWindowFocus();
                lastFocus.set(focused);
                if (!focused) {
                    activity.getWindow().getDecorView().requestFocus();
                }
                android.content.ClipboardManager cm = activity.getSystemService(android.content.ClipboardManager.class);
                android.content.ClipData clip = cm == null ? null : cm.getPrimaryClip();
                if (clip != null && clip.getItemCount() > 0) {
                    CharSequence text = clip.getItemAt(0).getText();
                    if (text != null) actual.set(text.toString());
                }
            });
            if (expected.equals(actual.get())) return;
            if (!lastFocus.get() && !nudgedFocus && android.os.SystemClock.elapsedRealtime() - start > 2_000) {
                nudgedFocus = true;
                try {
                    android.os.ParcelFileDescriptor pfd = InstrumentationRegistry.getInstrumentation()
                            .getUiAutomation().executeShellCommand("wm dismiss-keyguard");
                    if (pfd != null) pfd.close();
                } catch (Exception ignored) {
                }
            }
            Thread.sleep(100);
        } while (android.os.SystemClock.elapsedRealtime() < deadline);
        fail("Android clipboard did not contain the expected copied text; hasWindowFocus=" + lastFocus.get()
                + " actual=" + actual.get());
    }

    @Test public void packagedPageLoadsCssScriptsAndNativeReadyCallback() throws Exception {
        awaitConnectionPage();
        assertEquals("true", evaluate("window.TokenMonitorClientCatalog.CLIENT_LABELS.gemini === 'Gemini CLI' && window.TokenMonitorClientCatalog.CLIENT_LABELS.mistral === 'Mistral Vibe'"));
        assertEquals("true", evaluate("location.href === '" + LocalContentClient.START_URL + "'"));
        assertEquals("true", evaluate("document.getElementById('page-title').textContent === '连接 Hub'"));
        assertEquals("true", evaluate("document.getElementById('connection-form').getBoundingClientRect().top < document.getElementById('theme-studio').getBoundingClientRect().top"));
        assertEquals("true", evaluate("getComputedStyle(document.body).backgroundColor === 'rgb(9, 12, 16)'"));
        assertEquals("true", evaluate("typeof window.MonitorModel.quota === 'function' && typeof window.TokenMonitorLimitBalanceDisplay.creditsAmount === 'function' && typeof window.TokenMonitorSessionLive.sessionActivityState === 'function' && typeof window.TokenMonitorSessionGroups.sessionFamilies === 'function'"));
        scenario.onActivity(activity -> {
            WebView view = web(activity.getWindow().getDecorView());
            assertTrue(view.getSettings().getBlockNetworkLoads());
            assertFalse(view.getSettings().getAllowFileAccess());
            assertFalse(view.getSettings().getAllowContentAccess());
        });
    }

    @Test public void appUpdatesRenderSafeNotesAndRemainIndependentOfHubConnections() throws Exception {
        awaitConnectionPage();
        String installed = InstrumentationRegistry.getInstrumentation().getTargetContext().getPackageManager()
                .getPackageInfo("com.tokenmonitor.android", 0).versionName;
        awaitScript("document.getElementById('app-update').textContent.includes(" + org.json.JSONObject.quote("当前版本 " + installed) + ") && document.getElementById('check-app-update')");
        evaluate("window.receiveNative({type:'appUpdate',currentVersion:'1.0.8',latestVersion:'9.9.0',available:true,automatic:false,checkedAt:123,size:1048576,name:'New release',notes:'<img id=unsafe-update src=x onerror=alert(1)>'})");
        awaitScript("document.getElementById('app-update-banner') && document.getElementById('app-update-status').textContent.includes('9.9.0')");
        evaluate("document.querySelector('#app-update summary').click()");
        assertEquals("true", evaluate("document.getElementById('app-update').textContent.includes('<img id=unsafe-update') && !document.getElementById('unsafe-update')"));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        awaitScript("document.getElementById('app-update-banner')");
        evaluate("document.querySelector('#app-update-banner button').click()");
        awaitScript("document.getElementById('download-app-update').textContent.includes('9.9.0')");
        evaluate("document.querySelector('[aria-label=\"稍后更新\"]').click()");
        awaitScript("!document.getElementById('app-update-banner')");
        evaluate("window.receiveNative({type:'connection',url:''})");
        awaitScript("document.getElementById('download-app-update') && !document.getElementById('app-update-banner')");
    }

    @Test public void updateDialogHandlesDismissalProgressAndSystemInstallHandoff() throws Exception {
        awaitConnectionPage();
        evaluate("window.receiveNative({type:'appUpdate',currentVersion:'1.2.1',latestVersion:'9.0.0',available:true,promptToken:'offer-1',notes:'<b id=untrusted-update>Release notes</b>'})");
        awaitScript("document.querySelector('#app-update-dialog[open]') && document.getElementById('dialog-download-app-update')");
        assertEquals("true", evaluate("!document.getElementById('untrusted-update') && document.getElementById('app-update-dialog').textContent.includes('<b id=untrusted-update>')"));
        assertEquals("true", evaluate("window.handleBackNavigation()"));
        awaitScript("!document.querySelector('#app-update-dialog[open]')");
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        assertEquals("true", evaluate("!document.querySelector('#app-update-dialog[open]')"));
        evaluate("window.receiveNative({type:'appUpdate',currentVersion:'1.2.1',latestVersion:'9.0.0',available:true,promptToken:'offer-2'})");
        awaitScript("document.querySelector('#app-update-dialog[open]')");
        evaluate("window.receiveNative({type:'appUpdateDownload',phase:'downloading',version:'9.0.0',downloaded:50,total:100,message:'Downloading'})");
        awaitScript("document.querySelector('#app-update-dialog [role=progressbar]').getAttribute('aria-valuenow') === '50' && document.getElementById('dialog-cancel-app-update')");
        evaluate("window.receiveNative({type:'appUpdateDownload',phase:'permission',version:'9.0.0',downloaded:100,total:100})");
        awaitScript("document.getElementById('dialog-install-app-update').textContent.includes('授权并安装')");
        evaluate("window.receiveNative({type:'appUpdateDownload',phase:'installing',version:'9.0.0',downloaded:100,total:100})");
        awaitScript("!document.querySelector('#app-update-dialog[open]')");
    }

    @Test public void systemBarsAndKeyboardResizeTheWholeWebViewport() throws Exception {
        awaitConnectionPage();
        Rect bars = new Rect(0, 24, 0, 32);
        assertSafeViewport(bars, null, 0);
        assertSafeViewport(bars, null, 240);
        assertSafeViewport(bars, null, 0);
        assertSafeViewport(new Rect(), null, 0);
    }

    @SdkSuppress(minSdkVersion = 29)
    @Test public void cutoutInsetsFollowEachEdgeWithoutAccumulating() throws Exception {
        awaitConnectionPage();
        assertSafeViewport(new Rect(0, 24, 0, 32), new Rect(0, 80, 0, 0), 0);
        assertSafeViewport(new Rect(0, 24, 48, 0), new Rect(72, 0, 0, 0), 0);
        assertSafeViewport(new Rect(0, 24, 48, 0), new Rect(72, 0, 0, 0), 0);
        assertSafeViewport(new Rect(0, 24, 0, 32), new Rect(0, 0, 72, 64), 0);
        assertSafeViewport(new Rect(), null, 0);
    }

    @SuppressWarnings("deprecation")
    private void assertSafeViewport(Rect bars, Rect cutout, int keyboardBottom) throws Exception {
        Rect safe = new Rect(bars);
        if (cutout != null) {
            safe.left = Math.max(safe.left, cutout.left);
            safe.top = Math.max(safe.top, cutout.top);
            safe.right = Math.max(safe.right, cutout.right);
            safe.bottom = Math.max(safe.bottom, cutout.bottom);
        }
        safe.bottom = Math.max(safe.bottom, keyboardBottom);
        float[] expectedCssSize = new float[2];
        scenario.onActivity(activity -> {
            WebView view = web(activity.getWindow().getDecorView());
            ViewGroup host = (ViewGroup) view.getParent();
            AtomicReference<WindowInsets> delivered = new AtomicReference<>();
            view.setOnApplyWindowInsetsListener((target, remaining) -> {
                delivered.set(remaining);
                return target.onApplyWindowInsets(remaining);
            });
            Rect window = new Rect(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboardBottom));
            WindowInsets insets;
            if (Build.VERSION.SDK_INT >= 29) {
                WindowInsets.Builder builder = new WindowInsets.Builder()
                        .setSystemWindowInsets(Insets.of(window))
                        .setStableInsets(Insets.of(bars));
                if (cutout != null) builder.setDisplayCutout(new DisplayCutout(cutout, Collections.emptyList()));
                if (Build.VERSION.SDK_INT >= 30) {
                    builder.setInsets(WindowInsets.Type.systemBars(), Insets.of(bars))
                            .setVisible(WindowInsets.Type.systemBars(), true)
                            .setInsets(WindowInsets.Type.ime(), Insets.of(0, 0, 0, keyboardBottom))
                            .setVisible(WindowInsets.Type.ime(), keyboardBottom > 0);
                }
                insets = builder.build();
            } else {
                insets = new WindowInsets(view.getRootWindowInsets())
                        .replaceSystemWindowInsets(window.left, window.top, window.right, window.bottom);
                if (Build.VERSION.SDK_INT >= 28) insets = insets.consumeDisplayCutout();
            }
            host.dispatchApplyWindowInsets(insets);
            // Complete native layout before checking the asynchronous web viewport.
            host.measure(View.MeasureSpec.makeMeasureSpec(host.getWidth(), View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(host.getHeight(), View.MeasureSpec.EXACTLY));
            host.layout(host.getLeft(), host.getTop(), host.getRight(), host.getBottom());
            assertEquals(safe.left, view.getLeft());
            assertEquals(safe.top, view.getTop());
            assertEquals(host.getWidth() - safe.right, view.getRight());
            assertEquals(host.getHeight() - safe.bottom, view.getBottom());
            assertEquals(0, view.getPaddingTop());
            assertEquals(0, view.getPaddingBottom());
            WindowInsets remaining = delivered.get();
            assertNotNull("Zeroed insets must still reach WebView on every update", remaining);
            assertEquals(0, remaining.getSystemWindowInsetLeft());
            assertEquals(0, remaining.getSystemWindowInsetTop());
            assertEquals(0, remaining.getSystemWindowInsetRight());
            assertEquals(0, remaining.getSystemWindowInsetBottom());
            if (Build.VERSION.SDK_INT >= 28) assertNull(remaining.getDisplayCutout());
            if (Build.VERSION.SDK_INT >= 30) {
                assertEquals(Insets.NONE, remaining.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()));
            }
        });
        // Android can redispatch real window insets after the injected frame.
        // Compare the asynchronous CSS viewport with the latest native bounds.
        long deadline = System.currentTimeMillis() + 20000;
        String matches;
        do {
            scenario.onActivity(activity -> {
                WebView view = web(activity.getWindow().getDecorView());
                float density = view.getResources().getDisplayMetrics().density;
                expectedCssSize[0] = view.getWidth() / density;
                expectedCssSize[1] = view.getHeight() / density;
            });
            matches = evaluate("Math.abs(innerWidth - " + expectedCssSize[0] + ") <= 1 && Math.abs(innerHeight - " + expectedCssSize[1] + ") <= 1");
            if ("true".equals(matches)) break;
            Thread.sleep(100);
        } while (System.currentTimeMillis() < deadline);
        assertEquals("CSS viewport must match native bounds " + expectedCssSize[0] + "x" + expectedCssSize[1]
                + "; actual=" + evaluate("JSON.stringify([innerWidth, innerHeight, devicePixelRatio])"), "true", matches);
        assertEquals("true", evaluate("(() => { const nav = document.querySelector('.bottom-nav').getBoundingClientRect();"
                + " return nav.left >= -1 && nav.right <= innerWidth + 1 && nav.top >= 0 && Math.abs(nav.bottom - innerHeight) <= 1; })()"));
    }

    private static WebResourceRequest request(String url) {
        return new WebResourceRequest() {
            @Override public Uri getUrl() { return Uri.parse(url); }
            @Override public boolean isForMainFrame() { return true; }
            @Override public boolean isRedirect() { return false; }
            @Override public boolean hasGesture() { return false; }
            @Override public String getMethod() { return "GET"; }
            @Override public Map<String, String> getRequestHeaders() { return Collections.emptyMap(); }
        };
    }

    @Test public void onlyPackagedAssetsAreAdmitted() throws Exception {
        LocalContentClient client = new LocalContentClient(InstrumentationRegistry.getInstrumentation().getTargetContext());
        WebResourceResponse main = client.shouldInterceptRequest(null, request(LocalContentClient.START_URL));
        // AssetLoader leaves the default response status unset (0) on Android.
        assertEquals("text/html", main.getMimeType());
        assertTrue(main.getData().read() >= 0);
        main.getData().close();
        WebResourceResponse groups = client.shouldInterceptRequest(null,
                request(LocalContentClient.ORIGIN + "/assets/shared/sessionGroups.js"));
        assertTrue("Shared session grouping must be packaged and allowlisted", groups.getData().read() >= 0);
        assertNotEquals(403, groups.getStatusCode());
        groups.getData().close();
        WebResourceResponse kinds = client.shouldInterceptRequest(null,
                request(LocalContentClient.ORIGIN + "/assets/shared/deviceKind.js"));
        assertTrue("Shared device kinds must be packaged and allowlisted", kinds.getData().read() >= 0);
        assertNotEquals(403, kinds.getStatusCode());
        kinds.getData().close();
        WebResourceResponse catalog = client.shouldInterceptRequest(null,
                request(LocalContentClient.ORIGIN + "/assets/shared/clientCatalog.js"));
        assertTrue("Client catalog must be packaged", catalog.getData().read() >= 0);
        assertNotEquals(403, catalog.getStatusCode());
        catalog.getData().close();
        WebResourceResponse fixedRanges = client.shouldInterceptRequest(null,
                request(LocalContentClient.ORIGIN + "/assets/shared/fixedPeriodRanges.js"));
        assertTrue("Fixed-period range helpers must be packaged and allowlisted", fixedRanges.getData().read() >= 0);
        assertNotEquals(403, fixedRanges.getStatusCode());
        fixedRanges.getData().close();
        for (String file : new String[]{"windowLabels.js", "windowText.js", "historyModel.js"}) {
            WebResourceResponse history = client.shouldInterceptRequest(null,
                    request(LocalContentClient.ORIGIN + "/assets/shared/limits/" + file));
            assertTrue("Quota history helpers must be packaged", history.getData().read() >= 0);
            assertNotEquals(403, history.getStatusCode());
            history.getData().close();
        }
        for (String url : new String[] {
                "https://example.com/", "data:text/html;base64,PGh0bWw+", "file:///etc/hosts",
                "http://appassets.androidplatform.net/assets/index.html",
                "https://appassets.androidplatform.net.evil.test/assets/index.html",
                LocalContentClient.ORIGIN + "/assets/../index.html",
                LocalContentClient.ORIGIN + "/assets/%69ndex.html",
                LocalContentClient.ORIGIN + "/assets/index.html?remote=1",
                LocalContentClient.ORIGIN + "/assets/missing.html"
        }) {
            assertEquals(url, 403, client.shouldInterceptRequest(null, request(url)).getStatusCode());
        }
    }

    @Test public void quotaHistoryShowsWorkspaceWindowsAndAccessibleDailyReadings() throws Exception {
        awaitConnectionPage();
        String key = String.join("", Collections.nCopies(64, "a"));
        long now = System.currentTimeMillis();
        org.json.JSONObject win = new org.json.JSONObject().put("kind", "session").put("label", "Session")
                .put("usedPercent", 24).put("windowMinutes", 300).put("resetsAt", java.time.Instant.ofEpochMilli(now + 3600000).toString());
        org.json.JSONObject provider = new org.json.JSONObject().put("provider", "opendesign").put("accountKey", "workspace-a")
                .put("accountName", "Design workspace").put("status", "ok").put("androidHistoryKey", key)
                .put("windows", new org.json.JSONArray().put(win));
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false)).put("limits",
                new org.json.JSONObject().put("providers", new org.json.JSONArray().put(provider)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelector('[data-limit-account]').textContent.includes('OpenDesign')");
        evaluate("document.querySelector('[data-quota-history-toggle]').click()");
        org.json.JSONArray buckets = new org.json.JSONArray();
        java.time.LocalDate today = java.time.Instant.ofEpochMilli(now).atZone(java.time.ZoneId.systemDefault()).toLocalDate();
        for (int i = 13; i >= 0; i--) buckets.put(new org.json.JSONObject().put("key", today.minusDays(i).toString())
                .put("value", i == 0 ? 4 : org.json.JSONObject.NULL).put("observations", i == 0 ? 2 : 0).put("uncertain", false));
        org.json.JSONObject history = new org.json.JSONObject().put("type", "quotaHistory").put("key", key).put("now", now).put("persistent", true)
                .put("windows", new org.json.JSONArray().put(new org.json.JSONObject().put("key", "five-hour").put("window", win).put("unit", "pp").put("balance", false)
                        .put("points", new org.json.JSONArray().put(new org.json.JSONObject().put("at", now - 60000).put("value", 20).put("unit", "pp").put("balance", false).put("reset", now + 3600000))
                                .put(new org.json.JSONObject().put("at", now).put("value", 24).put("unit", "pp").put("balance", false).put("reset", now + 3600000)))
                        .put("distribution", new org.json.JSONObject().put("buckets", buckets).put("unallocated", 0).put("resets", 0))));
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(history.toString()) + ")");
        awaitScript("document.querySelector('[data-quota-history] [aria-live]').textContent.includes('4%')");
        assertEquals("true", evaluate("document.querySelectorAll('[aria-label=\"近14天额度净变化\"] button').length === 14 && document.querySelector('[data-quota-history] svg').getAttribute('aria-label').includes('不是预测')"));
        evaluate("document.querySelector('[aria-label=\"近14天额度净变化\"] button').click()");
        awaitScript("document.querySelector('[data-quota-history] [aria-live]').textContent.includes('数据不足')");
        publishStats(stats);
        assertEquals("true", evaluate("document.querySelector('[data-quota-history-toggle]').getAttribute('aria-expanded') === 'true'"));
        evaluate("window.receiveNative({type:'connection',url:'https://other.example.com'})");
        awaitScript("!document.querySelector('[data-quota-history]')");
    }

    @Test public void latestModelRendersApartFromHistoricalModelUsage() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(true));
        org.json.JSONObject row = stats.getJSONObject("periods").getJSONObject("today").getJSONObject("sessions").getJSONObject("codex:test");
        row.put("latestModel", "newer").put("models", new org.json.JSONObject().put("older", 90).put("newer", 10));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-session-model]').textContent === 'newer +1'");
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelector('[data-session-detail]')");
        evaluate("document.querySelector('[data-session-detail]').click()");
        awaitScript("document.getElementById('page-title').textContent === '会话详情'");
        assertEquals("true", evaluate("Array.from(document.querySelectorAll('dt')).find(x => x.textContent === '最近使用模型').nextElementSibling.textContent === 'newer' && document.body.innerText.includes('older')"));
        row.put("latestModel", org.json.JSONObject.NULL); publishStats(stats);
        awaitScript("Array.from(document.querySelectorAll('dt')).find(x => x.textContent === '最近使用模型').nextElementSibling.textContent === '未知'");
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-session-model]').textContent === '2 个模型'");
    }

    @Test public void harkAndQoderRenderIndependentCountsAndTopupSpend() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject hark = new org.json.JSONObject().put("provider", "hark").put("status", "ok").put("planLabel", "Hark Pro")
                .put("windows", new org.json.JSONArray()
                        .put(new org.json.JSONObject().put("kind", "daily").put("label", "Daily").put("used", 125).put("limit", 100).put("usedPercent", 125))
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Monthly").put("used", 20000).put("limit", 100000).put("usedPercent", 20))
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Top-up").put("metric", "spend").put("used", 1.25).put("currency", "USD").put("showMeter", false)));
        org.json.JSONObject qoder = new org.json.JSONObject().put("provider", "qoder").put("status", "unavailable")
                .put("windows", new org.json.JSONArray()
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Credits").put("used", 20).put("limit", 100).put("usedPercent", 20))
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Team credits").put("used", 10).put("limit", 50).put("usedPercent", 20)));
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false)).put("limits",
                new org.json.JSONObject().put("providers", new org.json.JSONArray().put(hark).put(qoder)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 2 && document.body.innerText.includes('125 / 100')");
        assertEquals("true", evaluate("document.body.innerText.includes('Hark Pro') && document.body.innerText.includes('20K / 100K') && document.body.innerText.includes('$1.25') && document.querySelector('[data-limit-account]').querySelectorAll('[style]').length === 2"));
        assertEquals("true", evaluate("document.body.innerText.includes('Qoder') && document.body.innerText.includes('Team credits') && document.body.innerText.includes('20/100') && document.body.innerText.includes('10/50') && document.body.innerText.includes('读取失败')"));
    }

    @Test public void cacheHitKeepsCompletedAndZeroReadingsAndGatesLifetimeDays() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(true));
        org.json.JSONObject period = stats.getJSONObject("periods").getJSONObject("today");
        period.put("totalTokens", 1000).put("cacheReadTokens", 600).put("cacheWriteTokens", 100).put("inputTokens", 100)
                .put("outputTokens", 100).put("unclassifiedTokens", 100).put("capabilities", new org.json.JSONObject().put("tokenComponents", true));
        period.put("sessions", new org.json.JSONObject()
                .put("codex:done", new org.json.JSONObject().put("client", "codex").put("sessionId", "done").put("title", "Completed cached session")
                        .put("inputTokens", 100).put("cacheReadTokens", 600).put("cacheWriteTokens", 100).put("turnEnded", true))
                .put("codex:zero", new org.json.JSONObject().put("client", "codex").put("title", "Measured zero hits").put("inputTokens", 100).put("cacheReported", true))
                .put("unknown", new org.json.JSONObject().put("title", "Unknown cache telemetry").put("inputTokens", 100)));
        org.json.JSONObject summary = new org.json.JSONObject().put("activeDays", 999).put("activeDaysComplete", false);
        stats.put("historyPreview", new org.json.JSONObject().put("summary", summary).put("daily", new org.json.JSONArray()
                .put(new org.json.JSONObject().put("date", "2026-11-10").put("tokens", 1000))));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"overview\"]').click()");
        awaitScript("document.querySelector('[data-cache-hit]').textContent.includes('75.0') && document.querySelector('[data-cache-sessions]')");
        assertEquals("true", evaluate("document.querySelectorAll('.tm-usage-legend dt').length === 4"
                + " && document.querySelector('.tm-usage-legend').textContent.includes('66.7%')"
                + " && document.querySelectorAll('.tm-usage svg g circle').length === 4"
                + " && document.querySelector('.tm-usage').textContent.includes('未分类 100')"));
        assertEquals("true", evaluate("document.querySelector('[data-active-days]').textContent.includes('所示日期') && !document.querySelector('[data-active-days]').textContent.includes('999')"));
        evaluate("document.querySelector('[data-cache-sessions] summary').click()");
        awaitScript("document.querySelector('[data-cache-sessions]').open && document.querySelectorAll('[data-cache-sessions] li').length === 2");
        assertEquals("true", evaluate("document.querySelector('[data-cache-sessions]').textContent.includes('Completed cached session') && document.querySelector('[data-cache-sessions]').textContent.includes('0.0%') && !document.querySelector('[data-cache-sessions]').textContent.includes('Unknown cache telemetry')"));
        summary.put("activeDaysComplete", true); publishStats(stats);
        awaitScript("document.querySelector('[data-active-days]').textContent.includes('累计活跃') && document.querySelector('[data-active-days]').textContent.includes('999')");
        stats.getJSONObject("periods").put("today", new org.json.JSONObject().put("totalTokens", 1000)); publishStats(stats);
        awaitScript("document.querySelector('[data-cache-hit]').textContent.includes('—') && !document.querySelector('[data-cache-sessions]')");
        assertEquals("true", evaluate("!document.querySelector('.tm-usage-legend, .tm-usage svg g circle')"));
    }

    @Test public void newUsageClientsKeepLabelsAccountingAndToolFilters() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject sessions = new org.json.JSONObject(), clients = new org.json.JSONObject();
        String fresh = java.time.Instant.now().toString();
        for (String id : new String[]{"gemini", "mistral", "prime-agent", "jcode"}) {
            sessions.put(id + ":same", new org.json.JSONObject().put("client", id).put("sessionId", "same").put("title", "Same title")
                    .put("totalTokens", 120).put("inputTokens", 80).put("outputTokens", 20).put("cacheReadTokens", 20).put("lastUsedAt", fresh));
            clients.put(id, 120);
        }
        org.json.JSONObject period = new org.json.JSONObject().put("sessions", sessions).put("clients", clients).put("totalTokens", 480);
        org.json.JSONObject periods = new org.json.JSONObject().put("today", period);
        org.json.JSONObject stats = new org.json.JSONObject().put("periods", periods).put("devices", new org.json.JSONArray()
                .put(new org.json.JSONObject().put("deviceId", "pc").put("updatedAt", fresh).put("stale", false).put("periods", periods)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelectorAll('.session').length === 4 && document.querySelector('[data-session-tool=\"gemini\"]')");
        assertEquals("true", evaluate("document.querySelector('[data-session-tool=\"gemini\"]').textContent.includes('Gemini CLI') && document.querySelector('[data-session-tool=\"mistral\"]').textContent.includes('Mistral Vibe') && document.body.innerText.includes('Prime Agent') && document.body.innerText.includes('Jcode')"));
        evaluate("document.querySelector('[data-session-tool=\"mistral\"]').click()");
        awaitScript("document.querySelectorAll('.session').length === 1 && document.querySelector('.session').textContent.includes('120')");
        assertEquals("true", evaluate("document.querySelector('[data-state-source=\"inferred\"]') && !document.querySelector('[data-state-source=\"native\"]')"));
    }

    @Test public void mistralAllowancesAndMimoWalletDetailsRemainIndependent() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject mistral = new org.json.JSONObject().put("provider", "mistral").put("status", "ok").put("source", "web")
                .put("windows", new org.json.JSONArray()
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Included API").put("usedPercent", 25).put("used", 25).put("limit", 100).put("currency", "USD"))
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Included Vibe Code").put("usedPercent", 68))
                        .put(new org.json.JSONObject().put("kind", "billing").put("label", "Balance").put("metric", "credits").put("remaining", 12).put("currency", "USD").put("showMeter", false)));
        org.json.JSONObject mimo = new org.json.JSONObject().put("provider", "mimo").put("accountKey", "console").put("accountLabel", "Console").put("status", "error")
                .put("balance", new org.json.JSONObject().put("amount", 50).put("currency", "CNY").put("giftBalance", 0).put("cashBalance", 30));
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false)).put("limits",
                new org.json.JSONObject().put("providers", new org.json.JSONArray().put(mistral).put(mimo)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 2 && document.body.innerText.includes('$25.00 / $100.00')");
        assertEquals("true", evaluate("document.body.innerText.includes('Included Vibe Code') && document.body.innerText.includes('68% 已用') && document.body.innerText.includes('剩余 $12.00') && document.querySelector('[data-limit-account]').querySelectorAll('[style]').length === 2"));
        evaluate("document.querySelector('[data-balance-details] summary').click()");
        awaitScript("document.querySelector('[data-balance-details]').open && document.querySelector('[data-balance-details]').textContent.includes('¥0.00')");
        assertEquals("true", evaluate("document.body.innerText.includes('MiMo Console') && document.body.innerText.includes('剩余 ¥50.00') && document.querySelector('[data-balance-details]').textContent.includes('¥30.00') && document.body.innerText.includes('读取失败')"));
    }

    @Test public void minimaxProductsRenderSeparatePointsCashSpendAndUnlimitedWindows() throws Exception {
        awaitConnectionPage();
        String codeKey = "sha256:" + String.join("", Collections.nCopies(64, "a"));
        String apiKey = "sha256:" + String.join("", Collections.nCopies(64, "b"));
        org.json.JSONObject code = new org.json.JSONObject().put("provider", "minimax").put("accountKey", codeKey)
                .put("source", "oauth").put("region", "cn").put("accountLabel", "MiniMax Code").put("planLabel", "Starter").put("status", "ok")
                .put("windows", new org.json.JSONArray()
                        .put(new org.json.JSONObject().put("kind", "billing").put("metric", "credits").put("remaining", 4624).put("currency", "CREDITS"))
                        .put(new org.json.JSONObject().put("kind", "session").put("label", "5h").put("detail", "unlimited").put("showMeter", false))
                        .put(new org.json.JSONObject().put("kind", "weekly").put("label", "Video").put("used", 3).put("limit", 20).put("usedPercent", 15)));
        org.json.JSONObject api = new org.json.JSONObject().put("provider", "minimax").put("accountKey", apiKey).put("relatedAccountKey", codeKey)
                .put("source", "api").put("region", "cn").put("accountLabel", "Pay-as-you-go").put("status", "unauthorized")
                .put("windows", new org.json.JSONArray().put(new org.json.JSONObject().put("kind", "billing").put("metric", "credits").put("remaining", 14.97).put("currency", "CNY")))
                .put("balance", new org.json.JSONObject().put("amount", 14.97).put("currency", "CNY").put("todaySpend", 0).put("monthSpend", 5.66));
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false)).put("limits",
                new org.json.JSONObject().put("providers", new org.json.JSONArray().put(api).put(code)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 2 && document.querySelector('[data-limit-linked-group]')");
        assertEquals("true", evaluate("document.querySelectorAll('[data-limit-account]')[0].textContent.includes('MiniMax Code') && document.querySelectorAll('[data-limit-account]')[1].textContent.includes('MiniMax API')"));
        assertEquals("true", evaluate("document.body.innerText.includes('4624.00 积分') && document.body.innerText.includes('无限额') && document.body.innerText.includes('3/20 次') && document.body.innerText.includes('API 凭据失效')"));
        assertEquals("true", evaluate("document.querySelector('[data-limit-spend]').textContent.includes('¥0.00') && document.querySelector('[data-limit-spend]').textContent.includes('—') && !document.querySelectorAll('[data-limit-account]')[0].querySelector('[data-limit-spend]')"));
    }

    @Test public void upstreamLimitsKeepOrganizationsDevicesAndWalletsDistinct() throws Exception {
        awaitConnectionPage();
        org.json.JSONArray providers = new org.json.JSONArray("["
                + "{\"provider\":\"claude\",\"accountKey\":\"sha256:one\",\"accountEmail\":\"viewer@example.com\",\"accountName\":\"Team One\",\"status\":\"ok\",\"windows\":[{\"kind\":\"session\",\"usedPercent\":25}]},"
                + "{\"provider\":\"claude\",\"accountKey\":\"sha256:two\",\"accountEmail\":\"viewer@example.com\",\"accountName\":\"Team Two\",\"status\":\"ok\",\"windows\":[{\"kind\":\"session\",\"usedPercent\":75}]},"
                + "{\"provider\":\"muse\",\"sourceDeviceId\":\"workstation\",\"status\":\"ok\",\"windows\":[{\"kind\":\"weekly\",\"usedPercent\":80}]},"
                + "{\"provider\":\"muse\",\"sourceDeviceId\":\"laptop\",\"status\":\"notConfigured\",\"windows\":[]},"
                + "{\"provider\":\"ollama\",\"status\":\"ok\",\"windows\":["
                + "{\"kind\":\"billing\",\"label\":\"Included credits\",\"metric\":\"credits\",\"remaining\":52.5,\"used\":7.5,\"limit\":60,\"usedPercent\":12.5,\"currency\":\"USD\"},"
                + "{\"kind\":\"billing\",\"label\":\"Credit balance\",\"metric\":\"credits\",\"remaining\":18.25,\"currency\":\"USD\",\"showMeter\":false,\"resetDescription\":\"Refills to $30 in 3 weeks.\"},"
                + "{\"kind\":\"billing\",\"label\":\"Monthly credits used\",\"metric\":\"spend\",\"used\":4.5,\"currency\":\"USD\",\"showMeter\":false}]}]");
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        stats.put("limits", new org.json.JSONObject().put("providers", providers));
        stats.put("devices", new org.json.JSONArray()
                .put(new org.json.JSONObject().put("deviceId", "workstation").put("hostname", "Development"))
                .put(new org.json.JSONObject().put("deviceId", "laptop").put("hostname", "Development")));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 4 && Boolean(document.querySelector('[data-limits-show-hidden]'))");
        evaluate("document.querySelector('[data-limits-show-hidden]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 5");
        assertEquals("true", evaluate("new Set(Array.from(document.querySelectorAll('[data-limit-account]'), row => row.dataset.limitAccount)).size === 5"));
        assertEquals("true", evaluate("document.body.innerText.includes('Development · workstation') && document.body.innerText.includes('Development · laptop') && document.body.innerText.includes('未配置')"));
        assertEquals("true", evaluate("(() => { const card = Array.from(document.querySelectorAll('[data-limit-account]')).find(row => row.innerText.includes('Ollama'));"
                + " return card.innerText.includes('剩余 $52.50') && card.innerText.includes('已用 $7.50 / 总额 $60.00')"
                + " && card.innerText.includes('剩余 $18.25') && card.innerText.includes('$4.50')"
                + " && card.innerText.includes('Refills to $30 in 3 weeks.') && card.querySelectorAll('[style]').length === 1; })()"));
        // Replacing and removing same-email rows must not leave a reconciled
        // card behind under React's keyed list updates.
        stats.getJSONObject("limits").put("providers", new org.json.JSONArray()
                .put(providers.getJSONObject(1)).put(providers.getJSONObject(0)));
        publishStats(stats);
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 2 && document.querySelector('[data-limit-account]').innerText.includes('Team Two')");
        stats.getJSONObject("limits").put("providers", new org.json.JSONArray().put(providers.getJSONObject(1)));
        publishStats(stats);
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 1 && !document.getElementById('content').innerText.includes('Team One')");
    }

    @Test public void copilotKeepsNamedAccountsAndShowsAnExpiredLoginByDefault() throws Exception {
        awaitConnectionPage();
        org.json.JSONArray providers = new org.json.JSONArray("""
                [
                  {"provider":"copilot","accountKey":"sha256:personal","accountName":"same-login",
                   "source":"api","sourceDetail":"managed","status":"ok",
                   "windows":[{"kind":"billing","label":"Premium","usedPercent":25}]},
                  {"provider":"copilot","accountKey":"sha256:enterprise","accountName":"same-login",
                   "source":"api","sourceDetail":"managed","status":"unauthorized","windows":[]},
                  {"provider":"copilot","source":"api","status":"notConfigured","windows":[]}
                ]
                """);
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false))
                .put("limits", new org.json.JSONObject().put("providers", providers));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 2");
        assertEquals("true", evaluate("(() => { const cards = [...document.querySelectorAll('[data-limit-account]')];"
                + " return cards[0].dataset.limitAccount !== cards[1].dataset.limitAccount"
                + " && cards.every(card => card.innerText.includes('same-login'))"
                + " && cards.some(card => card.innerText.includes('Premium') && card.innerText.includes('25%'))"
                + " && cards.some(card => card.innerText.includes('需重新登录') && !card.innerText.includes('Premium')); })()"));
    }

    @Test public void upstream84ShowsMuseProductsCreditsAndSessionMetadata() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        org.json.JSONObject row = stats.getJSONObject("periods").getJSONObject("today")
                .getJSONObject("sessions").getJSONObject("codex:test");
        row.put("reasoningEffort", "high").put("models", new org.json.JSONObject().put("gpt-5", 1234))
                .put("promptCache", new org.json.JSONObject().put("observedAt", java.time.Instant.now().toString()).put("ttlSeconds", 1800))
                .put("modelTokenComponents", new org.json.JSONObject().put("gpt-5", new org.json.JSONObject()
                        .put("totalTokens", 80).put("inputTokens", 20).put("outputTokens", 20)
                        .put("cacheReadTokens", 30).put("cacheWriteTokens", 10)));
        String tomorrow = java.time.Instant.now().plusSeconds(86400).toString();
        org.json.JSONArray providers = new org.json.JSONArray("["
                + "{\"provider\":\"muse\",\"source\":\"cli\",\"sourceDeviceId\":\"test-pc\",\"status\":\"ok\",\"windows\":[{\"kind\":\"session\",\"usedPercent\":25}]},"
                + "{\"provider\":\"muse\",\"source\":\"web\",\"sourceDeviceId\":\"test-pc\",\"status\":\"ok\",\"windows\":["
                + "{\"kind\":\"weekly\",\"usedPercent\":3,\"resetsAt\":\"" + tomorrow + "\",\"resetDescription\":\"2.8B tokens left\"},"
                + "{\"kind\":\"billing\",\"metric\":\"credits\",\"remaining\":60,\"currency\":\"USD\",\"showMeter\":false,\"resetDescription\":\"1.5B tokens left\"}]},"
                + "{\"provider\":\"manus\",\"status\":\"ok\",\"windows\":[{\"kind\":\"billing\",\"metric\":\"credits\",\"remaining\":1180,\"currency\":\"CREDITS\",\"showMeter\":false}]}]");
        stats.put("limits", new org.json.JSONObject().put("providers", providers));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 3");
        assertEquals("true", evaluate("new Set(Array.from(document.querySelectorAll('[data-limit-account]'), row => row.dataset.limitAccount)).size === 3"));
        assertEquals("true", evaluate("document.body.innerText.includes('Muse Code') && document.body.innerText.includes('Muse') && !document.body.innerText.includes('Muse (Meta)') && document.body.innerText.includes('Manus')"));
        assertEquals("true", evaluate("document.body.innerText.includes('2.8B tokens left') && document.body.innerText.includes('剩余 1.5B Tokens') && document.body.innerText.includes('1180.00 积分') && !document.body.innerText.includes('$60.00')"));
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-reasoning-effort=\"high\"]')");
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelector('[data-session-detail]')");
        evaluate("document.querySelector('[data-session-detail]').click()");
        awaitScript("document.getElementById('page-title').textContent === '会话详情'");
        assertEquals("true", evaluate("document.body.innerText.includes('推理强度') && document.body.innerText.includes('high') && !document.body.innerText.includes('预计租约还剩')"));
        assertEquals("true", evaluate("document.querySelector('[data-model-components=\"gpt-5\"]').innerText.includes('80 / 1,234 Tokens') && document.body.innerText.includes('其余 Tokens 的组成未知')"));
    }

    @Test public void upstream85FiltersToolsAndShowsEverySourceDevice() throws Exception {
        awaitConnectionPage();
        String now = java.time.Instant.now().toString();
        org.json.JSONObject main = new org.json.JSONObject().put("client", "codex").put("sessionId", "main")
                .put("title", "Remote work").put("totalTokens", 100).put("costUsd", 1).put("lastUsedAt", now);
        org.json.JSONObject child = new org.json.JSONObject().put("client", "claude").put("sessionId", "child")
                .put("parentClient", "codex").put("parentSessionId", "main").put("title", "Delegated task")
                .put("totalTokens", 50).put("costUsd", 0.5).put("lastUsedAt", now);
        org.json.JSONObject other = new org.json.JSONObject().put("client", "senpi").put("sessionId", "other")
                .put("totalTokens", 25).put("lastUsedAt", now);
        org.json.JSONObject sessions = new org.json.JSONObject().put("codex:main", main)
                .put("claude:child", child).put("senpi:other", other);
        org.json.JSONObject periods = new org.json.JSONObject().put("today", new org.json.JSONObject()
                .put("totalTokens", 175).put("sessions", sessions));
        org.json.JSONArray devices = new org.json.JSONArray()
                .put(new org.json.JSONObject().put("deviceId", "laptop").put("hostname", "Work").put("deviceKind", "laptop")
                        .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("sessions", new org.json.JSONObject().put("codex:main", main)))))
                .put(new org.json.JSONObject().put("deviceId", "server").put("hostname", "Work").put("deviceKind", "server")
                        .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("sessions", new org.json.JSONObject().put("claude:child", child).put("senpi:other", other)))));
        org.json.JSONObject stats = new org.json.JSONObject().put("periods", periods).put("devices", devices);
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelectorAll('.session').length === 2 && document.querySelector('[data-session-tool=\"claude\"]')");
        evaluate("document.querySelector('[data-session-tool=\"claude\"]').click()");
        awaitScript("document.querySelectorAll('.session').length === 1 && document.querySelector('[data-session-tool=\"claude\"]').getAttribute('aria-pressed') === 'true'");
        assertEquals("true", evaluate("document.querySelector('.session').textContent.includes('150') && document.querySelectorAll('[data-session-device]').length === 2"));
        assertEquals("true", evaluate("document.querySelector('[data-session-device=\"laptop\"] [data-device-kind=\"laptop\"]') && Boolean(document.querySelector('[data-session-device=\"server\"] [data-device-kind=\"server\"]'))"));
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelectorAll('[data-session-member]').length === 2");
        evaluate("document.querySelector('[data-session-member=\"claude%3Achild\"]').click()");
        awaitScript("document.getElementById('page-title').textContent === '会话详情' && document.querySelector('[data-device-kind=\"server\"]')");
        assertEquals("true", evaluate("window.handleBackNavigation()"));
        awaitScript("document.querySelector('[data-session-tool=\"claude\"]').getAttribute('aria-pressed') === 'true'");
        sessions.remove("claude:child");
        publishStats(stats);
        awaitScript("!document.querySelector('[data-session-tool=\"claude\"]') && document.querySelector('[data-session-tool=\"\"]').getAttribute('aria-pressed') === 'true'");
        evaluate("document.querySelector('[data-page=\"devices\"]').click()");
        awaitScript("document.querySelector('[data-device-kind=\"laptop\"]') && document.querySelector('[data-device-kind=\"server\"]')");
    }

    private void publishStats(org.json.JSONObject stats) throws Exception {
        String snapshot = new org.json.JSONObject().put("type", "stats").put("data", stats)
                .put("fetchedAt", System.currentTimeMillis()).toString();
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(snapshot) + ")");
    }

    @Test public void endedFilterNeverIncludesUnknownIdleOrArchivedSessions() throws Exception {
        awaitConnectionPage();
        long now = System.currentTimeMillis();
        String fresh = java.time.Instant.ofEpochMilli(now - 1000).toString();
        org.json.JSONObject sessions = new org.json.JSONObject()
                .put("codex:running", new org.json.JSONObject().put("client", "codex").put("sessionId", "running")
                        .put("lastUsedAt", fresh).put("turnEnded", false))
                .put("codex:ended", new org.json.JSONObject().put("client", "codex").put("sessionId", "ended")
                        .put("lastUsedAt", fresh).put("turnEnded", true))
                .put("codex:idle", new org.json.JSONObject().put("client", "codex").put("sessionId", "idle")
                        .put("lastUsedAt", java.time.Instant.ofEpochMilli(now - 700000).toString()).put("turnEnded", false))
                .put("codex:archived", new org.json.JSONObject().put("client", "codex").put("sessionId", "archived")
                        .put("lastUsedAt", fresh).put("archived", true));
        org.json.JSONObject periods = new org.json.JSONObject().put("today", new org.json.JSONObject()
                .put("totalTokens", 10).put("sessions", sessions));
        org.json.JSONObject stats = new org.json.JSONObject().put("periods", periods).put("devices", new org.json.JSONArray()
                .put(new org.json.JSONObject().put("deviceId", "pc").put("stale", false)
                        .put("updatedAt", fresh).put("periods", periods)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelectorAll('.session').length === 4 && document.querySelector('[data-session-status-filter=\"ended\"]').textContent.replace(/\\s/g,'') === '已结束1'");
        evaluate("document.querySelector('[data-session-status-filter=\"ended\"]').click()");
        awaitScript("document.querySelectorAll('.session').length === 1 && document.querySelector('[data-session-state=\"ended\"]')");
        evaluate("window.receiveNative({type:'status',state:'offline'})");
        awaitScript("document.querySelectorAll('.session').length === 0 && document.querySelector('[data-session-status-filter=\"ended\"]').textContent.replace(/\\s/g,'') === '已结束0'");
        evaluate("document.querySelector('[data-session-status-filter=\"all\"]').click()");
        awaitScript("document.querySelectorAll('[data-session-state=\"unknown\"]').length === 3");
        publishStats(stats);
        evaluate("window.receiveNative({type:'lifecycle',foreground:false})");
        awaitScript("document.querySelectorAll('[data-session-state=\"unknown\"]').length === 3 && document.querySelector('[data-session-status-filter=\"ended\"]').textContent.replace(/\\s/g,'') === '已结束0'");
        evaluate("window.receiveNative({type:'lifecycle',foreground:true})");
        String expired = new org.json.JSONObject().put("type", "stats").put("data", stats).put("fetchedAt", now - 30000).toString();
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(expired) + ")");
        awaitScript("document.querySelectorAll('[data-session-state=\"unknown\"]').length === 3 && document.querySelector('[data-session-status-filter=\"ended\"]').textContent.replace(/\\s/g,'') === '已结束0'");
    }

    @Test public void overviewDevicesKeepUnavailablePeriodsSeparateFromZero() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        String now = java.time.Instant.now().toString();
        stats.getJSONArray("devices")
                .put(new org.json.JSONObject().put("deviceId", "zero").put("updatedAt", now)
                        .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("totalTokens", 0).put("costUsd", 0))))
                .put(new org.json.JSONObject().put("deviceId", "missing").put("updatedAt", now)
                        .put("periods", new org.json.JSONObject()))
                .put(new org.json.JSONObject().put("deviceId", "expired").put("updatedAt", now)
                        .put("periods", stats.getJSONObject("periods"))
                        .put("periodWindows", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("endsAt", java.time.Instant.now().minusSeconds(60).toString()))));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        awaitScript("document.querySelectorAll('[data-overview-device]').length === 4");
        assertEquals("true", evaluate("document.querySelector('[data-overview-device=\"missing\"]').textContent.includes('暂无读数') && document.querySelector('[data-overview-device=\"missing\"]').textContent.includes('—')"));
        assertEquals("true", evaluate("document.querySelector('[data-overview-device=\"expired\"]').textContent.includes('周期已结束') && document.querySelector('[data-overview-device=\"expired\"]').textContent.includes('—')"));
        assertEquals("true", evaluate("document.querySelector('[data-overview-device=\"zero\"]').textContent.includes('$0.00') && !document.querySelector('[data-overview-device=\"zero\"]').textContent.includes('—')"));
        evaluate("document.querySelector('[data-overview-device=\"zero\"]').click()");
        awaitScript("document.querySelector('[data-clear-device]') && document.querySelector('.token-total').textContent.trim() === '0'");
        evaluate("document.querySelector('[data-clear-device]').click()");
        awaitScript("document.querySelectorAll('[data-overview-device]').length === 4 && document.querySelector('.token-total').textContent.trim() === window.MonitorModel.compact(1234)");
    }

    @Test public void overviewBreakdownSupportsPerDeviceDistributionToolsAndQuickFilter() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        String now = java.time.Instant.now().toString();
        stats.getJSONArray("devices").getJSONObject(0)
                .put("hostname", "Development").put("osName", "macOS")
                .getJSONObject("periods").getJSONObject("today")
                .put("clients", new org.json.JSONObject().put("codex", 1000))
                .put("clientCosts", new org.json.JSONObject().put("codex", 1.0));
        stats.getJSONArray("devices")
                .put(new org.json.JSONObject().put("deviceId", "dup-linux").put("hostname", "Development")
                        .put("deviceKind", "linux").put("osName", "Ubuntu").put("updatedAt", now)
                        .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("totalTokens", 400).put("costUsd", 2.5)
                                .put("clients", new org.json.JSONObject().put("claude", 400))
                                .put("clientCosts", new org.json.JSONObject().put("claude", 2.5)))))
                .put(new org.json.JSONObject().put("deviceId", "zero").put("hostname", "Idle").put("updatedAt", now)
                        .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("totalTokens", 0).put("costUsd", 0))))
                .put(new org.json.JSONObject().put("deviceId", "missing").put("hostname", "Silent").put("updatedAt", now)
                        .put("periods", new org.json.JSONObject()))
                .put(new org.json.JSONObject().put("deviceId", "expired").put("hostname", "TimedOut").put("updatedAt", now)
                        .put("periods", stats.getJSONObject("periods"))
                        .put("periodWindows", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("endsAt", java.time.Instant.now().minusSeconds(60).toString()))))
                .put(new org.json.JSONObject().put("deviceId", "agentserver-mz32-ar0-00")
                        .put("hostname", "WIN-RJGDG7FKQ7M-AGENT").put("osName", "Debian GNU/Linux")
                        .put("osVersion", "13 (trixie) build 26100").put("updatedAt", now)
                        .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject()
                                .put("totalTokens", 50).put("costUsd", 0.1))));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        awaitScript("Array.from(document.querySelectorAll('[data-breakdown]')).map(el => el.getAttribute('data-breakdown')).join(',') === 'clients,devices,models,projects'");
        evaluate("document.querySelector('[data-overview-devices-jump=\"true\"]').click()");
        awaitScript("document.querySelector('[data-breakdown=\"devices\"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('[data-breakdown-device]').length === 6");
        assertEquals("true", evaluate("document.querySelector('[data-breakdown-device=\"test-pc\"]').textContent.includes('Development') && document.querySelector('[data-breakdown-device=\"dup-linux\"]').textContent.includes('dup-linux')"));
        assertEquals("true", evaluate("(() => { const card = document.querySelector('[data-breakdown-device=\"agentserver-mz32-ar0-00\"]'); return Boolean(card) && card.scrollWidth <= card.clientWidth && Array.from(card.querySelectorAll('span')).every(s => s.scrollWidth <= s.clientWidth + 1 && getComputedStyle(s).textOverflow !== 'ellipsis'); })()"));
        assertEquals("true", evaluate("document.querySelector('[data-breakdown-device=\"zero\"]').textContent.includes('$0.00') && !document.querySelector('[data-breakdown-device=\"zero\"]').textContent.includes('—')"));
        assertEquals("true", evaluate("document.querySelector('[data-breakdown-device=\"missing\"]').textContent.includes('暂无读数') && document.querySelector('[data-breakdown-device=\"missing\"]').textContent.includes('—')"));
        assertEquals("true", evaluate("document.querySelector('[data-breakdown-device=\"expired\"]').textContent.includes('周期已结束') && document.querySelector('[data-breakdown-device=\"expired\"]').textContent.includes('—')"));
        evaluate("document.querySelector('[data-breakdown-device-toggle=\"test-pc\"]').click()");
        awaitScript("document.querySelector('[data-breakdown-device-tools=\"test-pc\"]') !== null");
        assertEquals("true", evaluate("document.querySelector('[data-breakdown-device-tools=\"test-pc\"]').textContent.includes('Codex') && document.querySelector('[data-breakdown-device-tools=\"test-pc\"]').textContent.includes('未归因')"));
        evaluate("document.querySelector('[data-breakdown-sort=\"cost\"]').click()");
        awaitScript("document.querySelectorAll('[data-breakdown-device]')[0].getAttribute('data-breakdown-device') === 'dup-linux'");
        evaluate("const input = document.querySelector('[data-breakdown-search=\"true\"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, 'Ubuntu'); input.dispatchEvent(new Event('input', { bubbles: true }));");
        awaitScript("document.querySelectorAll('[data-breakdown-device]').length === 1 && document.querySelector('[data-breakdown-device=\"dup-linux\"]') !== null");
        evaluate("document.querySelector('[data-breakdown-device-filter=\"dup-linux\"]').click()");
        awaitScript("document.getElementById('device').value === 'dup-linux' && !document.querySelector('[data-breakdown=\"devices\"]') && document.querySelector('[data-breakdown=\"clients\"]').getAttribute('aria-pressed') === 'true'");
    }

    @Test public void devicePickerDialogSelectsDevicesAndHandlesBackNavigation() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        String now = java.time.Instant.now().toString();
        stats.getJSONArray("devices")
                .put(new org.json.JSONObject().put("deviceId", "lab-server").put("hostname", "Lab-Server")
                        .put("deviceKind", "server").put("stale", true).put("updatedAt", now));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        publishStats(stats);
        awaitScript("document.getElementById('device-picker-trigger') && document.getElementById('device-picker-trigger').textContent.includes('全部设备')");
        evaluate("document.getElementById('device-picker-trigger').click()");
        awaitScript("document.querySelector('#device-picker-dialog[open]') && document.querySelector('[data-device-option=\"lab-server\"]')");
        assertEquals("true", evaluate("document.querySelector('[data-device-option=\"lab-server\"] [data-device-kind=\"server\"]') !== null && document.querySelector('[data-device-option=\"lab-server\"]').textContent.includes('过期')"));
        assertEquals("true", evaluate("window.handleBackNavigation()"));
        awaitScript("!document.querySelector('#device-picker-dialog[open]')");
        evaluate("document.getElementById('device-picker-trigger').click()");
        awaitScript("document.querySelector('#device-picker-dialog[open]')");
        evaluate("document.querySelector('[data-device-option=\"test-pc\"]').click()");
        awaitScript("!document.querySelector('#device-picker-dialog[open]') && document.getElementById('device').value === 'test-pc' && !document.querySelector('.history-chart')");
        evaluate("document.getElementById('device-picker-trigger').click()");
        awaitScript("document.querySelector('#device-picker-dialog[open]')");
        evaluate("document.querySelector('[data-device-option=\"\"]').click()");
        awaitScript("!document.querySelector('#device-picker-dialog[open]') && document.getElementById('device').value === '' && Boolean(document.querySelector('.history-chart'))");
    }

    @Test public void dailyTrendKeepsRealDatesAndSelectionAcrossRefresh() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        stats.put("historyPreview", new org.json.JSONObject().put("daily", new org.json.JSONArray()
                .put(new org.json.JSONObject().put("date", "2026-10-20").put("tokens", 100).put("cost", 0.5))
                .put(new org.json.JSONObject().put("date", "2026-10-22").put("tokens", 300).put("cost", 1.25))));
        String snapshot = new org.json.JSONObject().put("type", "stats").put("data", stats)
                .put("fetchedAt", System.currentTimeMillis()).toString();
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(snapshot) + ")");
        awaitScript("document.querySelectorAll('[data-trend]').length === 2");
        assertEquals("true", evaluate("document.querySelectorAll('[data-trend]').length === 2 && !document.body.innerText.includes('2026-10-21')"));
        evaluate("document.querySelector('[data-trend=\"2026-10-20\"]').click()");
        evaluate("document.querySelector('[data-daily-toggle]').click()");
        awaitScript("document.querySelector('[data-daily-values]')");
        evaluate("document.querySelector('[data-chart-mode=\"cumulative\"]').click()");
        awaitScript("document.querySelector('.history-chart').getAttribute('aria-label').includes('400 tokens')");
        assertEquals("true", evaluate("document.querySelector('.history-chart').getAttribute('aria-label').includes('400 tokens')"));
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(snapshot) + ")");
        assertEquals("true", evaluate("Boolean(document.querySelector('[data-trend=\"2026-10-20\"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-daily-values]'))"));
        assertEquals("true", evaluate("document.querySelector('.trend-selection').textContent.includes('$0.50')"));
        evaluate("document.getElementById('device').value = 'test-pc'; document.getElementById('device').dispatchEvent(new Event('change', {bubbles:true}))");
        awaitScript("!document.querySelector('.history-chart') && !document.querySelector('.trend-card')");
        assertEquals("true", evaluate("!document.querySelector('.history-chart') && !document.querySelector('.trend-card')"));
        evaluate("document.querySelector('[data-page=\"settings\"]').click()");
        awaitScript("document.querySelector('#settings-notifications #completion-settings')");
        assertEquals("true", evaluate("document.querySelector('#settings-notifications #completion-settings') && document.querySelectorAll('#monitor-enabled').length === 1"));
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('#session-tools #completion-settings')");
        assertEquals("true", evaluate("document.querySelector('#session-tools #completion-settings') && document.querySelectorAll('#monitor-enabled').length === 1"));
    }

    @Test public void antigravitySubagentsGroupAndNavigateByTheirAccountingKeys() throws Exception {
        awaitConnectionPage();
        String now = java.time.Instant.now().toString();
        org.json.JSONObject sessions = new org.json.JSONObject().put("antigravity:main",
                new org.json.JSONObject().put("client", "antigravity").put("sessionId", "main")
                        .put("title", "产品SKILL").put("totalTokens", 98498400).put("costUsd", 1)
                        .put("lastUsedAt", now));
        for (int i = 0; i < 16; i++) {
            sessions.put("antigravity:child-" + i, new org.json.JSONObject()
                    .put("client", "antigravity").put("sessionId", "child-" + i)
                    .put("parentSessionId", "main").put("title", "子代理 " + i)
                    .put("totalTokens", 100).put("costUsd", 0.1).put("lastUsedAt", now));
        }
        org.json.JSONObject periods = new org.json.JSONObject().put("today",
                new org.json.JSONObject().put("sessions", sessions).put("totalTokens", 98500000));
        org.json.JSONObject stats = new org.json.JSONObject().put("periods", periods)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "pc").put("updatedAt", now).put("stale", false).put("periods", periods)));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        String snapshot = new org.json.JSONObject().put("type", "stats").put("data", stats)
                .put("fetchedAt", System.currentTimeMillis()).toString();
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(snapshot) + ")");
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-subagent-count=\"16\"]')");
        assertEquals("true", evaluate("document.querySelectorAll('.session').length === 1 && document.querySelector('.session').textContent.includes('98,500,000')"));
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelectorAll('[data-session-member]').length === 17");
        evaluate("document.querySelector('[data-session-member=\"antigravity%3Achild-0\"]').click()");
        awaitScript("document.getElementById('page-title').textContent === '会话详情' && document.body.innerText.includes('child-0')");
        assertEquals("true", evaluate("window.handleBackNavigation()"));
        awaitScript("document.querySelector('[data-subagent-count=\"16\"]')");
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelectorAll('[data-session-member]').length === 17");
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(snapshot) + ")");
        assertEquals("true", evaluate("document.querySelector('.session-toggle').getAttribute('aria-expanded') === 'true'"));
    }

    @Test public void statsRefreshUsesCurrentClockAndKeepsTheSessionExpanded() throws Exception {
        awaitConnectionPage();
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        String initial = new org.json.JSONObject().put("type", "stats").put("data", new org.json.JSONObject(testStats(false)))
                .put("fetchedAt", System.currentTimeMillis()).toString();
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(initial) + ")");
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-session-state=\"running\"][data-state-source=\"native\"]')");
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelector('.session-toggle').getAttribute('aria-expanded') === 'true'");
        Thread.sleep(1100);
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        org.json.JSONObject aggregate = stats.getJSONObject("periods").getJSONObject("today");
        org.json.JSONObject owned = stats.getJSONArray("devices").getJSONObject(0).getJSONObject("periods").getJSONObject("today");
        for (org.json.JSONObject period : new org.json.JSONObject[] { aggregate, owned }) {
            period.put("totalTokens", 2468);
            period.getJSONObject("sessions").getJSONObject("codex:test").put("totalTokens", 2468);
        }
        String refreshed = new org.json.JSONObject().put("type", "stats").put("data", stats)
                .put("fetchedAt", System.currentTimeMillis()).toString();
        evaluate("window.receiveNative(" + org.json.JSONObject.quote(refreshed) + ")");
        awaitScript("document.querySelector('.session').textContent.includes('2,468')");
        assertEquals("true", evaluate("Boolean(document.querySelector('[data-session-state=\"running\"][data-state-source=\"native\"]'))"));
        assertEquals("true", evaluate("document.querySelector('.session-toggle').getAttribute('aria-expanded') === 'true'"));
    }

    @Test public void conversationIsRequestedOnClickPagedAndRenderedAsText() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        String revision = "aaaaaaaaaaaaaaaaaaaaaaaa";
        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (first.contains("/api/session-conversations?") && header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        String body;
                        if (first.contains("/api/session-conversations?")) {
                            boolean next = first.contains("cursor=" + revision + "%3A2");
                            org.json.JSONArray messages = new org.json.JSONArray();
                            if (next) {
                                messages.put(new org.json.JSONObject().put("id", "2").put("role", "tool").put("kind", "tool_result")
                                        .put("text", "native tool output").put("timestamp", "").put("continued", false));
                            } else {
                                messages.put(new org.json.JSONObject().put("id", "0").put("role", "user").put("kind", "message")
                                        .put("text", "native conversation question").put("timestamp", "").put("continued", false));
                                messages.put(new org.json.JSONObject().put("id", "1").put("role", "assistant").put("kind", "message")
                                        .put("text", "<img id=unsafe-conversation src=x onerror=alert(1)>native reply").put("timestamp", "").put("continued", false));
                            }
                            body = new org.json.JSONObject().put("revision", revision).put("nextCursor", next ? "" : revision + ":2")
                                    .put("incomplete", false).put("messages", messages).toString();
                        } else body = first.contains("/api/subscriptions ") ? "{\"subscriptions\":[],\"updatedAt\":\"\"}" : testStats(false);
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (Exception error) { if (!server.isClosed()) throw new RuntimeException(error); }
                }
            }, "conversation-test-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'conversation-test-secret', true)");
                awaitScript("document.querySelector('.token-total')");
                evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
                awaitScript("document.querySelector('.session-toggle')");
                evaluate("document.querySelector('.session-toggle').click()");
                awaitScript("document.querySelector('[data-session-detail]')");
                evaluate("document.querySelector('[data-session-detail]').click()");
                awaitScript("document.querySelector('[data-read-conversation]:not(:disabled)')");
                assertEquals(0, requests.stream().filter(value -> value.contains("/api/session-conversations?")).count());
                evaluate("document.querySelector('[data-read-conversation]').click()");
                awaitScript("document.querySelector('[data-conversation-messages]').textContent.includes('native conversation question')");
                assertEquals("true", evaluate("document.querySelector('[data-conversation-messages]').textContent.includes('<img id=unsafe-conversation') && !document.getElementById('unsafe-conversation')"));
                assertEquals("true", evaluate("document.querySelectorAll('[data-message-role=\"user\"]').length === 1 && document.querySelectorAll('[data-message-role=\"assistant\"]').length === 1"));
                evaluate("document.querySelector('[data-more-conversation]').click()");
                awaitScript("document.querySelector('[data-event-group-toggle]') && !document.querySelector('[data-message-role=\"tool\"]') && !document.querySelector('[data-more-conversation]')");
                evaluate("document.querySelector('[data-event-group-toggle]').click()");
                awaitScript("document.querySelector('[data-message-role=\"tool\"]')");
                evaluate("document.querySelector('[data-message-role=\"tool\"]').open = true");
                assertEquals("true", evaluate("document.querySelector('[data-message-role=\"tool\"]').textContent.includes('native tool output')"));
                assertEquals(2, requests.stream().filter(value -> value.contains("/api/session-conversations?")).count());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer conversation-test-secret")));
                evaluate("document.querySelector('[data-back-sessions]').click()");
                awaitScript("document.querySelector('.session') && !document.querySelector('[data-conversation-messages]')");
            } finally {
                scenario.close();
                scenario = null;
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void sessionRealtimeUsesSourceDeltasAndClearsOnBackground() throws Exception {
        awaitConnectionPage();
        org.json.JSONObject stats = new org.json.JSONObject(testStats(false));
        org.json.JSONObject today = stats.getJSONObject("periods").getJSONObject("today");
        org.json.JSONObject row = today.getJSONObject("sessions").getJSONObject("codex:test");
        org.json.JSONObject device = stats.getJSONArray("devices").getJSONObject(0);
        device.getJSONObject("periods").put("today", today);
        row.put("totalTokens", 100000).put("timedOutputTokens", 33000).put("timedDurationMs", 1000000);
        today.put("totalTokens", 100000);
        evaluate("window.receiveNative({type:'connection',url:'https://realtime.example'})");
        publishStats(stats);
        awaitScript("document.querySelector('.token-total')");
        evaluate("window.receiveNative({type:'status',state:'online'})");
        awaitScript("document.querySelector('.token-total') && document.getElementById('status-label').textContent==='已连接'");
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('.session-toggle')");
        evaluate("document.querySelector('.session-toggle').click()");
        awaitScript("document.querySelector('[data-session-detail]')");
        evaluate("document.querySelector('[data-session-detail]').click()");
        awaitScript("document.querySelector('[data-session-realtime]')");
        assertEquals("true", evaluate("document.querySelector('[data-rate-output=\"second\"]').textContent==='—'"));

        long end = System.currentTimeMillis();
        String first = java.time.Instant.ofEpochMilli(end - 5000).toString();
        String second = java.time.Instant.ofEpochMilli(end).toString();
        device.put("periodWindows", new org.json.JSONObject().put("today", new org.json.JSONObject()
                .put("key", second.substring(0, 10)).put("endsAt", java.time.Instant.ofEpochMilli(end + 3600000).toString())));
        row.put("outputTokens", 10000);
        device.put("updatedAt", first).put("receivedAt", first);
        evaluate("window.receiveNative({type:'stats',data:" + stats + ",fetchedAt:Date.now()})");
        awaitScript("document.querySelector('[data-session-realtime]').dataset.realtimeState==='waiting'");
        row.put("outputTokens", 10150);
        device.put("updatedAt", second).put("receivedAt", second);
        evaluate("window.receiveNative({type:'stats',data:" + stats + ",fetchedAt:Date.now()})");
        awaitScript("document.querySelector('[data-rate-output=\"second\"]').textContent==='30'");
        assertEquals("true", evaluate("Number(document.querySelector('[data-rate-output=\"minute\"]').textContent.replace(/,/g,''))===1800"));
        assertEquals("true", evaluate("document.querySelectorAll('[data-realtime-chart] polyline').length===1"));
        evaluate("window.receiveNative({type:'status',state:'offline'})");
        awaitScript("document.querySelector('[data-session-realtime]').dataset.realtimeState==='unavailable'");
        assertEquals("true", evaluate("document.querySelector('[data-rate-output=\"second\"]').textContent==='—'"));
        evaluate("window.receiveNative({type:'lifecycle',foreground:false})");
        awaitScript("!document.querySelector('[data-realtime-chart] polyline')");
    }

    @Test public void nativeBridgeConnectsAndDisplaysAuthenticatedHubStats() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        AtomicReference<String> completedStats = new AtomicReference<>();
        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else {
                            // Generate active evidence after the client's request began.
                            // A request-start clock would discard every active baseline.
                            Thread.sleep(100L);
                            String ended = completedStats.get();
                            body = ended == null ? testStats(false) : ended;
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException canceled) {
                        // Moving the viewer to the background cancels its in-flight
                        // foreground read; the fixture must keep serving the monitor.
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'startup-test-secret', true)");
                awaitScript("document.querySelector('.token-total') && document.querySelector('.token-total').textContent === '1.23K'");
                awaitScript("document.getElementById('status-label').textContent === '已连接'");
                assertEquals("true", evaluate("document.body.innerText.includes('$1.25') && document.querySelectorAll('.trend-bar').length === 1"));
                evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
                awaitScript("document.querySelector('[data-session-state=\"running\"][data-state-source=\"native\"]')");
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
                awaitScript("document.querySelector('[data-session-state=\"unknown\"]') && document.body.innerText.includes('已暂停')");
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
                awaitScript("document.querySelector('[data-session-state=\"running\"][data-state-source=\"native\"]')");
                if (android.os.Build.VERSION.SDK_INT >= 33) {
                    InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(
                            "com.tokenmonitor.android", android.Manifest.permission.POST_NOTIFICATIONS);
                }
                evaluate("window.HubNative.monitor(true)");
                long deadline = System.currentTimeMillis() + 20000;
                while ((!SessionMonitorService.running() || SessionMonitorService.lastReadAt() == 0) && System.currentTimeMillis() < deadline) Thread.sleep(100);
                assertTrue("Background monitor must establish an active baseline", SessionMonitorService.running() && SessionMonitorService.lastReadAt() > 0);
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
                // Reuse one end event to verify that repeated snapshots stay single-shot.
                completedStats.set(testStats(true));
                android.app.NotificationManager manager = InstrumentationRegistry.getInstrumentation().getTargetContext().getSystemService(android.app.NotificationManager.class);
                android.service.notification.StatusBarNotification completion = null;
                deadline = System.currentTimeMillis() + 20000;
                while (completion == null && System.currentTimeMillis() < deadline) {
                    for (android.service.notification.StatusBarNotification item : manager.getActiveNotifications()) {
                        if (item.getTag() != null && item.getTag().startsWith("session:")) completion = item;
                    }
                    if (completion == null) Thread.sleep(100);
                }
                assertNotNull("Explicit end must notify while the viewer is stopped", completion);
                assertNotNull(completion.getNotification().publicVersion);
                long postedAt = completion.getPostTime();
                Thread.sleep(5500);
                for (android.service.notification.StatusBarNotification item : manager.getActiveNotifications()) {
                    if (completion.getTag().equals(item.getTag())) assertEquals("Repeated ended snapshots must not re-notify", postedAt, item.getPostTime());
                }
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
                AtomicReference<Intent> launchIntent = new AtomicReference<>();
                scenario.onActivity(activity -> launchIntent.set(new Intent(activity.getIntent())));
                completion.getNotification().contentIntent.send();
                awaitScript("document.getElementById('page-title').textContent === '会话详情' && document.body.innerText.includes('codex:test')");
                scenario.onActivity(activity -> {
                    assertTrue("Notification routing must preserve the Activity launch identity",
                            launchIntent.get().filterEquals(activity.getIntent()));
                    assertFalse("Notification routing must be consumed once",
                            activity.getIntent().hasExtra(SessionNotifications.EXTRA_KEY));
                });
                // ActivityScenario must still observe lifecycle events after onNewIntent.
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
                assertEquals(androidx.lifecycle.Lifecycle.State.RESUMED, scenario.getState());
                awaitScript("document.getElementById('page-title').textContent === '会话详情'");
                assertEquals("true", evaluate("window.handleBackNavigation()"));
                awaitScript("document.getElementById('page-title').textContent === '会话与状态'");
                assertTrue(requests.contains("GET /api/stats HTTP/1.1"));
                assertTrue(requests.contains("GET /api/subscriptions HTTP/1.1"));
                assertFalse(authorizations.isEmpty());
                for (String auth : new ArrayList<>(authorizations)) assertEquals("Authorization: Bearer startup-test-secret", auth);
                for (String line : new ArrayList<>(requests)) assertTrue("Unexpected write: " + line, line.startsWith("GET "));
                evaluate("window.HubNative.disconnect()");
                awaitConnectionPage();
                assertEquals("true", evaluate("!document.querySelector('.token-total')"));
            } finally {
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void auditedUiStateTransitionsAndNativeLimitsPreferences() throws Exception {
        awaitConnectionPage();
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'status',state:'online'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + testStats(false) + "})");
        awaitScript("document.getElementById('device-picker-trigger')");

        // 1. SessionsView must survive toggling to allTime and back without hook crashes.
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-session=\"codex%3Atest\"]')");
        evaluate("document.querySelector('[data-period=\"allTime\"]').click()");
        awaitScript("document.body.innerText.includes('累计会话明细不通过 Hub 同步')");
        evaluate("document.querySelector('[data-period=\"today\"]').click()");
        awaitScript("document.querySelector('[data-session=\"codex%3Atest\"]')");

        // 2. DevicePickerDialog opened before openSession must not reopen when navigating back.
        evaluate("document.getElementById('device-picker-trigger').click()");
        awaitScript("document.querySelector('#device-picker-dialog[open]')");
        evaluate("window.receiveNative({type:'openSession',key:'codex:test'})");
        awaitScript("document.getElementById('page-title').textContent === '会话详情'");
        assertEquals("true", evaluate("!document.querySelector('#device-picker-dialog[open]')"));
        assertEquals("true", evaluate("window.handleBackNavigation()"));
        awaitScript("document.getElementById('page-title').textContent === '会话与状态'");
        assertEquals("true", evaluate("!document.querySelector('#device-picker-dialog[open]')"));

        // 3. LimitsView preferences persist via native SharedPreferences across Activity recreation.
        String statsWithLimits = new org.json.JSONObject(testStats(false))
                .put("limits", new org.json.JSONObject().put("providers", new org.json.JSONArray().put(
                        new org.json.JSONObject().put("provider", "codex").put("status", "ok")
                                .put("windows", new org.json.JSONArray().put(
                                        new org.json.JSONObject().put("kind", "session").put("usedPercent", 20))))))
                .toString();
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsWithLimits + "})");
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelector('[data-limits-mode-toggle]')");
        evaluate("document.querySelector('[data-limits-mode-toggle]').click()");
        awaitScript("document.querySelector('[data-limits-mode-toggle]').getAttribute('aria-pressed') === 'true'");
        scenario.recreate();
        awaitConnectionPage();
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsWithLimits + "})");
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelector('[data-limits-mode-toggle]')");
        assertEquals("true", evaluate("document.querySelector('[data-limits-mode-toggle]').getAttribute('aria-pressed') === 'true'"));
    }

    @Test public void reportsViewFetchesAuthenticatedHubReportsAndHandlesBackNavigation() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/reports/weekly/current?format=both")) {
                            body = "{\"ok\":true,\"report\":{\"schemaVersion\":1,\"schema\":\"token-monitor-report/v1\","
                                    + "\"reportId\":\"weekly:2026-W47\",\"granularity\":\"weekly\","
                                    + "\"period\":{\"key\":\"2026-W47\",\"label\":\"2026-W47 (2026-11-16 ~ 2026-11-22)\","
                                    + "\"startDate\":\"2026-11-16\",\"endDate\":\"2026-11-22\",\"isCurrent\":true,\"generatedAt\":\"2026-11-16T14:00:00Z\"},"
                                    + "\"hub\":{\"runtime\":\"node-hub\",\"deviceCount\":1,\"activeDeviceCount\":1,\"staleDeviceCount\":0},"
                                    + "\"coverage\":{\"tokenComponentsComplete\":true,\"projectsComplete\":true,\"projectAttributionSource\":\"daily-snapshots\",\"historyComplete\":true},"
                                    + "\"summary\":{\"totalTokens\":5000,\"knownCostUsd\":0.15,\"cacheHitRatePct\":80,\"activeDays\":1,\"projectCount\":1,\"throughput\":{\"avgOutputTokensPerSec\":50}},"
                                    + "\"projects\":[{\"key\":\"token-monitor\",\"label\":\"token-monitor\",\"tokens\":5000,\"costUsd\":0.15,\"tokenSharePct\":100,\"costSharePct\":100,"
                                    + "\"clients\":[{\"client\":\"codex\",\"tokens\":5000,\"sharePct\":100}],\"models\":[{\"model\":\"gpt-5\",\"tokens\":5000,\"sharePct\":100}]}],"
                                    + "\"clients\":[],\"models\":[],\"devices\":[],\"timeline\":[],\"signals\":[]},"
                                    + "\"aiAnalysis\":{\"schemaVersion\":1,\"generatedAt\":\"2026-11-16T14:05:00Z\",\"protocol\":\"openai-compatible\","
                                    + "\"providerLabel\":\"DeepSeek\",\"model\":\"deepseek-chat\",\"language\":\"zh-CN\","
                                    + "\"summaryMarkdown\":\"## 核心结论\\n\\n- 主力工具 **codex** 消耗 **5.00K** tokens，Team New API 余额 **$42.50**。\\n- 缓存命中率 **80.0%**，效率良好。\\n\\n| 项目 | Tokens | 占比 |\\n| --- | ---: | ---: |\\n| token-monitor | 5,000 | 100.0% |\\n\\n<img id=unsafe-ai>\",\"stale\":false},"
                                    + "\"markdown\":\"# Weekly Report 2026-W47\\n\\n<img id=unsafe-report>\"}";
                        } else if (first.contains("/api/reports?")) {
                            body = "{\"ok\":true,\"config\":{\"enabled\":true,\"daily\":true,\"weekly\":true,\"monthly\":true},"
                                    + "\"integrations\":{\"ai\":{\"enabled\":true,\"protocol\":\"openai-compatible\",\"providerLabel\":\"DeepSeek\",\"model\":\"deepseek-chat\",\"apiKeyConfigured\":true},"
                                    + "\"openclaw\":{\"enabled\":true,\"mode\":\"openclaw-agent\",\"channel\":\"openclaw-weixin\",\"pushOnRollover\":true,\"hookTokenConfigured\":true},"
                                    + "\"lastPush\":{\"at\":\"2026-11-16T14:06:00Z\",\"ok\":true,\"channel\":\"openclaw-weixin\",\"reportId\":\"weekly:2026-W47\"}},"
                                    + "\"reports\":[{\"reportId\":\"weekly:2026-W47\",\"granularity\":\"weekly\",\"periodKey\":\"2026-W47\","
                                    + "\"label\":\"2026-W47\",\"startDate\":\"2026-11-16\",\"endDate\":\"2026-11-22\",\"totalTokens\":5000,\"knownCostUsd\":0.15,\"projectCount\":1,\"hasAiAnalysis\":true}]}";
                        } else {
                            body = new org.json.JSONObject(testStats(false))
                                    .put("limits", new org.json.JSONObject().put("providers", new org.json.JSONArray().put(
                                            new org.json.JSONObject().put("provider", "thirdparty").put("adapterId", "newapi-account")
                                                    .put("accountLabel", "Team New API").put("status", "ok")
                                                    .put("balance", new org.json.JSONObject().put("amount", 42.5).put("currency", "USD").put("monthSpend", 12.3)))))
                                    .toString();
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-reports-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'reports-test-secret', true)");
                awaitScript("document.querySelector('[data-open-report=\"weekly\"]') && document.getElementById('header-reports-button')");
                assertEquals("true", evaluate("(() => {"
                        + " const header = document.querySelector('header');"
                        + " const reportsBtn = document.getElementById('header-reports-button');"
                        + " const connBtn = document.getElementById('connection-button');"
                        + " if (!header || !reportsBtn || !connBtn) return false;"
                        + " const h = header.getBoundingClientRect();"
                        + " const r = reportsBtn.getBoundingClientRect();"
                        + " const c = connBtn.getBoundingClientRect();"
                        + " return header.scrollWidth <= header.clientWidth + 1"
                        + " && r.width > 0 && r.left >= h.left - 1 && r.right <= h.right + 1 && r.right <= window.innerWidth + 1"
                        + " && c.width > 0 && c.left >= h.left - 1 && c.right <= h.right + 1 && c.right <= window.innerWidth + 1"
                        + " && r.right <= c.left + 1 && Math.abs(r.top - c.top) <= 4;"
                        + " })()"));
                evaluate("document.querySelector('[data-open-report=\"weekly\"]').click()");
                awaitScript("document.getElementById('page-title').textContent === '分析报告'");
                awaitScript("document.querySelector('[data-report-project=\"token-monitor\"]')");
                assertEquals("true", evaluate("document.getElementById('reports-summary-card').textContent.includes('2026-W47')"));
                awaitScript("document.getElementById('reports-openclaw-status') && document.getElementById('reports-ai-analysis') && document.getElementById('reports-thirdparty-quotas')");
                assertEquals("true", evaluate("document.getElementById('reports-openclaw-status').textContent.includes('openclaw-weixin')"));
                assertEquals("true", evaluate("document.getElementById('reports-thirdparty-quotas').textContent.includes('Team New API')"));
                assertEquals("true", evaluate("(() => {"
                        + " const ai = document.getElementById('reports-ai-analysis');"
                        + " if (!ai) return false;"
                        + " const h2 = ai.querySelector('h2');"
                        + " const table = ai.querySelector('table');"
                        + " const strongs = ai.querySelectorAll('strong');"
                        + " const items = ai.querySelectorAll('li');"
                        + " return ai.textContent.includes('deepseek-chat')"
                        + " && Boolean(h2) && h2.textContent.includes('核心结论')"
                        + " && Boolean(table) && table.querySelectorAll('th').length === 3 && table.textContent.includes('token-monitor')"
                        + " && strongs.length >= 4 && items.length >= 2"
                        + " && !ai.textContent.includes('**') && !ai.textContent.includes('|---|') && !ai.textContent.includes('| --- |')"
                        + " && ai.textContent.includes('<img id=unsafe-ai>') && !document.getElementById('unsafe-ai');"
                        + " })()"));

                evaluate("document.getElementById('reports-open-ai-window').click()");
                awaitScript("document.querySelector('#report-window-dialog[open]') && document.getElementById('report-win-核心结论') && document.querySelector('#report-window-dialog table')");
                assertEquals("true", evaluate("(() => {"
                        + " const dlg = document.querySelector('#report-window-dialog[open]');"
                        + " if (!dlg) return false;"
                        + " const rect = dlg.getBoundingClientRect();"
                        + " const aiH2 = document.getElementById('report-win-核心结论');"
                        + " return rect.width > 0 && rect.height > 0 && getComputedStyle(dlg).display !== 'none'"
                        + " && Boolean(aiH2) && aiH2.tagName === 'H2' && aiH2.textContent.includes('核心结论')"
                        + " && dlg.querySelector('table').textContent.includes('token-monitor')"
                        + " && dlg.textContent.includes('<img id=unsafe-ai>') && !document.getElementById('unsafe-ai');"
                        + " })()"));

                evaluate("document.querySelector('[data-report-window-tab=\"rendered\"]').click()");
                awaitScript("document.querySelector('[data-report-window-tab=\"rendered\"]').getAttribute('aria-selected') === 'true' && document.querySelector('#report-window-dialog h1')");
                assertEquals("true", evaluate("(() => {"
                        + " const dlg = document.getElementById('report-window-dialog');"
                        + " const h1 = dlg ? dlg.querySelector('h1') : null;"
                        + " return Boolean(h1) && h1.textContent.trim() === 'Weekly Report 2026-W47'"
                        + " && dlg.textContent.includes('<img id=unsafe-report>') && !document.getElementById('unsafe-report');"
                        + " })()"));

                evaluate("document.querySelector('[data-report-font-scale=\"lg\"]').click()");
                awaitScript("document.querySelector('[data-report-font-scale=\"lg\"]').getAttribute('aria-pressed') === 'true'");
                evaluate("document.querySelector('[data-report-window-tab=\"source\"]').click()");
                awaitScript("document.getElementById('report-window-source-pre') && document.getElementById('report-window-source-pre').textContent.includes('# Weekly Report 2026-W47')");
                assertEquals("true", evaluate("document.getElementById('report-window-source-pre').className.includes('text-[12.5px]') && document.getElementById('report-window-source-pre').textContent.includes('<img id=unsafe-report>') && !document.getElementById('unsafe-report')"));

                assertEquals("true", evaluate("window.handleBackNavigation()"));
                awaitScript("!document.querySelector('#report-window-dialog[open]')");
                assertEquals("true", evaluate("document.getElementById('page-title').textContent === '分析报告' && Boolean(document.getElementById('reports-view'))"));

                evaluate("document.querySelector('[data-report-view-mode=\"markdown\"]').click()");
                awaitScript("document.getElementById('reports-markdown-rendered') && document.querySelector('#reports-markdown-rendered h1')");
                assertEquals("true", evaluate("document.querySelector('#reports-markdown-rendered h1').textContent.trim() === 'Weekly Report 2026-W47' && document.getElementById('reports-markdown-rendered').textContent.includes('<img id=unsafe-report>') && !document.getElementById('unsafe-report')"));
                evaluate("document.getElementById('reports-markdown-source-toggle').click()");
                awaitScript("document.getElementById('reports-markdown-pre') && document.getElementById('reports-markdown-pre').textContent.includes('# Weekly Report 2026-W47')");
                assertEquals("true", evaluate("document.getElementById('reports-markdown-pre').textContent.includes('<img id=unsafe-report>') && !document.getElementById('unsafe-report')"));

                assertEquals("true", evaluate("window.handleBackNavigation()"));
                awaitScript("document.getElementById('page-title').textContent === '用量总览' && !document.getElementById('reports-view')");
                assertTrue(requests.stream().anyMatch(line -> line.startsWith("GET /api/reports?")));
                assertTrue(requests.stream().anyMatch(line -> line.startsWith("GET /api/reports/weekly/current?format=both")));
                assertTrue(requests.stream().allMatch(line -> line.startsWith("GET ")));
                assertFalse(authorizations.isEmpty());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer reports-test-secret")));
            } finally {
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void markdownTableCopyWritesSafeTsvToAndroidClipboardAndSupportsIndependentTables() throws Exception {
        awaitConnectionPage();
        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        String line;
                        while ((line = reader.readLine()) != null && !line.isEmpty()) { /* drain */ }
                        String body;
                        if (first.contains("/api/reports/weekly/")) {
                            body = "{\"ok\":true,\"report\":{\"schemaVersion\":1,\"reportId\":\"weekly:2026-W47\",\"granularity\":\"weekly\","
                                    + "\"period\":{\"key\":\"2026-W47\",\"label\":\"2026-W47\",\"startDate\":\"2026-11-16\",\"endDate\":\"2026-11-22\",\"generatedAt\":\"2026-11-16T14:00:00Z\"},"
                                    + "\"summary\":{\"totalTokens\":5000,\"knownCostUsd\":0.15,\"cacheHitRatePct\":80,\"activeDays\":1,\"projectCount\":1},"
                                    + "\"projects\":[],\"clients\":[],\"models\":[],\"devices\":[],\"timeline\":[],\"signals\":[]},"
                                    + "\"markdown\":\"# Weekly Tables\\n\\n| 项目 | Tokens | 差值 | 备注 |\\n| :--- | ---: | ---: | --- |\\n"
                                    + "| **核心** | 5,000 | -$3.50 | `a \\\\| b` |\\n| 空单元格 |  | -12.5% | [文档](https://example.com) |\\n\\n"
                                    + "## 公式测试\\n\\n| 键 | 原始值 |\\n| --- | --- |\\n| 注入 | =SUM(A1:A2) |\\n| 加法 | +1+1 |\"}";
                        } else if (first.contains("/api/reports?")) {
                            body = "{\"ok\":true,\"config\":{\"enabled\":true,\"daily\":true,\"weekly\":true,\"monthly\":true},"
                                    + "\"reports\":[{\"reportId\":\"weekly:2026-W47\",\"granularity\":\"weekly\",\"periodKey\":\"2026-W47\","
                                    + "\"label\":\"2026-W47\",\"startDate\":\"2026-11-16\",\"endDate\":\"2026-11-22\",\"totalTokens\":5000,\"knownCostUsd\":0.15,\"projectCount\":1}]}";
                        } else {
                            body = testStats(false);
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-markdown-table-copy-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'table-copy-secret', true)");
                awaitScript("document.querySelector('[data-open-report=\"weekly\"]')");
                evaluate("document.querySelector('[data-open-report=\"weekly\"]').click()");
                awaitScript("document.getElementById('page-title').textContent === '分析报告' && document.querySelector('[data-report-view-mode=\"markdown\"]')");
                evaluate("document.querySelector('[data-report-view-mode=\"markdown\"]').click()");
                awaitScript("document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]').length === 2");
                assertEquals("true", evaluate("(() => {"
                        + " const btns = document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]');"
                        + " return btns.length === 2 && btns[0].textContent.includes('复制表格') && btns[1].textContent.includes('复制表格');"
                        + " })()"));

                // Click first table copy button: verify independent state and Android clipboard TSV
                evaluate("document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]')[0].click()");
                awaitScript("document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]')[0].dataset.copyState === 'copied'"
                        + " && document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]')[1].dataset.copyState === 'idle'");
                awaitClipboardText("项目\tTokens\t差值\t备注\n核心\t5,000\t-$3.50\ta | b\n空单元格\t\t-12.5%\t文档");

                // Click second table copy button: verify formula neutralization in Android clipboard TSV
                evaluate("document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]')[1].click()");
                awaitScript("document.querySelectorAll('#reports-markdown-rendered [data-copy-table=\"true\"]')[1].dataset.copyState === 'copied'");
                awaitClipboardText("键\t原始值\n注入\t'=SUM(A1:A2)\n加法\t'+1+1");
            } finally {
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void upstream94MultiAccountPresentationAlibabaAndExactTrend() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/sync/settings/limitAccountPresentation ")) {
                            body = "{\"ok\":true,\"version\":1,\"revision\":3,\"updatedAt\":\"2026-11-20T00:00:00Z\","
                                    + "\"value\":{\"deepseek\":{\"labels\":{\"sha256:ds-1\":\"工作 DeepSeek\",\"sha256:ds-2\":\"备用 DeepSeek\"},"
                                    + "\"order\":[\"sha256:ds-2\",\"sha256:ds-1\"]},"
                                    + "\"alibaba\":{\"labels\":{\"sha256:ali-1:cn-personal\":\"百炼主力\"},"
                                    + "\"order\":[\"sha256:ali-1:cn-personal\"]}}}";
                        } else {
                            org.json.JSONArray providers = new org.json.JSONArray()
                                    .put(new org.json.JSONObject().put("provider", "deepseek").put("accountKey", "sha256:ds-1")
                                            .put("source", "api").put("status", "ok")
                                            .put("windows", new org.json.JSONArray().put(new org.json.JSONObject()
                                                    .put("kind", "billing").put("metric", "credits").put("remaining", 68.4).put("currency", "CNY").put("showMeter", false)))
                                            .put("balance", new org.json.JSONObject().put("amount", 68.4).put("currency", "CNY")))
                                    .put(new org.json.JSONObject().put("provider", "alibaba").put("accountKey", "sha256:ali-1")
                                            .put("region", "cn-personal").put("source", "cli").put("status", "ok")
                                            .put("windows", new org.json.JSONArray().put(new org.json.JSONObject()
                                                    .put("kind", "session").put("label", "5h").put("usedPercent", 18))))
                                    .put(new org.json.JSONObject().put("provider", "deepseek").put("accountKey", "sha256:ds-2")
                                            .put("source", "api").put("status", "ok")
                                            .put("windows", new org.json.JSONArray().put(new org.json.JSONObject()
                                                    .put("kind", "billing").put("metric", "credits").put("remaining", 12.0).put("currency", "CNY").put("showMeter", false)))
                                            .put("balance", new org.json.JSONObject().put("amount", 12.0).put("currency", "CNY")));
                            body = new org.json.JSONObject(testStats(false))
                                    .put("syncSettingsRevisions", new org.json.JSONObject().put("limitAccountPresentation", 3))
                                    .put("limits", new org.json.JSONObject().put("providers", providers))
                                    .toString();
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-upstream94-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'v94-test-secret', true)");
                awaitScript("document.querySelector('.trend-selection') && document.querySelector('.trend-selection').innerText.includes('1.23K')");

                evaluate("document.querySelector('[data-page=\"limits\"]').click()");
                awaitScript("document.querySelectorAll('[data-limit-account]').length === 3 && document.body.innerText.includes('备用 DeepSeek')");
                assertEquals("true", evaluate("(() => {"
                        + " const cards = Array.from(document.querySelectorAll('[data-limit-account]'));"
                        + " return cards.length === 3"
                        + " && cards[0].innerText.includes('备用 DeepSeek')"
                        + " && cards[1].innerText.includes('Alibaba Cloud') && cards[1].innerText.includes('中国站 · 个人版') && cards[1].innerText.includes('百炼主力')"
                        + " && cards[2].innerText.includes('工作 DeepSeek');"
                        + " })()"));

                evaluate("document.querySelector('[data-page=\"settings\"]').click()");
                awaitScript("document.getElementById('exact-trend-tokens')");
                evaluate("document.getElementById('exact-trend-tokens').click()");
                awaitScript("document.getElementById('exact-trend-tokens').checked === true");
                evaluate("document.querySelector('[data-page=\"overview\"]').click()");
                awaitScript("document.querySelector('.trend-selection') && document.querySelector('.trend-selection').innerText.includes('1,234')");

                assertTrue(requests.stream().anyMatch(line -> line.startsWith("GET /api/sync/settings/limitAccountPresentation ")));
                assertTrue(requests.stream().allMatch(line -> line.startsWith("GET ")));
                assertFalse(authorizations.isEmpty());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer v94-test-secret")));
            } finally {
                scenario.close();
                scenario = null;
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void antigravityManagerViewFetchesSnapshotRendersCardsFiltersAndResumesOnForeground() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        long nowSec = System.currentTimeMillis() / 1000L;
        String nowIso = java.time.Instant.now().toString();
        String inThreeHours = java.time.Instant.now().plusSeconds(3L * 3600L).toString();
        String inFourDays = java.time.Instant.now().plusSeconds(4L * 86400L).toString();
        String inSixDays = java.time.Instant.now().plusSeconds(6L * 86400L).toString();
        String agManagerPayload = new org.json.JSONObject()
                .put("ok", true)
                .put("updatedAt", nowIso)
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("version", 1)
                                .put("deviceId", "pc-1")
                                .put("hostname", "Main-PC")
                                .put("updatedAt", nowIso)
                                .put("settings", new org.json.JSONObject()
                                        .put("startupRefresh", false)
                                        .put("autoRefresh", true)
                                        .put("refreshIntervalMinutes", 15))
                                .put("activeAccounts", new org.json.JSONObject()
                                        .put("classic", "agm-1")
                                        .put("ide", "agm-1")
                                        .put("agy", "bob@example.com")
                                        .put("acp", org.json.JSONObject.NULL))
                                .put("accounts", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "agm-1")
                                                .put("email", "alice@example.com")
                                                .put("name", "Alice Ultra")
                                                .put("subscriptionTier", "ULTRA")
                                                .put("hasDeviceProfile", true)
                                                .put("lastUsedAt", nowSec - 60)
                                                .put("refresh_token", "1//secret-rt")
                                                .put("accessToken", "ya29.secret-at")
                                                .put("quota", new org.json.JSONObject()
                                                        .put("lastUpdatedAt", nowSec)
                                                        .put("isForbidden", false)
                                                        .put("groups", new org.json.JSONArray()
                                                                .put(new org.json.JSONObject()
                                                                        .put("displayName", "Gemini Models")
                                                                        .put("description", "Models within this group: Gemini 4 Hydrogen, Gemini 3.8 Flash")
                                                                        .put("secretToken", "must-strip-group")
                                                                        .put("buckets", new org.json.JSONArray()
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "gemini-5h")
                                                                                        .put("window", "5h")
                                                                                        .put("remainingFraction", 0.92)
                                                                                        .put("resetTime", inThreeHours)
                                                                                        .put("displayName", "Gemini 5h"))
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "gemini-weekly")
                                                                                        .put("window", "weekly")
                                                                                        .put("remainingFraction", 0.78)
                                                                                        .put("resetTime", inFourDays)
                                                                                        .put("displayName", "Gemini Weekly"))))
                                                                .put(new org.json.JSONObject()
                                                                        .put("displayName", "Claude / GPT")
                                                                        .put("buckets", new org.json.JSONArray()
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "claude-5h")
                                                                                        .put("window", "5h")
                                                                                        .put("remainingFraction", 0.85)
                                                                                        .put("resetTime", inThreeHours)
                                                                                        .put("displayName", "Claude 5h"))
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "claude-weekly")
                                                                                        .put("window", "weekly")
                                                                                        .put("remainingFraction", 0.64)
                                                                                        .put("resetTime", inFourDays)
                                                                                        .put("displayName", "Claude Weekly"))))
                                                                .put(new org.json.JSONObject()
                                                                        .put("displayName", "Hydrogen")
                                                                        .put("description", "Dedicated pool")
                                                                        .put("buckets", new org.json.JSONArray()
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "hydrogen-weekly")
                                                                                        .put("window", "weekly")
                                                                                        .put("remainingFraction", 0.90)
                                                                                        .put("resetTime", inSixDays)
                                                                                        .put("displayName", "Hydrogen Weekly")))))
                                                        .put("models", new org.json.JSONArray()
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gemini-4-hydrogen-preview")
                                                                        .put("displayName", "Gemini 4 Hydrogen")
                                                                        .put("percentage", 90)
                                                                        .put("resetTime", inSixDays))
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "claude-sonnet-4-6-thinking")
                                                                        .put("displayName", "Claude Sonnet 4.6")
                                                                        .put("percentage", 85)
                                                                        .put("resetTime", inThreeHours))
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gpt-oss-120b-medium")
                                                                        .put("displayName", "GPT OSS 120B")
                                                                        .put("percentage", 85)
                                                                        .put("resetTime", inThreeHours))
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gemini-3-pro-high")
                                                                        .put("displayName", "Gemini 3 Pro High")
                                                                        .put("percentage", 92)
                                                                        .put("resetTime", inThreeHours))
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gemini-3-flash")
                                                                        .put("displayName", "<img id=unsafe-agm-model>Gemini 3 Flash")
                                                                        .put("percentage", 100)
                                                                        .put("resetTime", inThreeHours)))))
                                        .put(new org.json.JSONObject()
                                                .put("id", "agm-2")
                                                .put("email", "bob@example.com")
                                                .put("name", "Bob Pro")
                                                .put("subscriptionTier", "PRO")
                                                .put("quota", new org.json.JSONObject()
                                                        .put("lastUpdatedAt", nowSec - 300)
                                                        .put("models", new org.json.JSONArray()
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "claude-opus-4-6-thinking")
                                                                        .put("displayName", "Claude Opus 4.6")
                                                                        .put("percentage", 15)
                                                                        .put("resetTime", inThreeHours))
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gemini-3-pro-high")
                                                                        .put("displayName", "Gemini 3 Pro High")
                                                                        .put("percentage", 48)
                                                                        .put("resetTime", inThreeHours))
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gemini-3-flash")
                                                                        .put("displayName", "Gemini 3 Flash")
                                                                        .put("percentage", 82)
                                                                        .put("resetTime", inThreeHours)))))
                                        .put(new org.json.JSONObject()
                                                .put("id", "agm-3")
                                                .put("email", "carol@example.com")
                                                .put("subscriptionTier", "FREE")
                                                .put("validationBlocked", true)
                                                .put("validationMessage", "<img id=unsafe-agm-err>Verify required")
                                                .put("quota", org.json.JSONObject.NULL))))
                        .put(new org.json.JSONObject()
                                .put("version", 1)
                                .put("deviceId", "pc-2")
                                .put("hostname", "Backup-PC")
                                .put("updatedAt", nowIso)
                                .put("settings", new org.json.JSONObject()
                                        .put("startupRefresh", false)
                                        .put("autoRefresh", false)
                                        .put("refreshIntervalMinutes", 10))
                                .put("activeAccounts", new org.json.JSONObject())
                                .put("accounts", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "agm-4")
                                                .put("email", "dave@example.com")
                                                .put("subscriptionTier", "FREE")
                                                .put("banned", true)
                                                .put("quota", new org.json.JSONObject()
                                                        .put("groups", new org.json.JSONArray()
                                                                .put(new org.json.JSONObject()
                                                                        .put("displayName", "Gemini Models")
                                                                        .put("description", "Models within this group: Gemini 4 Neon, Gemini 4 Argon")
                                                                        .put("buckets", new org.json.JSONArray()
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "gemini-5h")
                                                                                        .put("window", "5h")
                                                                                        .put("remainingFraction", 0)
                                                                                        .put("resetTime", inThreeHours)
                                                                                        .put("displayName", "Gemini 5h"))
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "gemini-weekly")
                                                                                        .put("window", "weekly")
                                                                                        .put("remainingFraction", 0.72)
                                                                                        .put("resetTime", inFourDays)
                                                                                        .put("displayName", "Gemini Weekly"))))
                                                                .put(new org.json.JSONObject()
                                                                        .put("displayName", "Claude and GPT models")
                                                                        .put("description", "Models within this group: Claude Opus 5.5, GPT-OSS 120B")
                                                                        .put("buckets", new org.json.JSONArray()
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "claude-5h")
                                                                                        .put("window", "5h")
                                                                                        .put("remainingFraction", 1)
                                                                                        .put("resetTime", inThreeHours)
                                                                                        .put("displayName", "Claude 5h"))
                                                                                .put(new org.json.JSONObject()
                                                                                        .put("bucketId", "claude-weekly")
                                                                                        .put("window", "weekly")
                                                                                        .put("remainingFraction", org.json.JSONObject.NULL)
                                                                                        .put("disabled", true)
                                                                                        .put("resetTime", "")
                                                                                        .put("displayName", "Claude Weekly")))))
                                                        .put("models", new org.json.JSONArray()))))))
                .toString();

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        if (first.contains("/api/sync/settings/limitAccountPresentation ")) {
                            byte[] errPayload = "{\"error\":\"not_found\"}".getBytes(StandardCharsets.UTF_8);
                            socket.getOutputStream().write(("HTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\nContent-Length: "
                                    + errPayload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                            socket.getOutputStream().write(errPayload);
                            continue;
                        }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/antigravity-manager ")) {
                            body = agManagerPayload;
                        } else {
                            body = testStats(false);
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-ag-manager-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'agm-test-secret', true)");
                awaitScript("document.querySelector('.token-total')");

                evaluate("document.querySelector('[data-page=\"limits\"]').click()");
                awaitScript("document.getElementById('filters') && document.querySelector('[data-quota=\"antigravityManager\"]')");
                evaluate("document.querySelector('[data-quota=\"antigravityManager\"]').click()");
                awaitScript("document.getElementById('ag-manager-view') && document.querySelectorAll('[data-agm-account]').length === 3");

                assertEquals("true", evaluate("!document.getElementById('filters')"));
                assertEquals("true", evaluate("(() => {"
                        + " const view = document.getElementById('ag-manager-view');"
                        + " const text = view ? view.innerText : '';"
                        + " return text.includes('自动刷新 15m') && text.includes('总计') && text.includes('Ultra') && text.includes('Pro') && text.includes('Free') && text.includes('异常');"
                        + " })()"));

                // Verify agm-1 active styling, localized slots, tier, fingerprint, capabilities, timestamp, and grouped 5 cells.
                assertEquals("true", evaluate("(() => {"
                        + " const card = document.querySelector('[data-agm-account=\"agm-1\"]');"
                        + " if (!card) return false;"
                        + " const email = card.querySelector('[data-selectable=\"true\"]');"
                        + " const text = card.innerText;"
                        + " const groups = card.querySelectorAll('[data-agm-quota-group]');"
                        + " const bars = card.querySelectorAll('[role=\"progressbar\"]');"
                        + " const fifthWrap = bars[4] ? bars[4].parentElement : null;"
                        + " return Boolean(email) && email.className.includes('text-[var(--tm-accent-text)]')"
                        + " && text.includes('经典款') && text.includes('IDE') && text.includes('◆ ULTRA') && text.includes('独立指纹')"
                        + " && text.includes('Hydrogen') && text.includes('Claude 4.6') && !text.includes('GPT-120B') && !text.includes('Claude / GPT')"
                        + " && /\\d{4}\\/\\d{2}\\/\\d{2} \\d{2}:\\d{2}/.test(text)"
                        + " && groups.length === 3 && text.includes('Gemini') && text.includes('Hydrogen · 3.8 Flash') && text.includes('Claude') && text.includes('Hydrogen')"
                        + " && text.includes('5h') && text.includes('每周')"
                        + " && bars.length === 5 && Boolean(fifthWrap) && fifthWrap.className.includes('col-span-2') && fifthWrap.innerText.includes('每周');"
                        + " })()"));

                // Verify agm-2 models-only fallback grid (3 cells, odd 3rd cell spans full width).
                assertEquals("true", evaluate("(() => {"
                        + " const card = document.querySelector('[data-agm-account=\"agm-2\"]');"
                        + " if (!card) return false;"
                        + " const text = card.innerText;"
                        + " const bars = card.querySelectorAll('[role=\"progressbar\"]');"
                        + " const thirdWrap = bars[2] ? bars[2].parentElement : null;"
                        + " return text.includes('AGY') && text.includes('◆ PRO') && bars.length === 3"
                        + " && text.includes('Gemini Pro') && text.includes('Claude') && !text.includes('Claude / GPT') && text.includes('Gemini Flash')"
                        + " && Boolean(thirdWrap) && thirdWrap.className.includes('col-span-2');"
                        + " })()"));

                // Verify agm-3 abnormal badge, escaped error note, empty quota fallback, and zero secret leaks.
                assertEquals("true", evaluate("(() => {"
                        + " const card = document.querySelector('[data-agm-account=\"agm-3\"]');"
                        + " const bodyText = document.body.innerText;"
                        + " return Boolean(card)"
                        + " && card.innerText.includes('待验证') && card.innerText.includes('FREE') && card.innerText.includes('暂无模型额度快照')"
                        + " && card.innerText.includes('<img id=unsafe-agm-err>Verify required')"
                        + " && !document.getElementById('unsafe-agm-err') && !document.getElementById('unsafe-agm-model')"
                        + " && !bodyText.includes('1//secret-rt') && !bodyText.includes('ya29.secret-at') && !bodyText.includes('must-strip-group');"
                        + " })()"));

                // Verify expand & collapse models list on agm-1 + retired GPT stripping + XSS escaping on model displayName.
                evaluate("document.querySelector('[data-agm-account=\"agm-1\"] button[aria-expanded=\"false\"]').click()");
                awaitScript("document.querySelector('[data-agm-account=\"agm-1\"] button[aria-expanded=\"true\"]').innerText.includes('收起模型 (4)')");
                assertEquals("true", evaluate("document.querySelector('[data-agm-account=\"agm-1\"]').innerText.includes('<img id=unsafe-agm-model>Gemini 3 Flash') && !document.getElementById('unsafe-agm-model')"));
                evaluate("document.querySelector('[data-agm-account=\"agm-1\"] button[aria-expanded=\"true\"]').click()");
                awaitScript("document.querySelector('[data-agm-account=\"agm-1\"] button[aria-expanded=\"false\"]').innerText.includes('展开模型 (4)')");

                // Verify email copy button feedback & actual Android ClipboardManager content.
                scenario.onActivity(activity -> {
                    android.content.ClipboardManager cm = activity.getSystemService(android.content.ClipboardManager.class);
                    if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip();
                    else cm.setPrimaryClip(android.content.ClipData.newPlainText("clear", ""));
                });
                evaluate("document.querySelector('[data-agm-account=\"agm-1\"] button[aria-label*=\"复制邮箱\"]').click()");
                awaitScript("(() => {"
                        + " const btn = document.querySelector('[data-agm-account=\"agm-1\"] button[aria-label*=\"alice@example.com\"]');"
                        + " return Boolean(btn) && btn.innerText.includes('已复制');"
                        + " })()");
                awaitClipboardText("alice@example.com");

                // Verify status, tier, search, and device filters.
                evaluate("Array.from(document.querySelectorAll('[aria-label=\"按状态筛选\"] button')).find(b => b.innerText.includes('异常')).click()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 1 && Boolean(document.querySelector('[data-agm-account=\"agm-3\"]'))");
                evaluate("Array.from(document.querySelectorAll('[aria-label=\"按状态筛选\"] button')).find(b => b.innerText.includes('全部')).click()");
                evaluate("Array.from(document.querySelectorAll('[aria-label=\"按套餐筛选\"] button')).find(b => b.innerText.trim() === 'PRO').click()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 1 && Boolean(document.querySelector('[data-agm-account=\"agm-2\"]'))");
                evaluate("Array.from(document.querySelectorAll('[aria-label=\"按套餐筛选\"] button')).find(b => b.innerText.trim() === '全套餐').click()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 3");

                evaluate("(() => {"
                        + " const input = document.getElementById('ag-manager-search');"
                        + " const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;"
                        + " setter.call(input, 'hydrogen');"
                        + " input.dispatchEvent(new Event('input', { bubbles: true }));"
                        + " })()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 1 && Boolean(document.querySelector('[data-agm-account=\"agm-1\"]'))");

                evaluate("(() => {"
                        + " const input = document.getElementById('ag-manager-search');"
                        + " const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;"
                        + " setter.call(input, 'no-such-account-xyz');"
                        + " input.dispatchEvent(new Event('input', { bubbles: true }));"
                        + " })()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 0 && document.getElementById('ag-manager-view').innerText.includes('无匹配账号')");

                evaluate("(() => {"
                        + " const input = document.getElementById('ag-manager-search');"
                        + " const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;"
                        + " setter.call(input, '');"
                        + " input.dispatchEvent(new Event('input', { bubbles: true }));"
                        + " })()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 3");

                evaluate("Array.from(document.querySelectorAll('#ag-manager-devices button')).find(b => b.innerText.includes('Backup-PC')).click()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 1 && document.querySelector('[data-agm-account=\"agm-4\"]').innerText.includes('已封禁')");
                assertEquals("true", evaluate("(() => {"
                        + " const card = document.querySelector('[data-agm-account=\"agm-4\"]');"
                        + " const sup = card ? card.querySelector('[data-agm-superseded=\"true\"]') : null;"
                        + " const dis = card ? card.querySelector('[data-agm-disabled=\"true\"]') : null;"
                        + " return Boolean(sup) && sup.innerText.includes('受5h限制')"
                        + " && Boolean(dis) && dis.innerText.includes('已停用') && dis.querySelector('[role=\"progressbar\"]') === null"
                        + " && document.documentElement.scrollWidth <= window.innerWidth + 1;"
                        + " })()"));
                evaluate("Array.from(document.querySelectorAll('#ag-manager-devices button')).find(b => b.innerText.includes('Main-PC')).click()");
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 3");

                // Verify mobile viewport width & no card horizontal overflow.
                assertEquals("true", evaluate("(() => {"
                        + " if (document.documentElement.scrollWidth > window.innerWidth + 1) return false;"
                        + " return Array.from(document.querySelectorAll('[data-agm-account]')).every(card => {"
                        + "   const r = card.getBoundingClientRect();"
                        + "   return r.width > 0 && r.left >= -1 && r.right <= window.innerWidth + 1;"
                        + " });"
                        + " })()"));

                // Verify manual refresh triggers an additional GET /api/antigravity-manager.
                long countBeforeManual = requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count();
                evaluate("document.getElementById('ag-manager-refresh').click()");
                long deadline = System.currentTimeMillis() + 20_000;
                while (requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count() <= countBeforeManual
                        && System.currentTimeMillis() < deadline) {
                    Thread.sleep(100);
                }
                long countAfterManual = requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count();
                assertTrue("Manual refresh must re-query /api/antigravity-manager", countAfterManual > countBeforeManual);

                // Verify background -> foreground lifecycle recovery re-queries /api/antigravity-manager.
                long countBeforeBg = countAfterManual;
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED);
                Thread.sleep(200);
                scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
                deadline = System.currentTimeMillis() + 20_000;
                while (requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count() <= countBeforeBg
                        && System.currentTimeMillis() < deadline) {
                    Thread.sleep(100);
                }
                assertTrue("Returning to foreground on AG pool tab must re-query /api/antigravity-manager",
                        requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count() > countBeforeBg);
                awaitScript("document.querySelectorAll('[data-agm-account]').length === 3");

                // Verify switching back to 账户额度 restores global #filters bar.
                evaluate("document.querySelector('[data-quota=\"limits\"]').click()");
                awaitScript("Boolean(document.getElementById('filters'))");

                assertTrue(requests.contains("GET /api/antigravity-manager HTTP/1.1"));
                assertTrue(requests.stream().allMatch(line -> line.startsWith("GET ")));
                assertFalse(authorizations.isEmpty());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer agm-test-secret")));

                evaluate("window.HubNative.disconnect()");
                awaitConnectionPage();
            } finally {
                if (scenario != null) {
                    scenario.close();
                    scenario = null;
                }
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void antigravityManagerMultiDeviceSwitcherStaysBoundedAndSwitchesCleanly() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        String nowIso = java.time.Instant.now().toString();
        String inTwoHours = java.time.Instant.now().plusSeconds(7200L).toString();
        String agManagerPayload = new org.json.JSONObject()
                .put("ok", true)
                .put("updatedAt", nowIso)
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("version", 1)
                                .put("deviceId", "dev-debian")
                                .put("hostname", "debian")
                                .put("updatedAt", nowIso)
                                .put("settings", new org.json.JSONObject().put("autoRefresh", true).put("refreshIntervalMinutes", 10))
                                .put("activeAccounts", new org.json.JSONObject().put("classic", "shared-acc-1"))
                                .put("accounts", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "shared-acc-1")
                                                .put("email", "first-host@example.com")
                                                .put("subscriptionTier", "ULTRA")
                                                .put("quota", new org.json.JSONObject()
                                                        .put("models", new org.json.JSONArray()
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "gemini-3-pro")
                                                                        .put("displayName", "Gemini 3 Pro")
                                                                        .put("percentage", 90)
                                                                        .put("resetTime", inTwoHours)))))))
                        .put(new org.json.JSONObject()
                                .put("version", 1)
                                .put("deviceId", "pc-ir5n5uq")
                                .put("hostname", "DESKTOP-IR5N5UQ")
                                .put("updatedAt", nowIso)
                                .put("settings", new org.json.JSONObject().put("autoRefresh", true).put("refreshIntervalMinutes", 15))
                                .put("activeAccounts", new org.json.JSONObject().put("ide", "shared-acc-1"))
                                .put("accounts", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "shared-acc-1")
                                                .put("email", "second-host@example.com")
                                                .put("subscriptionTier", "PRO")
                                                .put("quota", new org.json.JSONObject()
                                                        .put("models", new org.json.JSONArray()
                                                                .put(new org.json.JSONObject()
                                                                        .put("name", "claude-sonnet-4-6")
                                                                        .put("displayName", "Claude Sonnet 4.6")
                                                                        .put("percentage", 80)
                                                                        .put("resetTime", inTwoHours)))))))
                        .put(new org.json.JSONObject()
                                .put("version", 1)
                                .put("deviceId", "pc-uuo5f81")
                                .put("hostname", "DESKTOP-UUO5F81")
                                .put("updatedAt", nowIso)
                                .put("settings", new org.json.JSONObject().put("autoRefresh", false).put("refreshIntervalMinutes", 10))
                                .put("activeAccounts", new org.json.JSONObject())
                                .put("accounts", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "uuo-1")
                                                .put("email", "third-host@example.com")
                                                .put("subscriptionTier", "FREE")
                                                .put("quota", new org.json.JSONObject().put("models", new org.json.JSONArray())))))
                        .put(new org.json.JSONObject()
                                .put("version", 1)
                                .put("deviceId", "pc-fourth")
                                .put("hostname", "DESKTOP-998877A")
                                .put("updatedAt", nowIso)
                                .put("settings", new org.json.JSONObject().put("autoRefresh", false).put("refreshIntervalMinutes", 10))
                                .put("activeAccounts", new org.json.JSONObject())
                                .put("accounts", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "fourth-1")
                                                .put("email", "fourth-host@example.com")
                                                .put("subscriptionTier", "PRO")
                                                .put("quota", new org.json.JSONObject().put("models", new org.json.JSONArray()))))))
                .toString();

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            // consume headers
                        }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/antigravity-manager ")) {
                            body = agManagerPayload;
                        } else {
                            body = testStats(false);
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-ag-manager-multidevice");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'agm-multi-secret', true)");
                awaitScript("document.querySelector('.token-total')");

                evaluate("document.querySelector('[data-page=\"limits\"]').click()");
                awaitScript("document.querySelector('[data-quota=\"antigravityManager\"]')");
                evaluate("document.querySelector('[data-quota=\"antigravityManager\"]').click()");
                awaitScript("document.querySelectorAll('#ag-manager-devices button').length === 4 && Boolean(document.querySelector('[data-agm-account=\"shared-acc-1\"]'))");

                // Host rail must stay bounded inside viewport while scrolling horizontally across 4 long hostnames.
                assertEquals("true", evaluate("(() => {"
                        + " const rail = document.getElementById('ag-manager-devices');"
                        + " if (!rail) return false;"
                        + " const r = rail.getBoundingClientRect();"
                        + " return document.documentElement.scrollWidth <= window.innerWidth + 1"
                        + "   && r.left >= -1 && r.right <= window.innerWidth + 1"
                        + "   && rail.scrollWidth > rail.clientWidth;"
                        + " })()"));

                // Expand models on Host 1 before switching devices.
                evaluate("document.querySelector('[data-agm-account=\"shared-acc-1\"] button[aria-expanded=\"false\"]').click()");
                awaitScript("document.querySelector('[data-agm-account=\"shared-acc-1\"] button[aria-expanded=\"true\"]')");

                // Clicking the 4th host button inside the scrollable rail switches cleanly.
                evaluate("Array.from(document.querySelectorAll('#ag-manager-devices button')).find(b => b.innerText.includes('DESKTOP-998877A')).click()");
                awaitScript("document.body.innerText.includes('fourth-host@example.com')");

                // Switching via bottom-sheet picker to Host 2 resets card expand state for same account.id.
                evaluate("document.getElementById('ag-manager-device-picker-trigger').click()");
                awaitScript("Boolean(document.querySelector('#ag-device-picker-dialog[open]'))");
                evaluate("document.querySelector('[data-agm-picker-device=\"pc-ir5n5uq\"]').click()");
                awaitScript("!document.querySelector('#ag-device-picker-dialog[open]') && document.body.innerText.includes('second-host@example.com')");
                assertEquals("true", evaluate("document.querySelector('[data-agm-account=\"shared-acc-1\"] button[aria-expanded]').getAttribute('aria-expanded') === 'false'"));

                // Android Back navigation dismisses the AG device picker dialog.
                evaluate("document.getElementById('ag-manager-device-picker-trigger').click()");
                awaitScript("Boolean(document.querySelector('#ag-device-picker-dialog[open]'))");
                assertEquals("true", evaluate("Boolean(window.handleBackNavigation())"));
                awaitScript("!document.querySelector('#ag-device-picker-dialog[open]')");

                // Top-header #refresh button refreshes AG pool when on AG tab.
                long agRequestsBefore = requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count();
                evaluate("document.getElementById('refresh').click()");
                long deadline = System.currentTimeMillis() + 20_000;
                while (requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count() <= agRequestsBefore
                        && System.currentTimeMillis() < deadline) {
                    Thread.sleep(100);
                }
                assertTrue("Top header refresh on AG pool tab must re-query /api/antigravity-manager",
                        requests.stream().filter(line -> line.startsWith("GET /api/antigravity-manager ")).count() > agRequestsBefore);

                evaluate("window.HubNative.disconnect()");
                awaitConnectionPage();
            } finally {
                if (scenario != null) {
                    scenario.close();
                    scenario = null;
                }
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void antigravityManagerDegradesOn404UnauthorizedAndOversizedResponses() throws Exception {
        awaitConnectionPage();
        AtomicInteger agMode = new AtomicInteger(0);
        StringBuilder bigPadding = new StringBuilder(540 * 1024);
        for (int i = 0; i < 540 * 1024; i++) bigPadding.append('a');
        byte[] oversizedBody = ("{\"ok\":true,\"devices\":[{\"deviceId\":\"big\",\"hostname\":\"" + bigPadding + "\",\"accounts\":[]}]}")
                .getBytes(StandardCharsets.UTF_8);

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            // consume headers
                        }
                        if (first.contains("/api/antigravity-manager ")) {
                            int mode = agMode.get();
                            if (mode == 0) {
                                byte[] err = "{\"error\":\"not_found\"}".getBytes(StandardCharsets.UTF_8);
                                socket.getOutputStream().write(("HTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\nContent-Length: "
                                        + err.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                                socket.getOutputStream().write(err);
                            } else if (mode == 1) {
                                byte[] err = "{\"error\":\"unauthorized\"}".getBytes(StandardCharsets.UTF_8);
                                socket.getOutputStream().write(("HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: "
                                        + err.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                                socket.getOutputStream().write(err);
                            } else {
                                try {
                                    socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                            + oversizedBody.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                                    socket.getOutputStream().write(oversizedBody);
                                } catch (java.io.IOException ignoredClientAbort) {
                                    // HubClient aborts once > 512 KiB is read.
                                }
                            }
                            continue;
                        }
                        String body = first.contains("/api/subscriptions ")
                                ? "{\"subscriptions\":[],\"updatedAt\":\"\"}"
                                : testStats(false);
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-ag-manager-errors");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'agm-err-secret', true)");
                awaitScript("document.querySelector('.token-total')");

                // Mode 0: HTTP 404 -> unsupported_hub degradation
                evaluate("document.querySelector('[data-page=\"limits\"]').click()");
                awaitScript("document.querySelector('[data-quota=\"antigravityManager\"]')");
                evaluate("document.querySelector('[data-quota=\"antigravityManager\"]').click()");
                awaitScript("document.getElementById('ag-manager-view') && document.getElementById('ag-manager-view').innerText.includes('Hub 版本较旧或未启用 Antigravity 账号池同步')");

                // Mode 1: HTTP 401 -> unauthorized degradation
                agMode.set(1);
                evaluate("document.getElementById('ag-manager-refresh').click()");
                awaitScript("document.getElementById('ag-manager-view').innerText.includes('认证失败，请检查 Hub secret')");

                // Mode 2: >512 KiB -> response size guard
                agMode.set(2);
                evaluate("document.getElementById('ag-manager-refresh').click()");
                awaitScript("document.getElementById('ag-manager-view').innerText.includes('Hub 响应超过大小限制')");
            } finally {
                if (scenario != null) {
                    scenario.close();
                    scenario = null;
                }
                server.close();
                responder.join(5000);
            }
        }
    }

    private void awaitPersistedTheme(String expectedTheme) throws Exception {
        android.content.Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        long deadline = android.os.SystemClock.elapsedRealtime() + WEBVIEW_TIMEOUT_MS;
        while (android.os.SystemClock.elapsedRealtime() < deadline) {
            if (expectedTheme.equals(DisplayPrefs.theme(context))) return;
            Thread.sleep(50);
        }
        assertEquals("Expected persisted display-prefs theme", expectedTheme, DisplayPrefs.theme(context));
    }

    private int currentViewportBackgroundColor() {
        AtomicInteger color = new AtomicInteger(0);
        scenario.onActivity(activity -> {
            WebView view = web(activity.getWindow().getDecorView());
            assertNotNull("Activity must contain its WebView", view);
            View parent = (View) view.getParent();
            assertNotNull("WebView must have a viewport container", parent);
            assertTrue("Viewport background must be a ColorDrawable",
                    parent.getBackground() instanceof android.graphics.drawable.ColorDrawable);
            color.set(((android.graphics.drawable.ColorDrawable) parent.getBackground()).getColor());
        });
        return color.get();
    }

    @Test public void themeSelectionUpdatesDocumentChromeAndPersistsAcrossColdRestart() throws Exception {
        awaitConnectionPage();
        android.content.Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();

        // 1. Default startup uses obsidian dark chrome and document tokens.
        awaitScript("document.documentElement.dataset.theme === 'obsidian' && document.documentElement.dataset.colorMode === 'dark'");
        assertEquals("true", evaluate("getComputedStyle(document.body).backgroundColor === 'rgb(9, 12, 16)'"));
        assertEquals("true", evaluate("JSON.parse(window.HubNative.initialDisplayPrefs()).theme === 'obsidian'"));
        assertEquals(ThemePolicy.OBSIDIAN.canvasColor, currentViewportBackgroundColor());

        // 2. Switch to daylight light theme and verify live document + native chrome + persistence across cold restart.
        evaluate("(() => {"
                + " const btn = document.querySelector('[data-theme-option=\"daylight\"], [data-theme-card=\"daylight\"], button[data-theme=\"daylight\"]');"
                + " if (btn) { btn.click(); return; }"
                + " window.HubNative.saveDisplayPrefs(JSON.stringify({ separateQoderClients: false, exactTrendTokens: false, theme: 'daylight' }));"
                + " window.receiveNative({ type: 'displayPrefs', separateQoderClients: false, exactTrendTokens: false, theme: 'daylight', systemDark: false });"
                + "})()");
        awaitScript("document.documentElement.dataset.theme === 'daylight' && document.documentElement.dataset.colorMode === 'light'"
                + " && getComputedStyle(document.body).backgroundColor === 'rgb(244, 246, 249)'");
        awaitPersistedTheme(ThemePolicy.THEME_DAYLIGHT);
        assertEquals(ThemePolicy.DAYLIGHT.canvasColor, currentViewportBackgroundColor());

        scenario.close();
        scenario = ActivityScenario.launch(MainActivity.class);
        awaitConnectionPage();
        awaitScript("document.documentElement.dataset.theme === 'daylight' && document.documentElement.dataset.colorMode === 'light'");
        assertEquals("true", evaluate("getComputedStyle(document.body).backgroundColor === 'rgb(244, 246, 249)'"));
        assertEquals("true", evaluate("JSON.parse(window.HubNative.initialDisplayPrefs()).theme === 'daylight'"));
        assertEquals(ThemePolicy.DAYLIGHT.canvasColor, currentViewportBackgroundColor());

        // 3. Switch to amber dark theme and verify live update + persistence across cold restart.
        evaluate("(() => {"
                + " const btn = document.querySelector('[data-theme-option=\"amber\"], [data-theme-card=\"amber\"], button[data-theme=\"amber\"]');"
                + " if (btn) { btn.click(); return; }"
                + " window.HubNative.saveDisplayPrefs(JSON.stringify({ separateQoderClients: false, exactTrendTokens: false, theme: 'amber' }));"
                + " window.receiveNative({ type: 'displayPrefs', separateQoderClients: false, exactTrendTokens: false, theme: 'amber', systemDark: true });"
                + "})()");
        awaitScript("document.documentElement.dataset.theme === 'amber' && document.documentElement.dataset.colorMode === 'dark'"
                + " && getComputedStyle(document.body).backgroundColor === 'rgb(13, 11, 9)'");
        awaitPersistedTheme(ThemePolicy.THEME_AMBER);
        assertEquals(ThemePolicy.AMBER.canvasColor, currentViewportBackgroundColor());

        scenario.close();
        scenario = ActivityScenario.launch(MainActivity.class);
        awaitConnectionPage();
        awaitScript("document.documentElement.dataset.theme === 'amber' && document.documentElement.dataset.colorMode === 'dark'");
        assertEquals("true", evaluate("getComputedStyle(document.body).backgroundColor === 'rgb(13, 11, 9)'"));
        assertEquals(ThemePolicy.AMBER.canvasColor, currentViewportBackgroundColor());

        // 4. Switch to auto mode and verify systemDark resolution persists across cold restart.
        evaluate("(() => {"
                + " const toggle = document.getElementById('theme-auto');"
                + " if (toggle && !toggle.checked) { toggle.click(); return; }"
                + " const initial = JSON.parse(window.HubNative.initialDisplayPrefs());"
                + " window.HubNative.saveDisplayPrefs(JSON.stringify({ separateQoderClients: false, exactTrendTokens: false, theme: 'auto' }));"
                + " window.receiveNative({ type: 'displayPrefs', separateQoderClients: false, exactTrendTokens: false, theme: 'auto', systemDark: Boolean(initial.systemDark) });"
                + "})()");
        awaitPersistedTheme(ThemePolicy.THEME_AUTO);

        scenario.close();
        scenario = ActivityScenario.launch(MainActivity.class);
        awaitConnectionPage();
        boolean systemDark = (context.getResources().getConfiguration().uiMode
                & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        ThemePolicy.Spec expectedAuto = ThemePolicy.resolve(ThemePolicy.THEME_AUTO, systemDark);
        String expectedRgb = expectedAuto.isLight ? "rgb(244, 246, 249)" : "rgb(9, 12, 16)";
        awaitScript("document.documentElement.dataset.theme === '" + expectedAuto.id
                + "' && document.documentElement.dataset.colorMode === '" + (expectedAuto.isLight ? "light" : "dark") + "'");
        assertEquals("true", evaluate("getComputedStyle(document.body).backgroundColor === '" + expectedRgb + "'"));
        assertEquals("true", evaluate("JSON.parse(window.HubNative.initialDisplayPrefs()).theme === 'auto'"
                + " && JSON.parse(window.HubNative.initialDisplayPrefs()).systemDark === " + systemDark));
        assertEquals(expectedAuto.canvasColor, currentViewportBackgroundColor());

        // 5. Legacy DisplayPrefs JSON lacking theme falls back safely to obsidian without dropping other flags.
        scenario.close();
        context.getSharedPreferences("display-prefs", 0).edit()
                .putString("prefs", "{\"separateQoderClients\":true,\"exactTrendTokens\":true}")
                .commit();
        scenario = ActivityScenario.launch(MainActivity.class);
        awaitConnectionPage();
        awaitScript("document.documentElement.dataset.theme === 'obsidian' && document.documentElement.dataset.colorMode === 'dark'");
        assertEquals("true", evaluate("(() => {"
                + " const init = JSON.parse(window.HubNative.initialDisplayPrefs());"
                + " return init.theme === 'obsidian' && init.separateQoderClients === true && init.exactTrendTokens === true;"
                + "})()"));
        assertEquals(ThemePolicy.OBSIDIAN.canvasColor, currentViewportBackgroundColor());
    }

    @Test public void fixedRangesSyncPagedSessionsHistoryFallbackAndCustomPeriodTabs() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        java.time.LocalDate todayUtc = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
        java.time.LocalDate yesterdayUtc = todayUtc.minusDays(1);
        String todayKey = todayUtc.toString();
        String yesterdayKey = yesterdayUtc.toString();
        String nowIso = java.time.Instant.now().toString();
        String tomorrowIso = todayUtc.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toString();

        org.json.JSONObject scanDevice = new org.json.JSONObject()
                .put("deviceId", "scan-pc")
                .put("hostname", "Scan-Studio")
                .put("deviceKind", "desktop")
                .put("updatedAt", nowIso)
                .put("stale", false)
                .put("periodWindows", new org.json.JSONObject()
                        .put("timeZone", "UTC")
                        .put("today", new org.json.JSONObject().put("key", todayKey).put("endsAt", tomorrowIso)))
                .put("periods", new org.json.JSONObject()
                        .put("today", new org.json.JSONObject().put("totalTokens", 1200).put("costUsd", 1.2)));

        org.json.JSONObject legacyDevice = new org.json.JSONObject()
                .put("deviceId", "legacy-pc")
                .put("hostname", "Legacy-Node")
                .put("deviceKind", "server")
                .put("updatedAt", nowIso)
                .put("stale", false)
                .put("periodWindows", new org.json.JSONObject()
                        .put("timeZone", "UTC")
                        .put("today", new org.json.JSONObject().put("key", todayKey).put("endsAt", tomorrowIso)))
                .put("periods", new org.json.JSONObject()
                        .put("today", new org.json.JSONObject().put("totalTokens", 800).put("costUsd", 0.8)));

        String statsPayload = new org.json.JSONObject()
                .put("fixedRangeRevisions", new org.json.JSONObject().put("scan-pc", "rev-fr-1"))
                .put("deviceHistoryRevision", "hist-rev-1")
                .put("devices", new org.json.JSONArray().put(scanDevice).put(legacyDevice))
                .put("periods", new org.json.JSONObject()
                        .put("today", new org.json.JSONObject().put("totalTokens", 2000).put("costUsd", 2.0)))
                .put("subscriptionsUpdatedAt", "")
                .toString();

        String indexPayload = new org.json.JSONObject()
                .put("deviceId", "scan-pc")
                .put("revision", "rev-fr-1")
                .put("ranges", new org.json.JSONObject()
                        .put("yesterday", new org.json.JSONObject()
                                .put("start", yesterdayKey)
                                .put("end", yesterdayKey)
                                .put("firstPage", 0)
                                .put("pageCount", 2)
                                .put("sessions", 2)
                                .put("projects", 1)
                                .put("totals", new org.json.JSONObject()
                                        .put("totalTokens", 3000)
                                        .put("inputTokens", 800)
                                        .put("outputTokens", 200)
                                        .put("cacheReadTokens", 2000)
                                        .put("costUsd", 3.5)
                                        .put("capabilities", new org.json.JSONObject().put("tokenComponents", true))
                                        .put("clients", new org.json.JSONObject().put("codex", 1800).put("claude", 1200))
                                        .put("clientCosts", new org.json.JSONObject().put("codex", 2.1).put("claude", 1.4))
                                        .put("models", new org.json.JSONObject().put("gpt-5", 1800).put("claude-sonnet-4", 1200))
                                        .put("modelCosts", new org.json.JSONObject().put("gpt-5", 2.1).put("claude-sonnet-4", 1.4)))))
                .toString();

        String page0Payload = new org.json.JSONObject()
                .put("deviceId", "scan-pc")
                .put("revision", "rev-fr-1")
                .put("page", 0)
                .put("rows", new org.json.JSONArray()
                        .put(new org.json.JSONArray()
                                .put("yesterday")
                                .put("projects")
                                .put("alpha-repo")
                                .put(new org.json.JSONObject().put("label", "alpha-repo").put("tokens", 3000).put("costUsd", 3.5)))
                        .put(new org.json.JSONArray()
                                .put("yesterday")
                                .put("sessions")
                                .put("codex:sess-untitled-fr")
                                .put(new org.json.JSONObject()
                                        .put("client", "codex")
                                        .put("sessionId", "sess-untitled-fr")
                                        .put("projectLabel", "alpha-repo")
                                        .put("latestModel", "gpt-5")
                                        .put("models", new org.json.JSONObject().put("gpt-5", 1800))
                                        .put("totalTokens", 1800)
                                        .put("costUsd", 2.1)
                                        .put("turnEnded", true)
                                        .put("lastUsedAt", yesterdayKey + "T18:00:00Z"))))
                .toString();

        String page1Payload = new org.json.JSONObject()
                .put("deviceId", "scan-pc")
                .put("revision", "rev-fr-1")
                .put("page", 1)
                .put("rows", new org.json.JSONArray()
                        .put(new org.json.JSONArray()
                                .put("yesterday")
                                .put("sessions")
                                .put("claude:sess-archived-fr")
                                .put(new org.json.JSONObject()
                                        .put("client", "claude")
                                        .put("sessionId", "sess-archived-fr")
                                        .put("title", "Archived yesterday task")
                                        .put("projectLabel", "alpha-repo")
                                        .put("archived", true)
                                        .put("totalTokens", 1200)
                                        .put("costUsd", 1.4)
                                        .put("lastUsedAt", yesterdayKey + "T12:00:00Z"))))
                .toString();

        org.json.JSONObject utcWindows = new org.json.JSONObject()
                .put("timeZone", "UTC")
                .put("today", new org.json.JSONObject().put("key", todayKey).put("endsAt", tomorrowIso));

        String devicesPayload = new org.json.JSONObject()
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("deviceId", "scan-pc")
                                .put("updatedAt", nowIso)
                                .put("periodWindows", utcWindows)
                                .put("historyAvailable", true)
                                .put("history", new org.json.JSONObject().put("daily", new org.json.JSONArray())))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "legacy-pc")
                                .put("updatedAt", nowIso)
                                .put("periodWindows", utcWindows)
                                .put("historyAvailable", true)
                                .put("history", new org.json.JSONObject()
                                        .put("daily", new org.json.JSONArray()
                                                .put(new org.json.JSONObject().put("date", yesterdayKey).put("tokens", 500).put("cost", 0.5))))))
                .toString();

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization:")) authorizations.add(header);
                        }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/fixed-ranges?deviceId=scan-pc&daily=1&revision=rev-fr-1&page=0 ")) {
                            body = page0Payload;
                        } else if (first.contains("/api/fixed-ranges?deviceId=scan-pc&daily=1&revision=rev-fr-1&page=1 ")) {
                            body = page1Payload;
                        } else if (first.contains("/api/fixed-ranges?deviceId=scan-pc&daily=1 ")) {
                            body = indexPayload;
                        } else if (first.contains("/api/devices ") || first.contains("/api/devices?sessions=0 ")) {
                            body = devicesPayload;
                        } else {
                            body = statsPayload;
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-fixed-ranges-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'fr-test-secret', true)");
                awaitScript("document.querySelector('.token-total') && document.querySelector('.token-total').innerText.includes('2K')");

                // Open inline range selector and switch to 昨日 (yesterday).
                evaluate("document.getElementById('period-range-trigger').click()");
                awaitScript("Boolean(document.querySelector('[data-fixed-period=\"yesterday\"]'))");
                evaluate("document.querySelector('[data-fixed-period=\"yesterday\"]').click()");

                // Fleet total combines scanned 3,000 + History fallback 500 = 3.5K tokens ($4.00).
                awaitScript("document.querySelector('.token-total') && document.querySelector('.token-total').innerText.includes('3.5K')");
                assertEquals("true", evaluate("Boolean(document.querySelector('[data-fixed-range-badge]'))"
                        + " && document.querySelector('[data-fixed-range-badge]').innerText.includes('" + yesterdayKey + "')"));

                // On fleet (mixed History fallback), SessionsView explains session details are unavailable across all devices.
                evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
                awaitScript("document.getElementById('content').innerText.includes('当前范围暂无已同步的会话明细')");

                // Selecting scan-pc unlocks paged fixed-range sessions (both page 0 untitled session & page 1 archived session).
                evaluate("document.getElementById('device-picker-trigger').click()");
                awaitScript("Boolean(document.querySelector('[data-device-option=\"scan-pc\"]'))");
                evaluate("document.querySelector('[data-device-option=\"scan-pc\"]').click()");
                awaitScript("document.querySelectorAll('section.session').length === 2");

                // Untitled standalone session uses projectLabel ('alpha-repo') as heading and shows inline sessionId (#1678, #1680).
                assertEquals("true", evaluate("(() => {"
                        + " const card = document.querySelector('section[data-session=\"codex%3Asess-untitled-fr\"]');"
                        + " const inlineId = card && card.querySelector('[data-session-inline-id=\"sess-untitled-fr\"]');"
                        + " return Boolean(card) && card.innerText.includes('alpha-repo') && Boolean(inlineId) && card.innerText.includes('sess-untitled-fr');"
                        + " })()"));
                assertEquals("true", evaluate("document.body.innerText.includes('已归档')"));

                // Opening untitled session detail shows 'Codex · gpt-5' heading instead of duplicating projectLabel (#1678).
                evaluate("document.querySelector('[data-session-quick-detail=\"codex%3Asess-untitled-fr\"]').click()");
                awaitScript("Boolean(document.querySelector('[data-back-sessions]'))");
                assertEquals("true", evaluate("document.querySelector('.glass-hero h2').innerText.includes('Codex · gpt-5')"));

                // Customize periodTabOrder in Settings and verify persistence across cold restart (#1668).
                android.content.Context targetContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
                evaluate("document.querySelector('[data-page=\"settings\"]').click()");
                awaitScript("Boolean(document.getElementById('period-tabs-customization'))");
                evaluate("document.querySelector('[data-period-pref-toggle=\"yesterday\"]').click()");
                awaitScript("document.getElementById('period-tabs-customization').innerText.includes('自定义 4 项')");
                long prefsDeadline = android.os.SystemClock.elapsedRealtime() + WEBVIEW_TIMEOUT_MS;
                while (android.os.SystemClock.elapsedRealtime() < prefsDeadline) {
                    org.json.JSONArray savedOrder = DisplayPrefs.load(targetContext).optJSONArray("periodTabOrder");
                    if (savedOrder != null && savedOrder.length() == 4) break;
                    Thread.sleep(50);
                }
                assertEquals(4, DisplayPrefs.load(targetContext).optJSONArray("periodTabOrder").length());

                scenario.close();
                scenario = ActivityScenario.launch(MainActivity.class);
                awaitScript("Boolean(document.getElementById('header-reports-button'))"
                        + " && document.querySelectorAll('#periods [data-period]').length === 4"
                        + " && Boolean(document.querySelector('#periods [data-period=\"yesterday\"]'))");

                // Reset custom period tabs back to default 3-slot mode.
                evaluate("document.querySelector('[data-page=\"settings\"]').click()");
                awaitScript("Boolean(document.getElementById('reset-period-tabs'))");
                evaluate("document.getElementById('reset-period-tabs').click()");
                awaitScript("document.getElementById('period-tabs-customization').innerText.includes('默认三栏')");
                prefsDeadline = android.os.SystemClock.elapsedRealtime() + WEBVIEW_TIMEOUT_MS;
                while (android.os.SystemClock.elapsedRealtime() < prefsDeadline) {
                    org.json.JSONArray savedOrder = DisplayPrefs.load(targetContext).optJSONArray("periodTabOrder");
                    if (savedOrder != null && savedOrder.length() == 0) break;
                    Thread.sleep(50);
                }
                assertEquals(0, DisplayPrefs.load(targetContext).optJSONArray("periodTabOrder").length());

                assertTrue(requests.contains("GET /api/fixed-ranges?deviceId=scan-pc&daily=1 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/fixed-ranges?deviceId=scan-pc&daily=1&revision=rev-fr-1&page=0 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/fixed-ranges?deviceId=scan-pc&daily=1&revision=rev-fr-1&page=1 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/devices?sessions=0 HTTP/1.1"));
                assertTrue(requests.stream().allMatch(line -> line.startsWith("GET ")));
                assertFalse(authorizations.isEmpty());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer fr-test-secret")));

                evaluate("window.HubNative.disconnect()");
                awaitConnectionPage();
            } finally {
                if (scenario != null) {
                    scenario.close();
                    scenario = null;
                }
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void dailyFixedRangePagesZeroFallbackAndOmittedTodaySessions() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        java.time.LocalDate todayUtc = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
        java.time.LocalDate yesterdayUtc = todayUtc.minusDays(1);
        String todayKey = todayUtc.toString();
        String yesterdayKey = yesterdayUtc.toString();
        String nowIso = java.time.Instant.now().toString();
        String recentIso = java.time.Instant.now().minusSeconds(30).toString();
        String tomorrowIso = todayUtc.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toString();

        org.json.JSONObject utcWindows = new org.json.JSONObject()
                .put("timeZone", "UTC")
                .put("today", new org.json.JSONObject().put("key", todayKey).put("endsAt", tomorrowIso));

        org.json.JSONObject inlineAgTurn = new org.json.JSONObject()
                .put("client", "antigravity")
                .put("sessionId", "turn-finished")
                .put("title", "Antigravity Finished Turn")
                .put("projectLabel", "kiro-repo")
                .put("totalTokens", 1000)
                .put("costUsd", 1.0)
                .put("turnEnded", true)
                .put("lastUsedAt", recentIso);

        org.json.JSONObject inlineToday = new org.json.JSONObject()
                .put("totalTokens", 3000)
                .put("costUsd", 3.0)
                .put("sessions", new org.json.JSONObject().put("antigravity:turn-finished", inlineAgTurn));

        org.json.JSONObject scanDevice = new org.json.JSONObject()
                .put("deviceId", "daily-pc")
                .put("hostname", "Daily-Mac")
                .put("deviceKind", "laptop")
                .put("updatedAt", nowIso)
                .put("stale", false)
                .put("sessionDetailsOmitted", new org.json.JSONObject().put("today", 2))
                .put("periodWindows", utcWindows)
                .put("periods", new org.json.JSONObject().put("today", inlineToday));

        org.json.JSONObject zeroIdleDevice = new org.json.JSONObject()
                .put("deviceId", "zero-pc")
                .put("hostname", "Idle-Server")
                .put("deviceKind", "server")
                .put("updatedAt", nowIso)
                .put("stale", false)
                .put("periodWindows", utcWindows)
                .put("periods", new org.json.JSONObject()
                        .put("today", new org.json.JSONObject().put("totalTokens", 0).put("costUsd", 0.0)));

        String statsPayload = new org.json.JSONObject()
                .put("fixedRangeRevisions", new org.json.JSONObject().put("daily-pc", "rev-daily-99"))
                .put("deviceHistoryRevision", "hist-rev-99")
                .put("sessionDetailsOmitted", new org.json.JSONObject().put("today", 2))
                .put("devices", new org.json.JSONArray().put(scanDevice).put(zeroIdleDevice))
                .put("periods", new org.json.JSONObject().put("today", inlineToday))
                .put("subscriptionsUpdatedAt", "")
                .toString();

        String dailyIndexPayload = new org.json.JSONObject()
                .put("deviceId", "daily-pc")
                .put("revision", "rev-daily-99")
                .put("pageCount", 2)
                .put("ranges", new org.json.JSONObject()
                        .put(todayKey, new org.json.JSONObject()
                                .put("start", todayKey)
                                .put("end", todayKey)
                                .put("firstPage", 0)
                                .put("pageCount", 1)
                                .put("sessions", 2)
                                .put("projects", 0)
                                .put("totals", new org.json.JSONObject().put("totalTokens", 3000).put("costUsd", 3.0)))
                        .put(yesterdayKey, new org.json.JSONObject()
                                .put("start", yesterdayKey)
                                .put("end", yesterdayKey)
                                .put("firstPage", 1)
                                .put("pageCount", 1)
                                .put("sessions", 1)
                                .put("projects", 1)
                                .put("totals", new org.json.JSONObject()
                                        .put("totalTokens", 2500)
                                        .put("costUsd", 2.5)
                                        .put("clients", new org.json.JSONObject().put("antigravity", 2500))
                                        .put("clientCosts", new org.json.JSONObject().put("antigravity", 2.5)))))
                .toString();

        String dailyPage0 = new org.json.JSONObject()
                .put("rows", new org.json.JSONArray()
                        .put(new org.json.JSONArray()
                                .put(todayKey)
                                .put("sessions")
                                .put("kiro:run-a")
                                .put(new org.json.JSONObject()
                                        .put("client", "kiro")
                                        .put("sessionId", "run-a")
                                        .put("t3ThreadId", "t3-kiro-99")
                                        .put("title", "Kiro T3 Thread")
                                        .put("projectLabel", "kiro-repo")
                                        .put("totalTokens", 1200)
                                        .put("costUsd", 1.2)
                                        .put("lastUsedAt", recentIso)))
                        .put(new org.json.JSONArray()
                                .put(todayKey)
                                .put("sessions")
                                .put("kiro:run-b")
                                .put(new org.json.JSONObject()
                                        .put("client", "kiro")
                                        .put("sessionId", "run-b")
                                        .put("t3ThreadId", "t3-kiro-99")
                                        .put("title", "Kiro T3 Thread")
                                        .put("projectLabel", "kiro-repo")
                                        .put("totalTokens", 800)
                                        .put("costUsd", 0.8)
                                        .put("lastUsedAt", recentIso))))
                .toString();

        String dailyPage1 = new org.json.JSONObject()
                .put("rows", new org.json.JSONArray()
                        .put(new org.json.JSONArray()
                                .put(yesterdayKey)
                                .put("projects")
                                .put("kiro-repo")
                                .put(new org.json.JSONObject().put("label", "kiro-repo").put("tokens", 2500).put("costUsd", 2.5)))
                        .put(new org.json.JSONArray()
                                .put(yesterdayKey)
                                .put("sessions")
                                .put("antigravity:acp-yesterday")
                                .put(new org.json.JSONObject()
                                        .put("client", "antigravity")
                                        .put("sessionId", "acp-yesterday")
                                        .put("t3ThreadId", "t3-acp-99")
                                        .put("title", "T3 Sidebar ACP Session")
                                        .put("projectLabel", "kiro-repo")
                                        .put("totalTokens", 2500)
                                        .put("costUsd", 2.5)
                                        .put("turnEnded", true)
                                        .put("lastUsedAt", yesterdayKey + "T19:00:00Z"))))
                .toString();

        String devicesPayload = new org.json.JSONObject()
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("deviceId", "daily-pc")
                                .put("updatedAt", nowIso)
                                .put("periodWindows", utcWindows)
                                .put("historyAvailable", true)
                                .put("history", new org.json.JSONObject().put("daily", new org.json.JSONArray())))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "zero-pc")
                                .put("updatedAt", nowIso)
                                .put("periodWindows", utcWindows)
                                .put("historyAvailable", true)
                                .put("history", new org.json.JSONObject()
                                        .put("daily", new org.json.JSONArray()
                                                .put(new org.json.JSONObject().put("date", yesterdayKey).put("tokens", 0).put("cost", 0.0))))))
                .toString();

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String line;
                        while ((line = reader.readLine()) != null && !line.isEmpty()) { }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/fixed-ranges?deviceId=daily-pc&daily=1&revision=rev-daily-99&page=0 ")) {
                            body = dailyPage0;
                        } else if (first.contains("/api/fixed-ranges?deviceId=daily-pc&daily=1&revision=rev-daily-99&page=1 ")) {
                            body = dailyPage1;
                        } else if (first.contains("/api/fixed-ranges?deviceId=daily-pc&daily=1 ")) {
                            body = dailyIndexPayload;
                        } else if (first.contains("/api/devices ") || first.contains("/api/devices?sessions=0 ")) {
                            body = devicesPayload;
                        } else {
                            body = statsPayload;
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-daily-ranges-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'daily-test-secret', true)");
                awaitScript("document.querySelector('.token-total') && document.querySelector('.token-total').innerText.includes('3K')");

                // Today recovers omitted Kiro T3 grouped sessions (#1682, #1675) and shows Antigravity ended turn (#1689).
                evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
                awaitScript("document.getElementById('content').innerText.includes('Kiro T3 Thread')"
                        + " && !document.getElementById('content').innerText.includes('会话明细未上传')");
                assertEquals("true", evaluate("document.querySelectorAll('section.session').length === 2"));
                assertEquals("true", evaluate("Boolean(document.querySelector('section[data-session=\"antigravity%3Aturn-finished\"] [data-session-state=\"ended\"]'))"));

                // Switch to Yesterday: zero-usage fallback device (zero-pc) does NOT hide fleet Sessions (#1685).
                evaluate("document.getElementById('period-range-trigger').click()");
                awaitScript("Boolean(document.querySelector('[data-fixed-period=\"yesterday\"]'))");
                evaluate("document.querySelector('[data-fixed-period=\"yesterday\"]').click()");
                awaitScript("document.getElementById('content').innerText.includes('T3 Sidebar ACP Session')");

                assertTrue(requests.contains("GET /api/fixed-ranges?deviceId=daily-pc&daily=1 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/fixed-ranges?deviceId=daily-pc&daily=1&revision=rev-daily-99&page=0 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/fixed-ranges?deviceId=daily-pc&daily=1&revision=rev-daily-99&page=1 HTTP/1.1"));
                assertTrue(requests.stream().allMatch(req -> req.startsWith("GET ")));

                evaluate("window.HubNative.disconnect()");
                awaitConnectionPage();
            } finally {
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void allTimeProjectsRecoveryVerifiesSha256AndRejectsTamperedPages() throws Exception {
        awaitConnectionPage();
        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        String nowIso = java.time.Instant.now().toString();

        String row0 = "[\"/repo/alpha\",{\"label\":\"alpha/app\",\"tokens\":1500,\"costUsd\":1.5}]";
        String row1 = "[\"/repo/beta\",{\"label\":\"beta/cli\",\"tokens\":2500,\"costUsd\":2.5}]";
        String flatOk = "[" + row0 + "," + row1 + "]";
        String revOk = sha256HexText(flatOk);
        String okIndex = new org.json.JSONObject().put("revision", revOk).put("pageCount", 2).toString();
        String okPage0 = "{\"revision\":\"" + revOk + "\",\"rows\":[" + row0 + "]}";
        String okPage1 = "{\"revision\":\"" + revOk + "\",\"rows\":[" + row1 + "]}";

        String badExpectedFlat = "[[\"/repo/good\",{\"label\":\"good\",\"tokens\":100}]]";
        String revBad = sha256HexText(badExpectedFlat);
        String badIndex = new org.json.JSONObject().put("revision", revBad).put("pageCount", 1).toString();
        String badPage0 = "{\"revision\":\"" + revBad + "\",\"rows\":[[\"/repo/tampered\",{\"label\":\"tampered/evil\",\"tokens\":99999}]]}";

        org.json.JSONObject statsPayload = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("allTimeProjectRevisions", new org.json.JSONObject()
                        .put("proj-ok", revOk)
                        .put("proj-bad", revBad))
                .put("projectsIncomplete", true)
                .put("periods", new org.json.JSONObject()
                        .put("today", new org.json.JSONObject().put("totalTokens", 100).put("costUsd", 0.1))
                        .put("allTime", new org.json.JSONObject().put("totalTokens", 5000).put("costUsd", 5.0).put("projects", new org.json.JSONObject())))
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("deviceId", "proj-ok")
                                .put("hostname", "Proj-OK")
                                .put("updatedAt", nowIso)
                                .put("stale", false)
                                .put("projectsEnabled", true)
                                .put("allTimeProjectsOmitted", true)
                                .put("allTimeProjectsRevision", revOk)
                                .put("periods", new org.json.JSONObject()
                                        .put("today", new org.json.JSONObject().put("totalTokens", 100).put("costUsd", 0.1))
                                        .put("allTime", new org.json.JSONObject().put("totalTokens", 4000).put("costUsd", 4.0))))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "proj-bad")
                                .put("hostname", "Proj-Bad")
                                .put("updatedAt", nowIso)
                                .put("stale", false)
                                .put("projectsEnabled", true)
                                .put("allTimeProjectsOmitted", true)
                                .put("allTimeProjectsRevision", revBad)
                                .put("periods", new org.json.JSONObject()
                                        .put("today", new org.json.JSONObject().put("totalTokens", 0).put("costUsd", 0.0))
                                        .put("allTime", new org.json.JSONObject().put("totalTokens", 1000).put("costUsd", 1.0)))));

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String line;
                        while ((line = reader.readLine()) != null && !line.isEmpty()) { }
                        String body;
                        if (first.contains("/api/subscriptions ")) {
                            body = "{\"subscriptions\":[],\"updatedAt\":\"\"}";
                        } else if (first.contains("/api/all-time-projects?deviceId=proj-ok&revision=" + revOk + "&page=0 ")) {
                            body = okPage0;
                        } else if (first.contains("/api/all-time-projects?deviceId=proj-ok&revision=" + revOk + "&page=1 ")) {
                            body = okPage1;
                        } else if (first.contains("/api/all-time-projects?deviceId=proj-ok ")) {
                            body = okIndex;
                        } else if (first.contains("/api/all-time-projects?deviceId=proj-bad&revision=" + revBad + "&page=0 ")) {
                            body = badPage0;
                        } else if (first.contains("/api/all-time-projects?deviceId=proj-bad ")) {
                            body = badIndex;
                        } else {
                            body = statsPayload.toString();
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-all-time-projects-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'projects-test-secret', true)");
                awaitScript("document.querySelector('[data-period=\"allTime\"]')");
                evaluate("document.querySelector('[data-period=\"allTime\"]').click()");
                awaitScript("document.querySelector('[data-breakdown=\"projects\"]')");
                evaluate("document.querySelector('[data-breakdown=\"projects\"]').click()");
                awaitScript("document.getElementById('overview-breakdown').innerText.includes('alpha/app')"
                        + " && document.getElementById('overview-breakdown').innerText.includes('beta/cli')");
                assertEquals("false", evaluate("document.getElementById('overview-breakdown').innerText.includes('tampered/evil')"));
                assertEquals("true", evaluate("document.getElementById('overview-breakdown').innerText.includes('部分设备未提供完整项目明细')"));

                assertTrue(requests.contains("GET /api/all-time-projects?deviceId=proj-ok HTTP/1.1"));
                assertTrue(requests.contains("GET /api/all-time-projects?deviceId=proj-ok&revision=" + revOk + "&page=0 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/all-time-projects?deviceId=proj-ok&revision=" + revOk + "&page=1 HTTP/1.1"));
                assertTrue(requests.contains("GET /api/all-time-projects?deviceId=proj-bad&revision=" + revBad + "&page=0 HTTP/1.1"));
                assertTrue(requests.stream().allMatch(req -> req.startsWith("GET ")));

                evaluate("window.HubNative.disconnect()");
                awaitConnectionPage();
            } finally {
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test public void sessionToolSubtotalAndQuotaWarningLevelsRenderDistinctTones() throws Exception {
        awaitConnectionPage();
        String nowIso = java.time.Instant.now().toString();
        org.json.JSONObject periods = new org.json.JSONObject()
                .put("today", new org.json.JSONObject()
                        .put("totalTokens", 1000)
                        .put("costUsd", 2.0)
                        .put("clients", new org.json.JSONObject().put("codex", 250).put("claude", 750))
                        .put("clientCosts", new org.json.JSONObject().put("codex", 0.5).put("claude", 1.5))
                        .put("sessions", new org.json.JSONObject()
                                .put("codex:c1", new org.json.JSONObject().put("client", "codex").put("sessionId", "c1").put("totalTokens", 250).put("costUsd", 0.5).put("lastUsedAt", nowIso))
                                .put("claude:cl1", new org.json.JSONObject().put("client", "claude").put("sessionId", "cl1").put("totalTokens", 750).put("costUsd", 1.5).put("lastUsedAt", nowIso))
                                .put("reasonix:r1", new org.json.JSONObject().put("client", "reasonix").put("sessionId", "r1").put("totalTokens", 400).put("costUsd", 0.8).put("lastUsedAt", nowIso))));
        org.json.JSONObject limits = new org.json.JSONObject().put("providers", new org.json.JSONArray()
                .put(new org.json.JSONObject()
                        .put("provider", "codex")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "session").put("remainingPercent", 0))
                                .put(new org.json.JSONObject().put("kind", "weekly").put("remainingPercent", 15))))
                .put(new org.json.JSONObject()
                        .put("provider", "claude")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "session").put("remainingPercent", 50)))));
        String statsJson = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", periods)
                .put("limits", limits)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "warn-pc").put("updatedAt", nowIso).put("stale", false).put("periods", periods).put("limits", limits)))
                .toString();

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");
        awaitScript("document.querySelector('[data-limit-warning=\"exhausted\"]') && document.querySelector('[data-limit-warning=\"low\"]')");
        assertEquals("true", evaluate("document.querySelectorAll('[data-limit-warning]').length === 2"));

        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelector('[data-limit-account]') && document.querySelector('[data-limit-warning=\"exhausted\"]') && document.querySelector('[data-limit-warning=\"low\"]')");

        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-session-tool=\"codex\"]')");
        evaluate("document.querySelector('[data-session-tool=\"codex\"]').click()");
        awaitScript("document.querySelector('[data-session-tool-subtotal=\"codex\"]')");
        assertEquals("true", evaluate("(() => { const el = document.querySelector('[data-session-tool-subtotal=\"codex\"]'); return Boolean(el) && el.innerText.includes('25.0%') && el.innerText.includes('250') && el.innerText.includes('$0.50'); })()"));

        // Reasonix sessions without period.clients.reasonix stay un-summed (#1661).
        evaluate("document.querySelector('[data-session-tool=\"reasonix\"]').click()");
        awaitScript("document.querySelector('[data-session-tool-subtotal=\"reasonix\"]')");
        assertEquals("true", evaluate("document.querySelector('[data-session-tool-subtotal=\"reasonix\"]').innerText.includes('—')"));
    }

    @Test public void compactDetailTokensPersistsAndTransientExactResetsOnRecreate() throws Exception {
        awaitConnectionPage();
        String nowIso = java.time.Instant.now().toString();
        org.json.JSONObject periods = new org.json.JSONObject()
                .put("today", new org.json.JSONObject()
                        .put("totalTokens", 2500)
                        .put("costUsd", 1.0)
                        .put("clients", new org.json.JSONObject().put("codex", 2500))
                        .put("clientCosts", new org.json.JSONObject().put("codex", 1.0)));
        String statsJson = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", periods)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "compact-pc").put("updatedAt", nowIso).put("stale", false).put("periods", periods)))
                .toString();

        // Enable compactDetailTokens in Settings.
        evaluate("document.getElementById('compact-detail-tokens').click()");
        awaitScript("document.getElementById('compact-detail-tokens').checked === true");

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");
        awaitScript("document.querySelector('#overview-breakdown [data-detail-token-toggle=\"true\"]')");
        assertEquals("true", evaluate("document.querySelector('#overview-breakdown [data-detail-token-toggle=\"true\"]').innerText.trim() === '2.5K'"));

        // Tap once to toggle transient exact display in memory.
        evaluate("document.querySelector('#overview-breakdown [data-detail-token-toggle=\"true\"]').click()");
        awaitScript("document.querySelector('#overview-breakdown [data-detail-token-toggle=\"true\"]').innerText.trim() === '2,500'");

        // Recreate resets transient override back to compact while keeping persisted compactDetailTokens=true.
        scenario.recreate();
        awaitConnectionPage();
        assertEquals("true", evaluate("JSON.parse(window.HubNative.initialDisplayPrefs()).compactDetailTokens === true"));
        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");
        awaitScript("document.querySelector('#overview-breakdown [data-detail-token-toggle=\"true\"]')");
        assertEquals("true", evaluate("document.querySelector('#overview-breakdown [data-detail-token-toggle=\"true\"]').innerText.trim() === '2.5K'"));
    }

    @Test public void modelBreakdownFilterAndSessionStatusRingGlyphsRenderCleanly() throws Exception {
        awaitConnectionPage();
        String nowIso = java.time.Instant.now().toString();
        org.json.JSONObject sessions = new org.json.JSONObject()
                .put("codex:run-1", new org.json.JSONObject()
                        .put("client", "codex").put("sessionId", "run-1")
                        .put("title", "Running Turn").put("totalTokens", 1200)
                        .put("costUsd", 0.5).put("lastUsedAt", nowIso).put("turnEnded", false))
                .put("claude:end-1", new org.json.JSONObject()
                        .put("client", "claude").put("sessionId", "end-1")
                        .put("title", "Interrupted Turn").put("totalTokens", 800)
                        .put("costUsd", 0.3).put("lastUsedAt", nowIso).put("turnEnded", true));
        org.json.JSONObject models = new org.json.JSONObject()
                .put("claude-sonnet-4-5", 800)
                .put("gpt-5.4", 1200);
        org.json.JSONObject modelCosts = new org.json.JSONObject()
                .put("claude-sonnet-4-5", 0.3)
                .put("gpt-5.4", 0.5);
        org.json.JSONObject today = new org.json.JSONObject()
                .put("totalTokens", 2000)
                .put("costUsd", 0.8)
                .put("models", models)
                .put("modelCosts", modelCosts)
                .put("sessions", sessions);
        org.json.JSONObject periods = new org.json.JSONObject().put("today", today);
        String statsJson = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", periods)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "filter-pc").put("updatedAt", nowIso).put("stale", false).put("periods", periods)))
                .toString();

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");
        awaitScript("document.querySelector('#overview-breakdown [data-breakdown=\"models\"]')");

        evaluate("document.querySelector('#overview-breakdown [data-breakdown=\"models\"]').click()");
        awaitScript("document.querySelector('#overview-breakdown [data-breakdown-search=\"true\"]')");
        assertEquals("true", evaluate("document.body.innerText.includes('claude-sonnet-4-5') && document.body.innerText.includes('gpt-5.4')"));

        // Filter to a matching model; top hero period total must remain 2,000 / 2K.
        evaluate("(() => { const el = document.querySelector('#overview-breakdown [data-breakdown-search=\"true\"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'claude'); el.dispatchEvent(new Event('input', { bubbles: true })); })()");
        awaitScript("document.querySelector('#overview-breakdown').innerText.includes('claude-sonnet-4-5') && !document.querySelector('#overview-breakdown').innerText.includes('gpt-5.4') && document.body.innerText.includes('2K')");

        // Non-matching query displays empty message and clear button; clearing restores both models.
        evaluate("(() => { const el = document.querySelector('#overview-breakdown [data-breakdown-search=\"true\"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'nonexistent'); el.dispatchEvent(new Event('input', { bubbles: true })); })()");
        awaitScript("document.querySelector('#overview-breakdown [data-breakdown-search-clear=\"true\"]') && document.querySelector('#overview-breakdown').innerText.includes('没有匹配的模型')");
        evaluate("document.querySelector('#overview-breakdown [data-breakdown-search-clear=\"true\"]').click()");
        awaitScript("document.querySelector('#overview-breakdown').innerText.includes('gpt-5.4')");

        // Verify SVG status ring glyphs on Sessions page (#1749).
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");
        awaitScript("document.querySelector('[data-session-state=\"running\"] [data-session-glyph=\"running\"] svg circle') && document.querySelector('[data-session-state=\"ended\"] [data-session-glyph=\"ended\"] svg path')");
    }

    @Test
    public void v0109SubscriptionsAndModelBreakdownDrilldownRenderInWebView() throws Exception {
        awaitConnectionPage();
        String nowIso = java.time.Instant.now().toString();
        org.json.JSONObject models = new org.json.JSONObject()
                .put("claude-sonnet-4-5", 1200)
                .put("orphan-model", 500);
        org.json.JSONObject modelCosts = new org.json.JSONObject()
                .put("claude-sonnet-4-5", 0.5)
                .put("orphan-model", 0.1);
        org.json.JSONObject sessions = new org.json.JSONObject()
                .put("claude:s1", new org.json.JSONObject()
                        .put("client", "claude")
                        .put("sessionId", "s1")
                        .put("title", "Cowork review")
                        .put("projectLabel", "token-monitor")
                        .put("latestModel", "claude-sonnet-4-5")
                        .put("models", new org.json.JSONObject().put("claude-sonnet-4-5", 1200))
                        .put("totalTokens", 1200)
                        .put("costUsd", 0.5)
                        .put("lastUsedAt", nowIso));
        org.json.JSONObject today = new org.json.JSONObject()
                .put("totalTokens", 1700)
                .put("costUsd", 0.6)
                .put("clients", new org.json.JSONObject().put("claude", 1700))
                .put("models", models)
                .put("modelCosts", modelCosts)
                .put("sessions", sessions);
        org.json.JSONObject periods = new org.json.JSONObject().put("today", today);
        String statsJson = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", nowIso)
                .put("periods", periods)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "v109-pc").put("updatedAt", nowIso).put("stale", false).put("periods", periods)))
                .toString();

        String subscriptionsJson = new org.json.JSONObject()
                .put("updatedAt", nowIso)
                .put("subscriptions", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("id", "sub-claude-hist")
                                .put("provider", "claude")
                                .put("kind", "subscription")
                                .put("bindingMode", "account")
                                .put("binding", new org.json.JSONObject().put("accountEmail", "dev@example.com"))
                                .put("periods", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "per-1").put("planName", "Claude Pro")
                                                .put("amountMinor", 2000).put("currency", "USD")
                                                .put("interval", "month").put("intervalCount", 1)
                                                .put("startDate", "2026-01-01").put("endDate", "2026-06-01").put("autoRenew", false))
                                        .put(new org.json.JSONObject()
                                                .put("id", "per-2").put("planName", "Claude Max")
                                                .put("amountMinor", 20000).put("currency", "USD")
                                                .put("interval", "month").put("intervalCount", 1)
                                                .put("startDate", "2026-06-01").put("autoRenew", true))))
                        .put(new org.json.JSONObject()
                                .put("id", "sub-custom-try")
                                .put("provider", "custom")
                                .put("customName", "Perplexity Pro")
                                .put("customColor", "#06b6d4")
                                .put("bindingMode", "none")
                                .put("customAccountName", "研究主账号")
                                .put("planName", "Pro Research")
                                .put("kind", "subscription")
                                .put("amountMinor", 79900)
                                .put("currency", "TRY")
                                .put("interval", "month")
                                .put("intervalCount", 1)
                                .put("startDate", "2026-05-01"))
                        .put(new org.json.JSONObject()
                                .put("id", "top-openrouter")
                                .put("provider", "openrouter")
                                .put("kind", "topup")
                                .put("currency", "CNY")
                                .put("topUps", new org.json.JSONArray()
                                        .put(new org.json.JSONObject()
                                                .put("id", "t1").put("date", "2026-12-10")
                                                .put("amountMinor", 5000).put("creditAmountMinor", 1000).put("creditCurrency", "USD")))))
                .toString();

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");
        evaluate("window.receiveNative({type:'subscriptions',data:" + subscriptionsJson + "})");
        awaitScript("document.querySelector('#overview-breakdown [data-breakdown=\"models\"]')");

        // Model breakdown connects to matching sessions and skips dead links (#1981, #1989).
        evaluate("document.querySelector('#overview-breakdown [data-breakdown=\"models\"]').click()");
        awaitScript("document.querySelector('[data-breakdown-model-sessions=\"claude-sonnet-4-5\"]') && !document.querySelector('[data-breakdown-model-sessions=\"orphan-model\"]')");
        evaluate("document.querySelector('[data-breakdown-model-sessions=\"claude-sonnet-4-5\"]').click()");
        awaitScript("document.body.innerText.includes('Cowork review')");

        // Subscriptions tab renders custom service, TRY currency, unbound account name, plan history, and top-up credits.
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelector('[data-quota=\"subscriptions\"]')");
        evaluate("document.querySelector('[data-quota=\"subscriptions\"]').click()");
        awaitScript("document.body.innerText.includes('Perplexity Pro') && document.body.innerText.includes('研究主账号') && document.body.innerText.includes('₺799.00') && document.body.innerText.includes('方案历史（2 段）')");
        evaluate("Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('方案历史')).click()");
        awaitScript("document.body.innerText.includes('Claude Pro')");
        evaluate("Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('充值记录')).click()");
        awaitScript("document.body.innerText.includes('到账 $10.00')");
    }

    @Test
    public void v0110LimitsDigitGroupingAndEmailNamesRenderInWebView() throws Exception {
        awaitConnectionPage();
        String nowIso = java.time.Instant.now().toString();
        org.json.JSONObject today = new org.json.JSONObject()
                .put("totalTokens", 4_200_000)
                .put("costUsd", 1234.5)
                .put("clients", new org.json.JSONObject().put("hermes", 2_200_000).put("gemini", 2_000_000))
                .put("clientCosts", new org.json.JSONObject().put("hermes", 700.25).put("gemini", 534.25));
        org.json.JSONObject periods = new org.json.JSONObject().put("today", today);
        org.json.JSONObject limits = new org.json.JSONObject().put("providers", new org.json.JSONArray()
                .put(new org.json.JSONObject()
                        .put("provider", "hermes")
                        .put("accountKey", "sha256:hermes-main")
                        .put("accountEmail", "ops@nous.example")
                        .put("source", "oauth")
                        .put("planLabel", "Pro")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "daily").put("label", "Daily").put("usedPercent", 18))
                                .put(new org.json.JSONObject().put("kind", "billing").put("label", "Large models").put("usedPercent", 28))
                                .put(new org.json.JSONObject().put("kind", "billing").put("metric", "credits").put("label", "Top-up credits").put("remaining", 1250.5).put("currency", "USD").put("showMeter", false))))
                .put(new org.json.JSONObject()
                        .put("provider", "gemini")
                        .put("accountKey", "sha256:gemini-web")
                        .put("source", "web")
                        .put("planLabel", "Pro")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "session").put("label", "5-hour").put("usedPercent", 24))
                                .put(new org.json.JSONObject().put("kind", "weekly").put("label", "Weekly").put("usedPercent", 41))))
                .put(new org.json.JSONObject()
                        .put("provider", "muse")
                        .put("accountKey", "sha256:muse-web")
                        .put("source", "web")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "billing").put("metric", "credits").put("label", "Additional allowance").put("remaining", 15).put("currency", "USD").put("showMeter", false).put("resetDescription", "3B tokens left")))));
        String statsJson = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", periods)
                .put("limits", limits)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "v110-pc").put("updatedAt", nowIso).put("stale", false).put("periods", periods).put("limits", limits)))
                .toString();
        String presentationJson = new org.json.JSONObject()
                .put("hermes", new org.json.JSONObject()
                        .put("labels", new org.json.JSONObject().put("sha256:hermes-main", "ops@nous.example"))
                        .put("order", new org.json.JSONArray().put("sha256:hermes-main")))
                .toString();

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'limitAccountPresentation',data:" + presentationJson + "})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");

        // Overview shows grouped cost ($1,234.50), Hermes & Gemini labels, and Muse additional tokens without raw reset note (#2161, #2105).
        awaitScript("document.body.innerText.includes('$1,234.50') && document.body.innerText.includes('3B Tokens') && !document.body.innerText.includes('3B tokens left')");

        // Limits tab renders Hermes windows & grouped credit balance, Gemini Pro, and single non-duplicated email account name (#2115, #2135, #2165).
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 3 && document.body.innerText.includes('Large models') && document.body.innerText.includes('$1,250.50')");
        assertEquals("true", evaluate("(() => {"
                + " const hermesCard = Array.from(document.querySelectorAll('[data-limit-account]')).find(el => el.innerText.includes('Hermes'));"
                + " const geminiCard = Array.from(document.querySelectorAll('[data-limit-account]')).find(el => el.innerText.includes('Gemini'));"
                + " if (!hermesCard || !geminiCard) return false;"
                + " const emailOccurrences = hermesCard.innerText.split('ops@nous.example').length - 1;"
                + " return emailOccurrences === 1 && hermesCard.innerText.includes('Top-up credits') && geminiCard.innerText.includes('5-hour') && geminiCard.innerText.includes('Weekly');"
                + " })()"));
    }

    @Test public void customPngSubscriptionIconLoadsUnderCspAndInvertsWithAppThemePolarity() throws Exception {
        awaitConnectionPage();
        android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(64, 64, android.graphics.Bitmap.Config.ARGB_8888);
        bmp.eraseColor(android.graphics.Color.BLACK);
        java.io.ByteArrayOutputStream pngBytes = new java.io.ByteArrayOutputStream();
        assertTrue(bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, pngBytes));
        bmp.recycle();
        String dataUrl = "data:image/png;base64," + android.util.Base64.encodeToString(
                pngBytes.toByteArray(), android.util.Base64.NO_WRAP);

        String subsPayload = new org.json.JSONObject()
                .put("subscriptions", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("id", "sub-custom-png")
                        .put("provider", "custom")
                        .put("customName", "Custom Icon Service")
                        .put("customColor", "#06b6d4")
                        .put("customIcon", dataUrl)
                        .put("customIconMonochrome", true)
                        .put("bindingMode", "none")
                        .put("kind", "subscription")
                        .put("planName", "Pro")
                        .put("amountMinor", 2000)
                        .put("currency", "USD")
                        .put("interval", "month")
                        .put("intervalCount", 1)
                        .put("startDate", "2026-06-01")))
                .toString();

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + testStats(false) + "})");
        evaluate("window.receiveNative({type:'subscriptions',data:" + subsPayload + "})");
        evaluate("window.receiveNative({type:'displayPrefs',theme:'obsidian',systemDark:false})");

        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelector('[data-quota=\"subscriptions\"]')");
        evaluate("document.querySelector('[data-quota=\"subscriptions\"]').click()");
        awaitScript("document.body.innerText.includes('Custom Icon Service')");
        awaitScript("(() => { const img = document.querySelector('img[src^=\"data:image/png;base64,\"]'); return Boolean(img && img.complete && img.naturalWidth === 64 && img.naturalHeight === 64); })()");
        // Under obsidian (dark app theme) with OS light mode (systemDark:false), monochrome icon must invert.
        awaitScript("(() => {"
                + " const img = document.querySelector('img[src^=\"data:image/png;base64,\"]');"
                + " return document.documentElement.dataset.colorMode === 'dark'"
                + " && Boolean(img && getComputedStyle(img).filter.includes('invert(1)'));"
                + " })()");
        // Switching to daylight (light app theme) with OS dark mode (systemDark:true) must NOT invert.
        // Keep the native preference in sync in case a configuration event replays it.
        evaluate("window.HubNative.saveDisplayPrefs(JSON.stringify({theme:'daylight'}))");
        evaluate("window.receiveNative({type:'displayPrefs',theme:'daylight',systemDark:true})");
        awaitScript("(() => {"
                + " const img = document.querySelector('img[src^=\"data:image/png;base64,\"]');"
                + " return document.documentElement.dataset.colorMode === 'light'"
                + " && Boolean(img && !getComputedStyle(img).filter.includes('invert'));"
                + " })()");
    }

    @Test public void v01110AdaptsAntigravityBlockedResetMusePresentationAndHttpsPairing() throws Exception {
        awaitConnectionPage();
        // Verify HTTPS reverse-proxy Hub pairing URLs normalize cleanly without requiring allowHttp (#2147).
        ConnectionSpec httpsProxySpec = new ConnectionSpec("https://hub.example.ts.net/", "proxy-secret-token", false);
        assertEquals("https://hub.example.ts.net", httpsProxySpec.url);
        assertEquals("https://hub.example.ts.net/api/stats", httpsProxySpec.endpoint("/api/stats"));

        String nowIso = java.time.Instant.now().toString();
        String fourHoursLater = java.time.Instant.now().plusSeconds(4 * 3600).toString();
        String twentyHoursLater = java.time.Instant.now().plusSeconds(20 * 3600).toString();

        org.json.JSONObject session = new org.json.JSONObject()
                .put("client", "antigravity")
                .put("sessionId", "v111-sess")
                .put("totalTokens", 4800)
                .put("lastUsedAt", nowIso)
                .put("turnEnded", true)
                .put("liveActivity", new org.json.JSONObject().put("state", "idle").put("observedAt", nowIso));
        org.json.JSONObject today = new org.json.JSONObject()
                .put("totalTokens", 4800)
                .put("costUsd", 0.125)
                .put("sessions", new org.json.JSONObject().put("antigravity:v111-sess", session));
        org.json.JSONObject periods = new org.json.JSONObject().put("today", today);

        org.json.JSONObject limits = new org.json.JSONObject().put("providers", new org.json.JSONArray()
                .put(new org.json.JSONObject()
                        .put("provider", "antigravity")
                        .put("accountKey", "sha256:ag-v111")
                        .put("source", "cli")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "session").put("label", "Gemini 5-hour").put("usedPercent", 10))
                                .put(new org.json.JSONObject().put("kind", "weekly").put("label", "Gemini weekly").put("usedPercent", 20))
                                .put(new org.json.JSONObject()
                                        .put("kind", "session")
                                        .put("label", "Claude/GPT 5-hour")
                                        .put("showMeter", false)
                                        .put("resetsAt", fourHoursLater)
                                        .put("resetDescription", "You have hit your weekly limit, the 5-hour limit does not currently apply. Your weekly limit will fully refresh in 20 hours."))
                                .put(new org.json.JSONObject()
                                        .put("kind", "weekly")
                                        .put("label", "Claude/GPT weekly")
                                        .put("usedPercent", 100)
                                        .put("resetsAt", twentyHoursLater))))
                .put(new org.json.JSONObject()
                        .put("provider", "muse")
                        .put("source", "web")
                        .put("sourceDeviceId", "v111-pc")
                        .put("planLabel", "Muse Pro")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray()
                                .put(new org.json.JSONObject().put("kind", "weekly").put("label", "Weekly").put("usedPercent", 12))))
                .put(new org.json.JSONObject()
                        .put("provider", "muse")
                        .put("source", "cli")
                        .put("sourceDeviceId", "v111-pc")
                        .put("status", "notConfigured")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray())));

        org.json.JSONObject statsObj = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", periods)
                .put("limits", limits)
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "v111-pc").put("updatedAt", nowIso).put("stale", false).put("periods", periods).put("limits", limits)));

        // Native widget snapshot excludes the empty unconfigured Muse Code placeholder when Muse Web is live (#2182).
        long nowMs = System.currentTimeMillis();
        org.json.JSONObject widgetSnap = UsageWidgetSnapshot.project(statsObj, nowMs, nowMs);
        assertEquals(2, widgetSnap.getInt("quotaAccounts"));
        assertEquals(2, widgetSnap.getInt("quotaHealthy"));
        assertEquals(1, widgetSnap.getInt("quotaAlerts"));

        evaluate("window.receiveNative({type:'connection',url:'https://hub.example.ts.net'})");
        publishStats(statsObj);

        // Overview shows rounded currency precision ($0.13 for 0.125 USD, #2167).
        awaitScript("document.body.innerText.includes('$0.13')");

        // Limits tab hides the empty unconfigured Muse Code placeholder, shows 'Muse' without 'Muse (Meta)',
        // and renders the blocked Antigravity 5-hour lane as 100% exhausted with its own reset countdown (#2182, #2193).
        evaluate("document.querySelector('[data-page=\"limits\"]').click()");
        awaitScript("document.querySelectorAll('[data-limit-account]').length === 2");
        assertEquals("true", evaluate("(() => {"
                + " const cards = Array.from(document.querySelectorAll('[data-limit-account]'));"
                + " const agCard = cards.find(el => el.innerText.includes('Antigravity'));"
                + " const museCard = cards.find(el => el.innerText.includes('Muse'));"
                + " if (!agCard || !museCard) return false;"
                + " const agText = agCard.innerText;"
                + " const museText = museCard.innerText;"
                + " const hundredMatches = (agText.match(/100%\\s*已用/g) || []).length;"
                + " return hundredMatches === 2"
                + " && !agText.includes('You have hit your weekly limit')"
                + " && museText.includes('Pro')"
                + " && !museText.includes('Muse Code')"
                + " && !museText.includes('Muse (Meta)');"
                + " })()"));
    }

    @Test public void v01140YearlyRecapSoleThirdPartyTitleAndNewClientsRenderInWebView() throws Exception {
        awaitConnectionPage();

        // Verify RecapPrefs native sanitization & persistence (no WebView localStorage dependency).
        android.content.Context ctx = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertTrue(RecapPrefs.save(ctx,
                "{\"seenYear\":\"2026\",\"laterYear\":\"bad\",\"yearNotes\":{\"https://hub.example|all\":{\"2026\":{\"lastDay\":\"2026-12-25\",\"maxConcurrent\":4,\"longestMs\":7200000}},\"__proto__\":{\"2026\":{\"lastDay\":\"2026-12-25\"}}}}"));
        org.json.JSONObject parsedPrefs = RecapPrefs.load(ctx);
        assertEquals("2026", parsedPrefs.getString("seenYear"));
        assertEquals("", parsedPrefs.getString("laterYear"));
        assertTrue(parsedPrefs.getJSONObject("yearNotes").has("https://hub.example|all"));
        assertFalse(parsedPrefs.getJSONObject("yearNotes").has("__proto__"));
        ctx.getSharedPreferences("recap-prefs", 0).edit().clear().commit();

        // Verify all 7 new v0.114.0 shared scripts are served by LocalContentClient and loaded in WebView.
        assertEquals("true", evaluate("Boolean("
                + "window.TokenMonitorVendorPresentation"
                + " && window.TokenMonitorRecapModel"
                + " && window.TokenMonitorRecapFormations"
                + " && window.TokenMonitorRecapEngine"
                + " && window.TokenMonitorRecapStage"
                + " && window.TokenMonitorRecapStory"
                + " && window.TokenMonitorRecapCard"
                + ")"));

        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        java.time.LocalDate today = java.time.LocalDate.now();
        java.time.ZoneId localZone = java.time.ZoneId.systemDefault();
        String nowIso = java.time.Instant.now().toString();
        int[] dayOffsets = new int[] { 0, 1, 2, 5, 11, 23, 41, 68, 97, 134, 172, 211 };
        org.json.JSONArray historyDaily = new org.json.JSONArray();
        org.json.JSONArray previewDaily = new org.json.JSONArray();
        org.json.JSONObject allTimeSessions = new org.json.JSONObject();
        long sumTokens = 0L;
        double sumCost = 0.0;
        for (int i = 0; i < dayOffsets.length; i++) {
            java.time.LocalDate d = today.minusDays(dayOffsets[i]);
            String dayKey = d.toString();
            long dayTokens = 280_000L + (i == 2 ? 950_000L : i * 35_000L);
            double dayCost = Math.round((dayTokens / 100_000.0) * 1.45 * 100.0) / 100.0;
            sumTokens += dayTokens;
            sumCost += dayCost;
            long outputTok = Math.round(dayTokens * 0.18);
            long cacheReadTok = Math.round(dayTokens * 0.56);
            long cacheWriteTok = 12_000L;
            org.json.JSONObject row = new org.json.JSONObject()
                    .put("date", dayKey)
                    .put("tokens", dayTokens)
                    .put("cost", dayCost)
                    .put("unpricedTokens", 0)
                    .put("activeTimeMs", 7_200_000L)
                    .put("outputTokens", outputTok)
                    .put("cacheReadTokens", cacheReadTok)
                    .put("cacheWriteTokens", cacheWriteTok)
                    .put("unclassifiedTokens", 0)
                    .put("tokenComponentsAvailable", true)
                    .put("perClient", new org.json.JSONObject()
                            .put("claude", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.45)).put("cost", dayCost * 0.45))
                            .put("codex", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.25)).put("cost", dayCost * 0.25))
                            .put("raven", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.18)).put("cost", dayCost * 0.18))
                            .put("augment", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.12)).put("cost", dayCost * 0.12)))
                    .put("perModel", new org.json.JSONObject()
                            .put("claude-sonnet-4-5", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.45)).put("cost", dayCost * 0.45))
                            .put("gpt-5.4", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.35)).put("cost", dayCost * 0.35))
                            .put("longcat-flash-chat", new org.json.JSONObject().put("tokens", Math.round(dayTokens * 0.20)).put("cost", dayCost * 0.20)));
            historyDaily.put(row);
            if (i < 10) {
                previewDaily.put(new org.json.JSONObject()
                        .put("date", dayKey)
                        .put("tokens", dayTokens)
                        .put("cost", dayCost));
            }
            for (int s = 0; s < 2; s++) {
                int hour = (s == 0) ? 22 : (i % 2 == 0 ? 22 : 10);
                String startedAt = d.atTime(hour, 15).atZone(localZone).toInstant().toString();
                String sId = "recap-s-" + i + "-" + s;
                allTimeSessions.put("claude:" + sId, new org.json.JSONObject()
                        .put("client", s == 0 ? "claude" : "raven")
                        .put("sessionId", sId)
                        .put("title", "Recap Session " + i + "-" + s)
                        .put("projectLabel", s == 0 ? "token-monitor" : "android-client")
                        .put("latestModel", "claude-sonnet-4-5")
                        .put("totalTokens", Math.round(dayTokens * 0.4))
                        .put("costUsd", Math.round(dayCost * 40.0) / 100.0)
                        .put("startedAt", startedAt)
                        .put("lastUsedAt", startedAt));
            }
        }
        org.json.JSONObject historySummary = new org.json.JSONObject()
                .put("activeDays", dayOffsets.length)
                .put("activeDaysComplete", true)
                .put("totalTokens", sumTokens)
                .put("totalCost", Math.round(sumCost * 100.0) / 100.0)
                .put("timeMetrics", new org.json.JSONObject()
                        .put("maxConcurrentSessions", 5)
                        .put("longestContinuousMs", 14_400_000L));
        String historyBody = new org.json.JSONObject()
                .put("daily", historyDaily)
                .put("dailyTotals", previewDaily)
                .put("monthly", new org.json.JSONArray())
                .put("summary", historySummary)
                .put("deviceHistories", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "v114-pc")
                        .put("displayName", "Studio-Linux")
                        .put("history", new org.json.JSONObject()
                                .put("daily", historyDaily)
                                .put("summary", historySummary))))
                .toString();

        org.json.JSONObject session = new org.json.JSONObject()
                .put("client", "raven")
                .put("sessionId", "rv-1")
                .put("title", "Recap Stage Review")
                .put("projectLabel", "token-monitor")
                .put("latestModel", "claude-sonnet-4-5")
                .put("totalTokens", 120_000)
                .put("costUsd", 1.80)
                .put("lastUsedAt", nowIso);
        org.json.JSONObject todayPeriod = new org.json.JSONObject()
                .put("totalTokens", 200_000)
                .put("costUsd", 3.20)
                .put("clients", new org.json.JSONObject().put("raven", 120_000).put("augment", 80_000))
                .put("clientCosts", new org.json.JSONObject().put("raven", 1.80).put("augment", 1.40))
                .put("sessions", new org.json.JSONObject().put("raven:rv-1", session));
        org.json.JSONObject allTimePeriod = new org.json.JSONObject()
                .put("totalTokens", sumTokens)
                .put("costUsd", Math.round(sumCost * 100.0) / 100.0)
                .put("sessions", allTimeSessions);
        org.json.JSONObject periods = new org.json.JSONObject()
                .put("today", todayPeriod)
                .put("allTime", allTimePeriod);
        org.json.JSONObject limits = new org.json.JSONObject().put("providers", new org.json.JSONArray()
                .put(new org.json.JSONObject()
                        .put("provider", "thirdparty")
                        .put("adapterId", "custom")
                        .put("accountKey", "sha256:tp-sole-custom")
                        .put("accountName", "My Relay Gateway")
                        .put("source", "api")
                        .put("status", "ok")
                        .put("updatedAt", nowIso)
                        .put("windows", new org.json.JSONArray().put(new org.json.JSONObject()
                                .put("kind", "billing").put("metric", "credits").put("label", "Balance")
                                .put("remaining", 88.5).put("currency", "USD").put("showMeter", false)))
                        .put("balance", new org.json.JSONObject().put("amount", 88.5).put("currency", "USD"))));
        org.json.JSONObject statsObj = new org.json.JSONObject()
                .put("historyRevision", "rev-v114-recap")
                .put("subscriptionsUpdatedAt", nowIso)
                .put("periods", periods)
                .put("limits", limits)
                .put("historyPreview", new org.json.JSONObject()
                        .put("daily", previewDaily)
                        .put("summary", new org.json.JSONObject()
                                .put("activeDays", dayOffsets.length)
                                .put("activeDaysComplete", true)))
                .put("devices", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("deviceId", "v114-pc")
                        .put("hostname", "Studio-Linux")
                        .put("updatedAt", nowIso)
                        .put("stale", false)
                        .put("periods", periods)
                        .put("limits", limits)));

        // Verify native widget snapshot recognizes Raven & Augment Code instead of collapsing to Other.
        long nowMs = System.currentTimeMillis();
        org.json.JSONObject widgetSnap = UsageWidgetSnapshot.project(statsObj, nowMs, nowMs);
        assertEquals("Raven", widgetSnap.getJSONArray("topClients").getJSONObject(0).getString("label"));
        assertEquals("Augment Code", widgetSnap.getJSONArray("topClients").getJSONObject(1).getString("label"));

        String subsBody = new org.json.JSONObject()
                .put("updatedAt", nowIso)
                .put("subscriptions", new org.json.JSONArray().put(new org.json.JSONObject()
                        .put("id", "sub-recap-claude")
                        .put("provider", "claude")
                        .put("kind", "subscription")
                        .put("planName", "Claude Pro")
                        .put("amountMinor", 2000)
                        .put("currency", "USD")
                        .put("interval", "month")
                        .put("intervalCount", 1)
                        .put("startDate", today.getYear() + "-01-01")
                        .put("autoRenew", true)))
                .toString();
        String statsBody = statsObj.toString();

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        String body;
                        if (first.contains("/api/history")) {
                            // Deliberate async latency ensures Recap stage stays active after history loads.
                            Thread.sleep(250);
                            body = historyBody;
                        } else if (first.contains("/api/subscriptions")) {
                            body = subsBody;
                        } else {
                            body = statsBody;
                        }
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-v114-recap-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'recap-test-secret', true)");
                awaitScript("document.getElementById('header-recap-button') && document.body.innerText.includes('Raven') && document.body.innerText.includes('Augment Code') && document.body.innerText.includes('My Relay Gateway')");

                // Verify sole third-party Custom profile name replaces generic Third-party APIs without duplicating subtitle (#2215).
                evaluate("document.querySelector('[data-page=\"limits\"]').click()");
                awaitScript("document.querySelectorAll('[data-limit-account]').length === 1 && document.body.innerText.includes('My Relay Gateway')");
                assertEquals("true", evaluate("(() => {"
                        + " const card = document.querySelector('[data-limit-account]');"
                        + " if (!card) return false;"
                        + " const text = card.innerText;"
                        + " return (text.split('My Relay Gateway').length - 1) === 1 && !text.includes('Third-party APIs');"
                        + " })()"));

                // Return to Overview and open Yearly Usage Recap from header button.
                evaluate("document.querySelector('[data-page=\"overview\"]').click()");
                awaitScript("document.getElementById('header-recap-button') && document.getElementById('overview-open-recap')");
                evaluate("document.getElementById('header-recap-button').click()");

                // Wait for authenticated GET /api/history and rendered particle frames on opening chapter.
                awaitScript("(() => {"
                        + " const stage = document.getElementById('recap-stage');"
                        + " const minFrames = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2;"
                        + " return Boolean(stage && document.getElementById('recap-chapter-title') && document.getElementById('recap-start-button') && Number(stage.dataset.frames || 0) >= minFrames);"
                        + " })()");
                assertEquals("true", evaluate("(() => {"
                        + " const stage = document.getElementById('recap-stage');"
                        + " const canvas = stage ? stage.querySelector('canvas.recap-canvas') : null;"
                        + " const minFrames = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2;"
                        + " return Boolean(canvas && canvas.width > 300 && canvas.height > 300 && Number(stage.dataset.frames || 0) >= minFrames);"
                        + " })()"));

                // Start story -> leaves opening chapter, renders new frame & non-empty note, and keeps stage active after a routine stats poll.
                int framesBeforeYear = Integer.parseInt(evaluate("Number(document.getElementById('recap-stage').dataset.frames || 0)"));
                evaluate("document.getElementById('recap-start-button').click()");
                awaitScript("document.getElementById('recap-stage').dataset.chapter !== 'open' && Number(document.getElementById('recap-stage').dataset.frames || 0) > " + framesBeforeYear);
                awaitScript("(() => { const note = document.querySelector('#recap-stage .recap-note'); return Boolean(note && note.textContent && note.textContent.trim().length > 0); })()");
                evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsBody + "})");
                int framesAfterPoll = Integer.parseInt(evaluate("Number(document.getElementById('recap-stage').dataset.frames || 0)"));
                awaitScript("window.matchMedia('(prefers-reduced-motion: reduce)').matches || Number(document.getElementById('recap-stage').dataset.frames || 0) > " + framesAfterPoll);

                // Jump to Clock chapter (confirms stage still draws after stats poll even under reduced motion), test hour slider & Reveal button.
                awaitScript("document.querySelector('[data-recap-chapter=\"clock\"]')");
                evaluate("document.querySelector('[data-recap-chapter=\"clock\"]').click()");
                awaitScript("document.getElementById('recap-stage').dataset.chapter === 'clock' && document.getElementById('recap-clock-reveal') && Number(document.getElementById('recap-stage').dataset.frames || 0) > " + framesAfterPoll);
                evaluate("(() => { const el = document.getElementById('recap-clock-range'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '22'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()");
                awaitScript("document.querySelector('#recap-stage .recap-core strong') && document.querySelector('#recap-stage .recap-core strong').textContent === '22:00'");
                evaluate("document.getElementById('recap-clock-reveal').click()");
                awaitScript("!document.getElementById('recap-clock-reveal')");

                // Jump to Finale chapter, finish tally beat if needed, verify Share Card Studio & non-overlapping eclipse core.
                evaluate("document.querySelector('[data-recap-chapter=\"finale\"]').click()");
                awaitScript("document.getElementById('recap-stage').dataset.chapter === 'finale'");
                evaluate("if (!document.getElementById('recap-save-png') && document.getElementById('recap-next-button')) document.getElementById('recap-next-button').click()");
                awaitScript("document.getElementById('recap-save-png') && document.getElementById('recap-share-png') && document.querySelector('[data-card-ratio=\"1:1\"]')");
                awaitScript("(() => {"
                        + " const core = document.querySelector('#recap-stage .recap-core');"
                        + " const cap = document.querySelector('#recap-stage .tm-recap-caption');"
                        + " if (!core || !cap) return false;"
                        + " const cr = core.getBoundingClientRect();"
                        + " const br = cap.getBoundingClientRect();"
                        + " return cr.width > 0 && cr.bottom <= br.top + 24;"
                        + " })()");
                evaluate("document.querySelector('[data-card-ratio=\"1:1\"]').click()");
                evaluate("document.querySelector('[data-card-tone=\"light\"]').click()");
                awaitScript("(() => { const p = document.querySelector('canvas.recap-preview.is-on'); return Boolean(p && p.width > 0 && p.height > 0); })()");

                // Android Back navigation exits Recap cleanly back to Overview.
                assertEquals("true", evaluate("window.handleBackNavigation()"));
                awaitScript("!document.getElementById('recap-stage') && document.getElementById('page-title').textContent === '用量总览'");

                // Verify strict read-only GET + Bearer auth for /api/history.
                assertTrue(requests.stream().anyMatch(line -> line.startsWith("GET /api/history ")));
                assertTrue(requests.stream().allMatch(line -> line.startsWith("GET ")));
                assertFalse(authorizations.isEmpty());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer recap-test-secret")));
            } finally {
                scenario.close();
                scenario = null;
                server.close();
                responder.join(5000);
            }
        }
    }

    @Test
    public void v0116CrossDeviceDelegatedSubagentGroupsAndNavigatesInWebView() throws Exception {
        awaitConnectionPage();
        String nowIso = java.time.Instant.now().toString();
        org.json.JSONObject parentSession = new org.json.JSONObject()
                .put("client", "claude")
                .put("sessionId", "main-116")
                .put("t3ThreadId", "thread-main-116")
                .put("title", "Primary Orchestrator")
                .put("totalTokens", 2000)
                .put("costUsd", 0.2)
                .put("lastUsedAt", nowIso)
                .put("turnEnded", true)
                .put("models", new org.json.JSONObject().put("claude-sonnet-4-5", 2000));
        org.json.JSONObject helperSession = new org.json.JSONObject()
                .put("client", "codex")
                .put("sessionId", "helper-116")
                .put("t3ThreadId", "thread-helper-116")
                .put("t3ParentThreadId", "thread-main-116")
                .put("title", "Delegated Helper Run")
                .put("totalTokens", 750)
                .put("costUsd", 0.05)
                .put("lastUsedAt", nowIso)
                .put("turnEnded", false)
                .put("models", new org.json.JSONObject().put("gpt-5", 750));

        org.json.JSONObject hostAToday = new org.json.JSONObject()
                .put("totalTokens", 2000)
                .put("costUsd", 0.2)
                .put("clients", new org.json.JSONObject().put("claude", 2000))
                .put("sessions", new org.json.JSONObject().put("claude:main-116", parentSession));
        org.json.JSONObject hostBToday = new org.json.JSONObject()
                .put("totalTokens", 750)
                .put("costUsd", 0.05)
                .put("clients", new org.json.JSONObject().put("codex", 750))
                .put("sessions", new org.json.JSONObject().put("codex:helper-116", helperSession));
        org.json.JSONObject combinedToday = new org.json.JSONObject()
                .put("totalTokens", 2750)
                .put("costUsd", 0.25)
                .put("clients", new org.json.JSONObject().put("claude", 2000).put("codex", 750))
                .put("sessions", new org.json.JSONObject()
                        .put("claude:main-116", parentSession)
                        .put("codex:helper-116", helperSession));
        String statsJson = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", new org.json.JSONObject().put("today", combinedToday))
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("deviceId", "host-a").put("hostname", "Laptop A")
                                .put("updatedAt", nowIso).put("stale", false)
                                .put("periods", new org.json.JSONObject().put("today", hostAToday)))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "host-b").put("hostname", "Helper B")
                                .put("updatedAt", nowIso).put("stale", false)
                                .put("periods", new org.json.JSONObject().put("today", hostBToday))))
                .toString();

        evaluate("window.receiveNative({type:'connection',url:'https://monitor.example.com'})");
        evaluate("window.receiveNative({type:'stats',fetchedAt:Date.now(),data:" + statsJson + "})");
        awaitScript("document.querySelector('[data-page=\"sessions\"]')");
        evaluate("document.querySelector('[data-page=\"sessions\"]').click()");

        // Delegated helper folds under Primary Orchestrator as 1 subagent with combined 2.8K / running state.
        awaitScript("document.querySelector('[data-subagent-count=\"1\"]') && document.body.innerText.includes('Primary Orchestrator')");
        assertEquals("1", evaluate("document.querySelectorAll('[data-session-state]').length"));
        assertEquals("true", evaluate("document.querySelector('[data-session-state=\"running\"]') !== null"));

        // Expand family card and open main session detail.
        evaluate("(() => { const card = document.querySelector('[data-session-state=\"running\"] button'); if (card) card.click(); })()");
        awaitScript("Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('查看主会话详情'))");
        evaluate("Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('查看主会话详情')).click()");

        // Parent detail lists delegated helper child; tapping it opens helper detail showing 父 T3 会话 ID & parent link.
        awaitScript("Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('Delegated Helper Run'))");
        evaluate("Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Delegated Helper Run')).click()");
        awaitScript("document.body.innerText.includes('父 T3 会话 ID') && document.body.innerText.includes('thread-main-116')");
        assertEquals("true", evaluate("Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('父 T3 会话 thread-main-116'))"));
        evaluate("Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('父 T3 会话 thread-main-116')).click()");
        awaitScript("document.body.innerText.includes('Primary Orchestrator') && document.body.innerText.includes('thread-main-116')");
    }

    @Test
    public void v0117SystemMonitorReadOnlyEndpointAndDegradationInWebView() throws Exception {
        awaitConnectionPage();
        // Verify shared system/readings.js loaded cleanly through LocalContentClient offline allowlist.
        assertEquals("true", evaluate("typeof window.TokenMonitorSystemReadings === 'object' && typeof window.TokenMonitorSystemReadings.reading === 'function'"));

        List<String> requests = Collections.synchronizedList(new ArrayList<>());
        List<String> authorizations = Collections.synchronizedList(new ArrayList<>());
        java.util.concurrent.atomic.AtomicInteger systemStatusCode = new java.util.concurrent.atomic.AtomicInteger(200);
        String nowIso = java.time.Instant.now().toString();
        long giB = 1024L * 1024L * 1024L;

        org.json.JSONObject session = new org.json.JSONObject()
                .put("client", "claude")
                .put("sessionId", "sys-main-1")
                .put("title", "System monitor check")
                .put("latestModel", "claude-opus-4-1")
                .put("totalTokens", 1200)
                .put("costUsd", 0.12)
                .put("lastUsedAt", nowIso)
                .put("turnEnded", false)
                .put("liveActivity", new org.json.JSONObject().put("state", "running").put("observedAt", nowIso))
                .put("models", new org.json.JSONObject().put("claude-opus-4-1", 1200));
        org.json.JSONObject today = new org.json.JSONObject()
                .put("totalTokens", 1200)
                .put("costUsd", 0.12)
                .put("clients", new org.json.JSONObject().put("claude", 1200))
                .put("sessions", new org.json.JSONObject().put("claude:sys-main-1", session));
        String statsBody = new org.json.JSONObject()
                .put("subscriptionsUpdatedAt", "")
                .put("periods", new org.json.JSONObject().put("today", today))
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("deviceId", "mac-1").put("hostname", "MacBook-M4")
                                .put("deviceKind", "laptop").put("osName", "macOS").put("osVersion", "15.2")
                                .put("updatedAt", nowIso).put("stale", false)
                                .put("periods", new org.json.JSONObject().put("today", today)))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "linux-1").put("hostname", "Linux-Box")
                                .put("deviceKind", "linux").put("osName", "Ubuntu").put("osVersion", "24.04")
                                .put("updatedAt", nowIso).put("stale", false)
                                .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject().put("totalTokens", 0))))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "idle-1").put("hostname", "Idle-Node")
                                .put("deviceKind", "desktop")
                                .put("updatedAt", nowIso).put("stale", false)
                                .put("periods", new org.json.JSONObject().put("today", new org.json.JSONObject().put("totalTokens", 0)))))
                .toString();
        String subsBody = new org.json.JSONObject()
                .put("updatedAt", nowIso)
                .put("subscriptions", new org.json.JSONArray())
                .toString();
        String systemBody = new org.json.JSONObject()
                .put("devices", new org.json.JSONArray()
                        .put(new org.json.JSONObject()
                                .put("deviceId", "mac-1").put("cpu", 28).put("ram", 24L * giB)
                                .put("gpu", 14).put("rx", 1_500_000).put("tx", 400_000)
                                .put("read", 8_000_000).put("write", 2_000_000)
                                .put("total", 64L * giB).put("ageMs", 2000))
                        .put(new org.json.JSONObject()
                                .put("deviceId", "linux-1").put("cpu", 82).put("ram", 96L * giB)
                                .put("gpu", 65).put("rx", 6_200_000).put("tx", 1_100_000)
                                .put("read", 32_000_000).put("write", 9_000_000)
                                .put("total", 128L * giB).put("ageMs", 3000)))
                .toString();

        try (ServerSocket server = new ServerSocket(0, 10, InetAddress.getByName("127.0.0.1"))) {
            Thread responder = new Thread(() -> {
                while (!server.isClosed()) {
                    try (Socket socket = server.accept()) {
                        socket.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                        String first = reader.readLine();
                        if (first == null) continue;
                        requests.add(first);
                        String header;
                        while ((header = reader.readLine()) != null && !header.isEmpty()) {
                            if (header.startsWith("Authorization: ")) authorizations.add(header);
                        }
                        int code = 200;
                        String body;
                        if (first.contains("/api/system")) {
                            code = systemStatusCode.get();
                            body = code == 200 ? systemBody : "{\"error\":\"not_found\"}";
                        } else if (first.contains("/api/subscriptions")) {
                            body = subsBody;
                        } else {
                            body = statsBody;
                        }
                        String reason = code == 200 ? "OK" : "Not Found";
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        socket.getOutputStream().write(("HTTP/1.1 " + code + " " + reason
                                + "\r\nContent-Type: application/json\r\nContent-Length: "
                                + payload.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().write(payload);
                    } catch (java.net.SocketException ignored) {
                    } catch (Exception error) {
                        if (!server.isClosed()) throw new RuntimeException(error);
                    }
                }
            }, "test-v117-system-hub");
            responder.setDaemon(true);
            responder.start();
            try {
                evaluate("window.HubNative.connect('http://127.0.0.1:" + server.getLocalPort() + "', 'system-test-secret', true)");
                awaitScript("document.getElementById('device-picker-trigger') && document.querySelector('#device-picker-trigger [data-fleet-icon=\"true\"]')");

                // Demand-driven: /api/system must not be requested while viewing Overview.
                assertFalse("Unexpected /api/system poll outside System Monitor view",
                        requests.stream().anyMatch(line -> line.contains("/api/system")));

                // Open Devices -> System Monitor tab (exactly one #devices-tabs control in DOM).
                evaluate("document.querySelector('[data-page=\"devices\"]').click()");
                awaitScript("document.querySelectorAll('#devices-tabs').length === 1 && document.querySelector('[data-devices-tab=\"system\"]')");
                evaluate("document.querySelector('[data-devices-tab=\"system\"]').click()");

                // Wait for authenticated GET /api/system and Fleet rendering.
                awaitScript("document.querySelectorAll('#devices-tabs').length === 1 && document.querySelector('[data-system-monitor-view=\"fleet\"]') && document.querySelector('[data-system-device-card=\"mac-1\"]') && document.body.innerText.includes('28%') && document.body.innerText.includes('82%')");
                assertEquals("true", evaluate("document.body.innerText.includes('Idle-Node') && document.body.innerText.includes('暂未上报')"));

                // Default stable order keeps mac-1 before linux-1; sorting by CPU puts linux-1 (82%) first.
                assertEquals("true", evaluate("Array.from(document.querySelectorAll('[data-system-device-card]')).map(e => e.dataset.systemDeviceCard)[0] === 'mac-1'"));
                evaluate("document.querySelector('[data-system-sort=\"cpu\"]').click()");
                awaitScript("Array.from(document.querySelectorAll('[data-system-device-card]')).map(e => e.dataset.systemDeviceCard)[0] === 'linux-1'");

                // Pause freezes readings, toggles aria-pressed, and disables sort controls (#2435).
                evaluate("document.querySelector('[data-system-pause=\"true\"]').click()");
                awaitScript("document.querySelector('[data-system-pause=\"true\"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-system-sort=\"ram\"]').disabled === true");

                // Drill into linux-1 in-place detail view, switch metric, and return via Android Back.
                evaluate("document.querySelector('[data-system-open-device=\"linux-1\"]').click()");
                awaitScript("document.querySelector('[data-system-device-detail=\"linux-1\"]') && document.querySelector('[data-system-metric=\"ram\"]')");
                evaluate("document.querySelector('[data-system-metric=\"ram\"]').click()");
                awaitScript("document.querySelector('[data-system-metric=\"ram\"]').getAttribute('aria-pressed') === 'true' && document.body.innerText.includes('可用')");
                assertEquals("true", evaluate("window.handleBackNavigation()"));
                awaitScript("document.querySelector('[data-system-monitor-view=\"fleet\"]')");

                // Resume and verify graceful 404 degradation on older Hub without breaking /api/stats.
                systemStatusCode.set(404);
                evaluate("document.querySelector('[data-system-pause=\"true\"]').click()");
                awaitScript("document.querySelector('[data-system-monitor-view=\"error\"]') && document.body.innerText.includes('Hub 暂不支持系统监控')");
                evaluate("document.querySelector('[data-devices-tab=\"nodes\"]').click()");
                awaitScript("document.body.innerText.includes('MacBook-M4')");

                // Strictly read-only GET + Bearer auth across all requests (never PUT).
                assertTrue(requests.stream().anyMatch(line -> line.startsWith("GET /api/system ")));
                assertTrue(requests.stream().allMatch(line -> line.startsWith("GET ")));
                assertFalse(authorizations.isEmpty());
                assertTrue(authorizations.stream().allMatch(value -> value.equals("Authorization: Bearer system-test-secret")));
            } finally {
                scenario.close();
                scenario = null;
                server.close();
                responder.join(5000);
            }
        }
    }

    private static String sha256HexText(String value) throws Exception {
        byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder(64);
        for (byte b : digest) {
            hex.append(String.format(java.util.Locale.ROOT, "%02x", b & 0xff));
        }
        return hex.toString();
    }

    private static String testStats(boolean completed) throws Exception {
        String now = java.time.Instant.now().toString();
        org.json.JSONObject session = new org.json.JSONObject()
                .put("client", "codex").put("sessionId", "test").put("totalTokens", 1234)
                .put("lastUsedAt", now).put("turnEnded", completed)
                .put("liveActivity", new org.json.JSONObject().put("state", completed ? "idle" : "running").put("observedAt", now));
        org.json.JSONObject today = new org.json.JSONObject().put("totalTokens", 1234).put("costUsd", 1.25)
                .put("sessions", new org.json.JSONObject().put("codex:test", session));
        org.json.JSONObject periods = new org.json.JSONObject().put("today", today);
        org.json.JSONObject device = new org.json.JSONObject().put("deviceId", "test-pc")
                .put("updatedAt", now).put("stale", false).put("periods", periods);
        return new org.json.JSONObject().put("devices", new org.json.JSONArray().put(device))
                .put("periods", periods).put("subscriptionsUpdatedAt", "")
                .put("historyPreview", new org.json.JSONObject().put("daily", new org.json.JSONArray().put(
                        new org.json.JSONObject().put("date", now.substring(0, 10)).put("tokens", 1234).put("cost", 1.25))))
                .toString();
    }
}
