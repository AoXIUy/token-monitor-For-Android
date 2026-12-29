package com.tokenmonitor.android;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.text.Layout;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.ArrayList;
import java.util.List;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public final class UsageWidgetTest {
    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private static JSONObject stats() throws Exception {
        JSONObject today = new JSONObject().put("totalTokens", 2_840_000).put("costUsd", 12.46)
                .put("cacheReadTokens", 2_340_160).put("unpricedTokens", 0)
                .put("capabilities", new JSONObject().put("tokenComponents", true))
                .put("sessions", new JSONObject().put("private", new JSONObject().put("title", "Never persist this")));
        return new JSONObject().put("periods", new JSONObject().put("today", today))
                .put("devices", new JSONArray().put(new JSONObject().put("stale", false))
                        .put(new JSONObject().put("stale", false)).put(new JSONObject().put("stale", true)));
    }

    @After public void clear() { new ConnectionStore(context).clear(); }

    @Test public void projectionPreservesUnknownReadingsAndOnlyStoresBoundedSummary() throws Exception {
        JSONObject source = stats();
        JSONObject summary = UsageWidgetSnapshot.project(source, 1234, 1200);
        assertEquals("2.8M", summary.getString("tokens"));
        assertEquals("$12.46", summary.getString("cost"));
        assertEquals("82.4%", summary.getString("cache"));
        assertEquals("2 / 3", summary.getString("devices"));
        assertFalse(summary.toString().contains("Never persist this"));
        JSONObject today = source.getJSONObject("periods").getJSONObject("today");
        today.remove("capabilities");
        today.put("costUsd", JSONObject.NULL);
        summary = UsageWidgetSnapshot.project(source, 1234, 1200);
        assertEquals("—", summary.getString("cost"));
        assertEquals("—", summary.getString("cache"));
        today.put("costUsd", 0).put("unpricedTokens", 1);
        summary = UsageWidgetSnapshot.project(source, 1234, 1200);
        assertEquals("$0.00", summary.getString("cost"));
        assertTrue(summary.getBoolean("partialCost"));
        assertEquals("1M", UsageWidgetSnapshot.compact(999_999));
        assertEquals("1B", UsageWidgetSnapshot.compact(999_999_999));
        today.put("totalTokens", "invalid");
        try {
            UsageWidgetSnapshot.project(source, 1234, 1200);
            fail("Invalid stats must not replace the previous snapshot");
        } catch (IllegalArgumentException expected) { /* retain last good data */ }
    }

    @Test public void lateResultsCannotCrossReconnectOrOverwriteNewerReads() throws Exception {
        ConnectionStore store = new ConnectionStore(context);
        ConnectionSpec spec = new ConnectionSpec("https://widget.example.com", "private-secret", false);
        store.save(spec);
        String first = store.binding();
        assertTrue(UsageWidgetStore.publish(context, first, stats(), 200, 100));
        UsageWidgetStore.failed(context, first, 50, true);
        assertFalse(UsageWidgetStore.read(context).optBoolean("failed"));
        assertFalse(UsageWidgetStore.publish(context, first, stats(), 300, 50));
        UsageWidgetStore.failed(context, first, 250, false);
        assertEquals(200, UsageWidgetStore.read(context).getLong("fetchedAt"));
        assertTrue(UsageWidgetStore.read(context).getBoolean("failed"));
        assertEquals(250, UsageWidgetStore.read(context).getLong("startedAt"));
        UsageWidgetStore.failed(context, first, 300, true);
        UsageWidgetStore.failed(context, first, 275, false);
        assertFalse("An older success must not clear a newer authentication failure",
                UsageWidgetStore.publish(context, first, stats(), 400, 200));
        assertTrue(UsageWidgetStore.read(context).getBoolean("authentication"));
        assertEquals(200, UsageWidgetStore.read(context).getLong("fetchedAt"));
        assertTrue(UsageWidgetStore.publish(context, first, stats(), 450, 350));
        assertFalse(UsageWidgetStore.read(context).optBoolean("failed"));
        assertFalse(UsageWidgetStore.read(context).optBoolean("authentication"));
        store.save(spec);
        assertNotEquals(first, store.binding());
        assertEquals(0, UsageWidgetStore.read(context).length());
        assertFalse(UsageWidgetStore.publish(context, first, stats(), 400, 350));
        UsageWidgetStore.failed(context, first, 500, true);
        assertEquals(0, UsageWidgetStore.read(context).length());
        assertTrue(UsageWidgetStore.publish(context, store.binding(), stats(), 600, 550));
        store.clear();
        assertEquals(0, UsageWidgetStore.read(context).length());
        assertFalse(UsageWidgetStore.publish(context, first, stats(), 700, 650));
    }

    @Test public void failedFirstReadRejectsAnOlderSuccessWithoutInventingData() throws Exception {
        ConnectionStore store = new ConnectionStore(context);
        store.save(new ConnectionSpec("https://widget.example.com", "test-secret", false));
        String binding = store.binding();
        UsageWidgetStore.failed(context, binding, 300, true);
        assertEquals(0, UsageWidgetStore.read(context).optLong("fetchedAt"));
        assertFalse(UsageWidgetStore.publish(context, binding, stats(), 400, 200));
        assertTrue(UsageWidgetStore.read(context).optBoolean("authentication"));
        assertTrue(UsageWidgetStore.publish(context, binding, stats(), 500, 450));
    }

    @Test public void sparseCalendarHistoryUsesLocalSnapshotDateAndDoesNotDoubleCountDays() throws Exception {
        JSONObject source = stats().put("historyPreview", new JSONObject().put("daily", new JSONArray()
                .put(new JSONObject().put("date", "2026-10-01").put("tokens", 100))
                .put(new JSONObject().put("date", "2026-10-15").put("tokens", 200))
                .put(new JSONObject().put("date", "2026-11-02").put("tokens", 10))
                .put(new JSONObject().put("date", "2026-11-04").put("tokens", 5))
                .put(new JSONObject().put("date", "2026-11-04").put("tokens", 4))
                .put(new JSONObject().put("date", "2026-11-05").put("tokens", 900))
                .put(new JSONObject().put("date", "2026-11-31").put("tokens", 1000))));
        long fetchedAt = java.time.LocalDate.of(2026, 11, 4).atStartOfDay(java.time.ZoneId.systemDefault())
                .plusMinutes(5).toInstant().toEpochMilli();
        JSONObject summary = UsageWidgetSnapshot.project(source, fetchedAt, fetchedAt - 100);
        assertEquals("15", summary.getString("sevenDayTokens"));
        assertEquals("10", summary.getString("peakDayTokens"));
        assertEquals("10", summary.getString("sevenDayPeakTokens"));
        assertEquals("8", summary.getString("sevenDayAvgTokens"));
        assertEquals(2, summary.getInt("sevenDayDays"));
        JSONArray bars = summary.getJSONArray("sevenDayBars");
        assertEquals(7, bars.length());
        assertFalse(bars.getJSONObject(0).getBoolean("recorded"));
        assertEquals(100, bars.getJSONObject(4).getInt("heightPct"));
        assertTrue(bars.getJSONObject(6).getBoolean("isToday"));
        assertEquals("今", bars.getJSONObject(6).getString("dayLabel"));
        assertEquals(50, bars.getJSONObject(6).getInt("heightPct"));

        ConnectionStore store = new ConnectionStore(context);
        store.save(new ConnectionSpec("https://widget.example.com", "test-secret", false));
        assertTrue(UsageWidgetStore.publish(context, store.binding(), source, fetchedAt, fetchedAt - 100));
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            View periodsCard = UsageWidgetProvider.views(context, WidgetLayoutPolicy.Kind.PERIODS, 280, 250)
                    .apply(context, new FrameLayout(context));
            assertEquals("7日小计", ((TextView) periodsCard.findViewById(R.id.widget_seven_day_label)).getText().toString());
            assertTrue(periodsCard.findViewById(R.id.widget_seven_day_tokens).getContentDescription().toString().contains("2天读数"));

            View trendCard = UsageWidgetProvider.views(context, WidgetLayoutPolicy.Kind.TREND, 260, 160)
                    .apply(context, new FrameLayout(context));
            assertEquals("7日小计", ((TextView) trendCard.findViewById(R.id.widget_seven_day_label)).getText().toString());
            assertEquals("15", ((TextView) trendCard.findViewById(R.id.widget_seven_day_tokens)).getText().toString());
            assertEquals(100, ((ProgressBar) trendCard.findViewById(R.id.widget_trend_bar_4)).getProgress());
            assertEquals(50, ((ProgressBar) trendCard.findViewById(R.id.widget_trend_bar_6)).getProgress());
        });
        JSONObject legacy = UsageWidgetStore.read(context);
        legacy.remove("sevenDayDays");
        legacy.remove("sevenDayBars");
        context.getSharedPreferences("usage-widget", 0).edit().putString("snapshot", legacy.toString()).commit();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            View card = UsageWidgetProvider.views(context, WidgetLayoutPolicy.Kind.PERIODS, 280, 250)
                    .apply(context, new FrameLayout(context));
            assertEquals("—", ((TextView) card.findViewById(R.id.widget_seven_day_tokens)).getText().toString());
            assertEquals("—", ((TextView) card.findViewById(R.id.widget_peak_tokens)).getText().toString());
            assertEquals("2.8M", ((TextView) card.findViewById(R.id.widget_tokens)).getText().toString());

            View legacyTrend = UsageWidgetProvider.views(context, WidgetLayoutPolicy.Kind.TREND, 260, 160)
                    .apply(context, new FrameLayout(context));
            assertEquals("—", ((TextView) legacyTrend.findViewById(R.id.widget_seven_day_tokens)).getText().toString());
            assertEquals(0, ((ProgressBar) legacyTrend.findViewById(R.id.widget_trend_bar_6)).getProgress());
        });
    }

    @Test public void walletQuotaAlertsMatchBalanceDisplayAndRespectHiddenOrUnknownReadings() throws Exception {
        JSONObject window = new JSONObject().put("kind", "credits").put("metric", "credits").put("remaining", 0);
        JSONObject balance = new JSONObject().put("amount", 30).put("monthSpend", 10);
        JSONObject provider = new JSONObject().put("provider", "openrouter").put("status", "ok")
                .put("accountEmail", "never-persist@example.com").put("balance", balance)
                .put("windows", new JSONArray().put(window));
        JSONObject source = stats().put("limits", new JSONObject().put("providers", new JSONArray().put(provider)));
        JSONObject summary = UsageWidgetSnapshot.project(source, 5000, 4900);
        assertEquals(1, summary.getInt("quotaAlerts"));
        assertEquals(100, summary.getJSONArray("quotas").getJSONObject(0).getInt("percent"));
        assertFalse(summary.toString().contains("never-persist@example.com"));
        ConnectionStore store = new ConnectionStore(context);
        store.save(new ConnectionSpec("https://widget.example.com", "test-secret", false));
        UsageWidgetStore.publish(context, store.binding(), source, 5000, 4900);
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            View card = UsageWidgetProvider.views(context, WidgetLayoutPolicy.Kind.QUOTA, 150, 130)
                    .apply(context, new FrameLayout(context));
            assertEquals("1 项需关注", ((TextView) card.findViewById(R.id.widget_quota_headline)).getText().toString());
            assertEquals(View.VISIBLE, card.findViewById(R.id.widget_quota_1_bar_danger).getVisibility());
            assertEquals(View.GONE, card.findViewById(R.id.widget_quota_1_bar_warn).getVisibility());
            assertEquals(View.GONE, card.findViewById(R.id.widget_quota_1_bar).getVisibility());
        });
        window.remove("remaining");
        summary = UsageWidgetSnapshot.project(source, 5000, 4900);
        assertEquals(25, summary.getJSONArray("quotas").getJSONObject(0).getInt("percent"));
        window.put("showMeter", false);
        assertEquals(0, UsageWidgetSnapshot.project(source, 5000, 4900).getJSONArray("quotas").length());
        window.remove("showMeter");
        balance.remove("amount");
        assertEquals(0, UsageWidgetSnapshot.project(source, 5000, 4900).getJSONArray("quotas").length());
        balance.put("amount", 0);
        assertEquals(1, UsageWidgetSnapshot.project(source, 5000, 4900).getInt("quotaAlerts"));
        window.put("metric", "spend").put("usedPercent", 100);
        assertEquals(0, UsageWidgetSnapshot.project(source, 5000, 4900).getJSONArray("quotas").length());
    }

    @Test public void nativeRemoteViewsInflateAtMinimumAndExpandedSizes() throws Exception {
        ConnectionStore store = new ConnectionStore(context);
        store.save(new ConnectionSpec("https://widget.example.com", "test-secret", false));
        UsageWidgetStore.publish(context, store.binding(), stats(), System.currentTimeMillis(), 1);
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            for (int[] size : new int[][] {{250, 180}, {320, 180}, {420, 240}}) {
                View card = UsageWidgetProvider.views(context).apply(context, new FrameLayout(context));
                float density = context.getResources().getDisplayMetrics().density;
                card.measure(View.MeasureSpec.makeMeasureSpec(Math.round(size[0] * density), View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(Math.round(size[1] * density), View.MeasureSpec.EXACTLY));
                card.layout(0, 0, card.getMeasuredWidth(), card.getMeasuredHeight());
                TextView tokens = card.findViewById(R.id.widget_tokens);
                TextView footer = card.findViewById(R.id.widget_updated);
                assertEquals("2.8M", tokens.getText().toString());
                assertTrue(footer.getText().toString().contains("上次读取"));
                assertTrue("Footer must fit at " + size[0], footer.getBottom() <= card.getHeight() - card.getPaddingBottom());
                assertTrue("Primary total must remain visible", tokens.getHeight() > 0);
            }
            Configuration configuration = new Configuration(context.getResources().getConfiguration());
            configuration.fontScale = 1.3f;
            Context scaled = context.createConfigurationContext(configuration);
            View card = UsageWidgetProvider.views(scaled).apply(scaled, new FrameLayout(scaled));
            float density = scaled.getResources().getDisplayMetrics().density;
            card.measure(View.MeasureSpec.makeMeasureSpec(Math.round(320 * density), View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(Math.round(240 * density), View.MeasureSpec.EXACTLY));
            card.layout(0, 0, card.getMeasuredWidth(), card.getMeasuredHeight());
            assertTrue(card.findViewById(R.id.widget_updated).getBottom() <= card.getHeight() - card.getPaddingBottom());
        });
    }

    @Test public void multiPeriodQuotaTrendAndToolsProjectionDropsSensitiveFieldsAndInflatesAllVarieties() throws Exception {
        JSONObject source = stats();
        JSONObject today = source.getJSONObject("periods").getJSONObject("today");
        today.put("inputTokens", 380_000).put("outputTokens", 120_000)
                .put("clients", new JSONObject()
                        .put("claude", 1_500_000)
                        .put("codex", 840_000)
                        .put("cursor", 400_000)
                        .put("secret-corp-tool", 100_000));
        source.getJSONObject("periods")
                .put("month", new JSONObject().put("totalTokens", 48_200_000).put("costUsd", 164.20).put("unpricedTokens", 0))
                .put("allTime", new JSONObject().put("totalTokens", 215_000_000).put("costUsd", 912.50));
        source.put("devices", new JSONArray()
                .put(new JSONObject().put("deviceId", "dev-secret-99").put("hostname", "secret-macbook").put("stale", false))
                .put(new JSONObject().put("deviceId", "dev-2").put("hostname", "workstation").put("stale", true)));
        source.put("historyPreview", new JSONObject().put("daily", new JSONArray()
                .put(new JSONObject().put("date", "2026-11-01").put("tokens", 1_600_000))
                .put(new JSONObject().put("date", "2026-11-02").put("tokens", 3_400_000))
                .put(new JSONObject().put("date", "2026-11-03").put("tokens", 2_000_000))));
        source.put("limits", new JSONObject().put("providers", new JSONArray()
                .put(new JSONObject().put("provider", "claude").put("status", "ok").put("stale", false)
                        .put("accountEmail", "private@example.com").put("accountName", "Private Team")
                        .put("windows", new JSONArray().put(new JSONObject()
                                .put("kind", "session").put("usedPercent", 88.0).put("resetLabel", "secret-reset-note"))))
                .put(new JSONObject().put("provider", "codex").put("status", "ok").put("stale", false)
                        .put("windows", new JSONArray().put(new JSONObject()
                                .put("kind", "weekly").put("remainingPercent", 38.0))))));

        long fetchedAt = java.time.LocalDate.of(2026, 11, 4).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli();
        JSONObject summary = UsageWidgetSnapshot.project(source, fetchedAt, fetchedAt - 100);
        String raw = summary.toString();
        assertFalse(raw.contains("secret-macbook"));
        assertFalse(raw.contains("dev-secret-99"));
        assertFalse(raw.contains("private@example.com"));
        assertFalse(raw.contains("Private Team"));
        assertFalse(raw.contains("secret-reset-note"));
        assertFalse(raw.contains("secret-corp-tool"));

        assertEquals("48.2M", summary.getString("monthTokens"));
        assertEquals("$164.20", summary.getString("monthCost"));
        assertEquals("215M", summary.getString("allTimeTokens"));
        assertEquals("$912.50", summary.getString("allTimeCost"));
        assertEquals("380K", summary.getString("inputTokens"));
        assertEquals("120K", summary.getString("outputTokens"));
        assertEquals("7M", summary.getString("sevenDayTokens"));
        assertEquals("3.4M", summary.getString("peakDayTokens"));
        assertEquals("3.4M", summary.getString("sevenDayPeakTokens"));
        assertEquals("2.3M", summary.getString("sevenDayAvgTokens"));
        assertEquals(4, summary.getInt("activeToolsCount"));
        assertEquals(4, summary.getJSONArray("topClients").length());
        assertEquals("其他", summary.getJSONArray("topClients").getJSONObject(3).getString("label"));
        assertEquals(2, summary.getInt("quotaAccounts"));
        assertEquals(2, summary.getInt("quotaHealthy"));
        assertEquals(1, summary.getInt("quotaAlerts"));
        assertEquals("Claude · 会话", summary.getJSONArray("quotas").getJSONObject(0).getString("label"));
        assertTrue(summary.getJSONArray("quotas").getJSONObject(0).getBoolean("warn"));

        ConnectionStore store = new ConnectionStore(context);
        store.save(new ConnectionSpec("https://widget.example.com", "test-secret", false));
        assertTrue(UsageWidgetStore.publish(context, store.binding(), source, fetchedAt, 10));

        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            float density = context.getResources().getDisplayMetrics().density;
            Object[][] cases = new Object[][] {
                    {WidgetLayoutPolicy.Kind.COMPACT, 115, 60, R.id.widget_tokens, "2.8M"},
                    {WidgetLayoutPolicy.Kind.COMPACT, 150, 130, R.id.widget_month_tokens, "48.2M"},
                    {WidgetLayoutPolicy.Kind.TODAY, 150, 130, R.id.widget_tokens, "2.8M"},
                    {WidgetLayoutPolicy.Kind.TODAY, 280, 260, R.id.widget_tools_summary, "Claude 1.5M"},
                    {WidgetLayoutPolicy.Kind.PERIODS, 260, 160, R.id.widget_all_tokens, "215M"},
                    {WidgetLayoutPolicy.Kind.PERIODS, 280, 250, R.id.widget_seven_day_tokens, "7M"},
                    {WidgetLayoutPolicy.Kind.QUOTA, 150, 130, R.id.widget_quota_headline, "1 项需关注"},
                    {WidgetLayoutPolicy.Kind.QUOTA, 260, 175, R.id.widget_quota_1_label, "Claude · 会话"},
                    {WidgetLayoutPolicy.Kind.QUOTA, 280, 250, R.id.widget_quota_1_label, "Claude · 会话"},
                    {WidgetLayoutPolicy.Kind.TREND, 150, 130, R.id.widget_seven_day_tokens, "7M"},
                    {WidgetLayoutPolicy.Kind.TREND, 250, 140, R.id.widget_seven_day_avg, "日均 2.3M"},
                    {WidgetLayoutPolicy.Kind.TREND, 280, 250, R.id.widget_seven_day_peak, "3.4M"},
                    {WidgetLayoutPolicy.Kind.TOOLS, 150, 130, R.id.widget_tool_1_label, "Claude"},
                    {WidgetLayoutPolicy.Kind.TOOLS, 250, 160, R.id.widget_tool_3_label, "Cursor"},
                    {WidgetLayoutPolicy.Kind.TOOLS, 280, 250, R.id.widget_tool_4_label, "其他"}
            };
            for (Object[] c : cases) {
                WidgetLayoutPolicy.Kind kind = (WidgetLayoutPolicy.Kind) c[0];
                int w = (Integer) c[1];
                int h = (Integer) c[2];
                int viewId = (Integer) c[3];
                String expected = (String) c[4];
                View card = UsageWidgetProvider.views(context, kind, w, h).apply(context, new FrameLayout(context));
                card.measure(View.MeasureSpec.makeMeasureSpec(Math.round(w * density), View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(Math.round(h * density), View.MeasureSpec.EXACTLY));
                card.layout(0, 0, card.getMeasuredWidth(), card.getMeasuredHeight());
                TextView target = card.findViewById(viewId);
                assertNotNull("Expected view in " + kind + " " + w + "x" + h, target);
                assertTrue("Unexpected text in " + kind + ": " + target.getText(), target.getText().toString().contains(expected));
                TextView footer = card.findViewById(R.id.widget_updated);
                if (footer != null) {
                    assertTrue("Footer clipped in " + kind + " " + w + "x" + h,
                            footer.getBottom() <= card.getHeight() - card.getPaddingBottom());
                }
            }
        });
    }

    @Test public void qoderAndQoderCnMergeOrSeparateBasedOnDisplayPreference() throws Exception {
        JSONObject source = stats();
        source.getJSONObject("periods").getJSONObject("today").put("clients", new JSONObject()
                .put("qoder", 120_000)
                .put("qodercn", 80_000)
                .put("claude", 50_000));

        JSONObject merged = UsageWidgetSnapshot.project(source, 2000L, 1900L, false);
        JSONArray mergedTop = merged.getJSONArray("topClients");
        assertEquals(2, mergedTop.length());
        assertEquals("Qoder", mergedTop.getJSONObject(0).getString("label"));
        assertEquals("200K", mergedTop.getJSONObject(0).getString("tokens"));
        assertEquals("Claude", mergedTop.getJSONObject(1).getString("label"));

        JSONObject separate = UsageWidgetSnapshot.project(source, 2000L, 1900L, true);
        JSONArray separateTop = separate.getJSONArray("topClients");
        assertEquals(3, separateTop.length());
        assertEquals("Qoder", separateTop.getJSONObject(0).getString("label"));
        assertEquals("120K", separateTop.getJSONObject(0).getString("tokens"));
        assertEquals("Qoder CN", separateTop.getJSONObject(1).getString("label"));
        assertEquals("80K", separateTop.getJSONObject(1).getString("tokens"));
        assertEquals("Claude", separateTop.getJSONObject(2).getString("label"));

        source.getJSONObject("periods").getJSONObject("today").put("clients", new JSONObject()
                .put("openclaw", 150_000)
                .put("codex", 50_000));
        JSONObject openclawSummary = UsageWidgetSnapshot.project(source, 2000L, 1900L, false);
        JSONArray openclawTop = openclawSummary.getJSONArray("topClients");
        assertEquals("OpenClaw", openclawTop.getJSONObject(0).getString("label"));
        assertEquals("150K", openclawTop.getJSONObject(0).getString("tokens"));

        JSONObject alibabaSource = stats().put("limits", new JSONObject().put("providers", new JSONArray()
                .put(new JSONObject().put("provider", "alibaba").put("region", "cn-personal").put("status", "ok")
                        .put("windows", new JSONArray().put(new JSONObject().put("kind", "session").put("usedPercent", 64.0))))));
        JSONObject alibabaSummary = UsageWidgetSnapshot.project(alibabaSource, 2000L, 1900L, false);
        assertEquals("Alibaba Cloud · 会话", alibabaSummary.getJSONArray("quotas").getJSONObject(0).getString("label"));

        // Verify newly synced client IDs map cleanly without collapsing into "其他" and quota alert threshold matches >80%.
        source.getJSONObject("periods").getJSONObject("today").put("clients", new JSONObject()
                .put("droid", 300_000)
                .put("qwen", 200_000)
                .put("senpi", 100_000));
        JSONObject modernClients = UsageWidgetSnapshot.project(source, 2000L, 1900L, false);
        JSONArray modernTop = modernClients.getJSONArray("topClients");
        assertEquals("Factory Droid", modernTop.getJSONObject(0).getString("label"));
        assertEquals("Qwen", modernTop.getJSONObject(1).getString("label"));
        assertEquals("OmO Native", modernTop.getJSONObject(2).getString("label"));

        JSONObject at80 = stats().put("limits", new JSONObject().put("providers", new JSONArray()
                .put(new JSONObject().put("provider", "claude").put("status", "ok")
                        .put("windows", new JSONArray().put(new JSONObject().put("kind", "session").put("usedPercent", 80.0))))));
        assertEquals(0, UsageWidgetSnapshot.project(at80, 2000L, 1900L, false).getInt("quotaAlerts"));

        JSONObject at81 = stats().put("limits", new JSONObject().put("providers", new JSONArray()
                .put(new JSONObject().put("provider", "claude").put("status", "ok")
                        .put("windows", new JSONArray().put(new JSONObject().put("kind", "session").put("usedPercent", 81.0))))));
        JSONObject at81Summary = UsageWidgetSnapshot.project(at81, 2000L, 1900L, false);
        assertEquals(1, at81Summary.getInt("quotaAlerts"));
        assertTrue(at81Summary.getJSONArray("quotas").getJSONObject(0).getBoolean("warn"));
    }

    @Test public void allTwentyDisplayOnlyWidgetSizesFitWithoutClippingOverlapOrButtonsAcrossFontScales() throws Exception {
        JSONObject source = stats();
        JSONObject today = source.getJSONObject("periods").getJSONObject("today");
        today.put("inputTokens", 380_000).put("outputTokens", 120_000)
                .put("clients", new JSONObject()
                        .put("claude", 1_500_000)
                        .put("codex", 840_000)
                        .put("cursor", 400_000)
                        .put("gemini", 100_000));
        source.getJSONObject("periods")
                .put("month", new JSONObject().put("totalTokens", 48_200_000).put("costUsd", 164.20).put("unpricedTokens", 0))
                .put("allTime", new JSONObject().put("totalTokens", 215_000_000).put("costUsd", 912.50));
        source.put("devices", new JSONArray()
                .put(new JSONObject().put("deviceId", "dev-1").put("hostname", "macbook").put("stale", false))
                .put(new JSONObject().put("deviceId", "dev-2").put("hostname", "workstation").put("stale", true)));
        source.put("historyPreview", new JSONObject().put("daily", new JSONArray()
                .put(new JSONObject().put("date", "2026-10-29").put("tokens", 1_100_000))
                .put(new JSONObject().put("date", "2026-10-30").put("tokens", 1_900_000))
                .put(new JSONObject().put("date", "2026-10-31").put("tokens", 1_400_000))
                .put(new JSONObject().put("date", "2026-11-01").put("tokens", 1_600_000))
                .put(new JSONObject().put("date", "2026-11-02").put("tokens", 3_400_000))
                .put(new JSONObject().put("date", "2026-11-03").put("tokens", 2_000_000))
                .put(new JSONObject().put("date", "2026-11-04").put("tokens", 2_840_000))));
        source.put("limits", new JSONObject().put("providers", new JSONArray()
                .put(new JSONObject().put("provider", "claude").put("status", "ok").put("stale", false)
                        .put("windows", new JSONArray().put(new JSONObject()
                                .put("kind", "session").put("usedPercent", 88.0))))
                .put(new JSONObject().put("provider", "codex").put("status", "ok").put("stale", false)
                        .put("windows", new JSONArray().put(new JSONObject()
                                .put("kind", "weekly").put("remainingPercent", 38.0))))));

        long fetchedAt = java.time.LocalDate.of(2026, 11, 4).atStartOfDay(java.time.ZoneId.systemDefault())
                .toInstant().toEpochMilli();
        ConnectionStore store = new ConnectionStore(context);
        store.save(new ConnectionSpec("https://widget.example.com", "test-secret", false));
        assertTrue(UsageWidgetStore.publish(context, store.binding(), source, fetchedAt, 10));

        final Object[][] matrix = new Object[][] {
                {WidgetLayoutPolicy.Kind.COMPACT, 115, 60, new int[] {R.id.widget_period, R.id.widget_tokens, R.id.widget_cost}, new int[] {}},
                {WidgetLayoutPolicy.Kind.COMPACT, 140, 56, new int[] {R.id.widget_period, R.id.widget_tokens, R.id.widget_cost}, new int[] {}},
                {WidgetLayoutPolicy.Kind.COMPACT, 150, 130, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_month_tokens}, new int[] {}},
                {WidgetLayoutPolicy.Kind.TODAY, 150, 130, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_month_tokens}, new int[] {}},
                {WidgetLayoutPolicy.Kind.TODAY, 250, 180, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_cache, R.id.widget_devices}, new int[] {R.id.widget_cache_bar}},
                {WidgetLayoutPolicy.Kind.TODAY, 280, 260, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_cache, R.id.widget_devices}, new int[] {R.id.widget_cache_bar}},
                {WidgetLayoutPolicy.Kind.PERIODS, 250, 140, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_month_tokens, R.id.widget_month_cost, R.id.widget_all_tokens, R.id.widget_all_cost}, new int[] {}},
                {WidgetLayoutPolicy.Kind.PERIODS, 260, 160, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_month_tokens, R.id.widget_month_cost, R.id.widget_all_tokens, R.id.widget_all_cost}, new int[] {}},
                {WidgetLayoutPolicy.Kind.PERIODS, 280, 250, new int[] {R.id.widget_tokens, R.id.widget_cost, R.id.widget_month_tokens, R.id.widget_month_cost, R.id.widget_all_tokens, R.id.widget_all_cost, R.id.widget_seven_day_tokens, R.id.widget_peak_tokens, R.id.widget_cache, R.id.widget_devices}, new int[] {}},
                {WidgetLayoutPolicy.Kind.QUOTA, 150, 130, new int[] {R.id.widget_quota_headline, R.id.widget_quota_1_value}, new int[] {R.id.widget_quota_1_bar_warn}},
                {WidgetLayoutPolicy.Kind.QUOTA, 250, 160, new int[] {R.id.widget_quota_headline, R.id.widget_quota_1_value, R.id.widget_quota_2_value}, new int[] {R.id.widget_quota_1_bar_warn, R.id.widget_quota_2_bar}},
                {WidgetLayoutPolicy.Kind.QUOTA, 260, 175, new int[] {R.id.widget_quota_headline, R.id.widget_quota_1_value, R.id.widget_quota_2_value}, new int[] {R.id.widget_quota_1_bar_warn, R.id.widget_quota_2_bar}},
                {WidgetLayoutPolicy.Kind.QUOTA, 280, 250, new int[] {R.id.widget_quota_headline, R.id.widget_quota_1_value, R.id.widget_quota_2_value, R.id.widget_devices}, new int[] {R.id.widget_quota_1_bar_warn, R.id.widget_quota_2_bar}},
                {WidgetLayoutPolicy.Kind.TREND, 150, 130, new int[] {R.id.widget_seven_day_tokens, R.id.widget_trend_day_0, R.id.widget_trend_day_6}, new int[] {R.id.widget_trend_bar_0, R.id.widget_trend_bar_6}},
                {WidgetLayoutPolicy.Kind.TREND, 250, 140, new int[] {R.id.widget_seven_day_tokens, R.id.widget_seven_day_avg, R.id.widget_trend_today}, new int[] {R.id.widget_trend_bar_0, R.id.widget_trend_bar_6}},
                {WidgetLayoutPolicy.Kind.TREND, 260, 160, new int[] {R.id.widget_seven_day_tokens, R.id.widget_seven_day_avg, R.id.widget_trend_today}, new int[] {R.id.widget_trend_bar_0, R.id.widget_trend_bar_6}},
                {WidgetLayoutPolicy.Kind.TREND, 280, 250, new int[] {R.id.widget_seven_day_tokens, R.id.widget_seven_day_peak, R.id.widget_seven_day_avg}, new int[] {R.id.widget_trend_bar_0, R.id.widget_trend_bar_6}},
                {WidgetLayoutPolicy.Kind.TOOLS, 150, 130, new int[] {R.id.widget_tool_1_value, R.id.widget_tool_2_value}, new int[] {R.id.widget_tool_1_bar, R.id.widget_tool_2_bar}},
                {WidgetLayoutPolicy.Kind.TOOLS, 250, 160, new int[] {R.id.widget_tool_1_value, R.id.widget_tool_2_value, R.id.widget_tool_3_value}, new int[] {R.id.widget_tool_1_bar, R.id.widget_tool_2_bar, R.id.widget_tool_3_bar}},
                {WidgetLayoutPolicy.Kind.TOOLS, 280, 250, new int[] {R.id.widget_tool_1_value, R.id.widget_tool_2_value, R.id.widget_tool_3_value, R.id.widget_tool_4_value, R.id.widget_input_tokens, R.id.widget_output_tokens, R.id.widget_cache}, new int[] {R.id.widget_tool_1_bar, R.id.widget_tool_2_bar, R.id.widget_tool_3_bar, R.id.widget_tool_4_bar}}
        };
        final float[] fontScales = new float[] {1.0f, 1.15f, 1.3f, 1.5f};

        final List<String> failures = new ArrayList<>();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            for (float fs : fontScales) {
                Configuration config = new Configuration(context.getResources().getConfiguration());
                config.fontScale = fs;
                Context scaled = context.createConfigurationContext(config);
                float density = scaled.getResources().getDisplayMetrics().density;

                for (Object[] entry : matrix) {
                    WidgetLayoutPolicy.Kind kind = (WidgetLayoutPolicy.Kind) entry[0];
                    int w = (Integer) entry[1];
                    int h = (Integer) entry[2];
                    int[] coreIds = (int[]) entry[3];
                    int[] barIds = (int[]) entry[4];
                    String tag = kind + " " + w + "x" + h + " fs=" + fs;

                    View card = UsageWidgetProvider.views(scaled, kind, w, h)
                            .apply(scaled, new FrameLayout(scaled));
                    card.measure(
                            View.MeasureSpec.makeMeasureSpec(Math.round(w * density), View.MeasureSpec.EXACTLY),
                            View.MeasureSpec.makeMeasureSpec(Math.round(h * density), View.MeasureSpec.EXACTLY));
                    card.layout(0, 0, card.getMeasuredWidth(), card.getMeasuredHeight());

                    Rect cardContent = new Rect(
                            card.getPaddingLeft(),
                            card.getPaddingTop(),
                            card.getWidth() - card.getPaddingRight(),
                            card.getHeight() - card.getPaddingBottom());

                    // 1) All visible non-empty TextViews must fit their rendered text layout height and stay within bounds.
                    List<TextView> visibleTexts = new ArrayList<>();
                    collectVisibleTextViews(card, visibleTexts);
                    if (visibleTexts.isEmpty()) failures.add(tag + " rendered no visible texts");
                    List<Rect> textBoxes = new ArrayList<>();
                    for (TextView tv : visibleTexts) {
                        if (tv.getWidth() <= 0 || tv.getHeight() <= 0) {
                            failures.add(tag + " text '" + tv.getText() + "' zero size: " + tv.getWidth() + "x" + tv.getHeight());
                            textBoxes.add(rectInRoot(tv, card));
                            continue;
                        }
                        Layout layout = tv.getLayout();
                        if (layout == null) {
                            failures.add(tag + " text '" + tv.getText() + "' layout missing");
                            textBoxes.add(rectInRoot(tv, card));
                            continue;
                        }
                        int neededH = layout.getHeight() + tv.getPaddingTop() + tv.getPaddingBottom();
                        if (tv.getHeight() < neededH) {
                            failures.add(tag + " text '" + tv.getText() + "' vertically clipped: height="
                                    + tv.getHeight() + " need=" + neededH + " lines=" + layout.getLineCount()
                                    + " width=" + tv.getWidth());
                        }

                        Rect box = rectInRoot(tv, card);
                        if (box.left < cardContent.left - 1
                                || box.top < cardContent.top - 1
                                || box.right > cardContent.right + 1
                                || box.bottom > cardContent.bottom + 1) {
                            failures.add(tag + " text '" + tv.getText() + "' out of card bounds: " + box + " vs " + cardContent);
                        }
                        for (int i = 0; i < textBoxes.size(); i++) {
                            Rect other = textBoxes.get(i);
                            boolean overlaps = box.left < other.right - 1 && box.right > other.left + 1
                                    && box.top < other.bottom - 1 && box.bottom > other.top + 1;
                            if (overlaps) {
                                failures.add(tag + " text overlap between '" + tv.getText() + "' " + box
                                        + " and '" + visibleTexts.get(i).getText() + "' " + other);
                            }
                        }
                        textBoxes.add(box);
                    }

                    // 2) Core numbers, costs, and percentages must be visible and never ellipsized.
                    for (int coreId : coreIds) {
                        TextView core = card.findViewById(coreId);
                        if (core == null || core.getVisibility() != View.VISIBLE || core.getText().length() == 0) {
                            failures.add(tag + " missing/invisible core view id=" + coreId);
                            continue;
                        }
                        Layout layout = core.getLayout();
                        if (layout == null) {
                            failures.add(tag + " core '" + core.getText() + "' layout missing");
                            continue;
                        }
                        for (int line = 0; line < layout.getLineCount(); line++) {
                            if (layout.getEllipsisCount(line) != 0) {
                                failures.add(tag + " core text '" + core.getText() + "' ellipsized on line " + line);
                            }
                        }
                    }

                    // 3) Display-only contract: zero buttons and zero clickable non-root child views.
                    auditDisplayOnlyTree(card, card, tag, failures);

                    // 4) Progress bars (horizontal or vertical) must be visible and unclipped.
                    for (int barId : barIds) {
                        ProgressBar bar = card.findViewById(barId);
                        if (bar == null || bar.getVisibility() != View.VISIBLE) {
                            failures.add(tag + " missing/invisible progress bar");
                            continue;
                        }
                        if (bar.getWidth() < Math.round(3 * density) || bar.getHeight() < Math.round(3 * density)) {
                            failures.add(tag + " progress bar too small: " + bar.getWidth() + "x" + bar.getHeight());
                        }
                        Rect barBox = rectInRoot(bar, card);
                        if (barBox.left < cardContent.left - 1
                                || barBox.top < cardContent.top - 1
                                || barBox.right > cardContent.right + 1
                                || barBox.bottom > cardContent.bottom + 1) {
                            failures.add(tag + " progress bar clipped: " + barBox + " vs " + cardContent);
                        }
                    }

                    // 5) Footer (when present) must stay inside card padding.
                    TextView footer = card.findViewById(R.id.widget_updated);
                    if (footer != null && footer.getVisibility() == View.VISIBLE) {
                        Rect footerBox = rectInRoot(footer, card);
                        if (footerBox.bottom > cardContent.bottom + 1) {
                            failures.add(tag + " footer clipped: " + footerBox + " vs " + cardContent);
                        }
                    }

                    // 6) Explicit compact-degradation invariants on tight sizes / large font scales.
                    if (kind == WidgetLayoutPolicy.Kind.COMPACT && w == 115 && h == 60) {
                        String pText = ((TextView) card.findViewById(R.id.widget_period)).getText().toString();
                        if (!"今日".equals(pText)) {
                            failures.add(tag + " expected compact period '今日', got '" + pText + "'");
                        }
                    }
                    if (kind == WidgetLayoutPolicy.Kind.COMPACT && w == 140 && h == 56) {
                        String pText = ((TextView) card.findViewById(R.id.widget_period)).getText().toString();
                        String expected = fs >= 1.4f ? "今日" : fs >= 1.2f ? "11-04 今日" : "11-04 · 今日";
                        if (!expected.equals(pText)) {
                            failures.add(tag + " expected compact 140x56 period '" + expected + "', got '" + pText + "'");
                        }
                        View extra = card.findViewById(R.id.widget_compact_extra);
                        int expectedExtraVis = fs >= 1.2f ? View.GONE : View.VISIBLE;
                        if (extra.getVisibility() != expectedExtraVis) {
                            failures.add(tag + " unexpected compact extra visibility=" + extra.getVisibility());
                        }
                    }
                    if ((kind == WidgetLayoutPolicy.Kind.COMPACT || kind == WidgetLayoutPolicy.Kind.TODAY)
                            && w == 150 && h == 130) {
                        View unit = card.findViewById(R.id.widget_tokens_unit);
                        int expectedVis = fs >= 1.2f ? View.GONE : View.VISIBLE;
                        if (unit.getVisibility() != expectedVis) {
                            failures.add(tag + " unexpected token unit visibility=" + unit.getVisibility());
                        }
                        String footerStr = ((TextView) card.findViewById(R.id.widget_updated)).getText().toString();
                        boolean footerOk = fs >= 1.2f ? footerStr.startsWith("更新 ") : footerStr.startsWith("上次读取");
                        if (!footerOk) {
                            failures.add(tag + " unexpected small footer: " + footerStr);
                        }
                    }
                    if (kind == WidgetLayoutPolicy.Kind.TODAY && w == 250 && h == 180) {
                        String costLabel = ((TextView) card.findViewById(R.id.widget_cost_label)).getText().toString();
                        String expected = fs >= 1.2f ? "费用" : "费用 · USD";
                        if (!expected.equals(costLabel)) {
                            failures.add(tag + " expected cost label '" + expected + "', got '" + costLabel + "'");
                        }
                    }
                    if (kind == WidgetLayoutPolicy.Kind.QUOTA && w == 150 && h == 130) {
                        String qVal = ((TextView) card.findViewById(R.id.widget_quota_1_value)).getText().toString();
                        String expected = fs >= 1.2f ? "88%" : "88% 已用";
                        if (!expected.equals(qVal)) {
                            failures.add(tag + " expected quota value '" + expected + "', got '" + qVal + "'");
                        }
                    }
                }
            }
        });
        assertTrue("Widget layout failures (" + failures.size() + "):\n" + String.join("\n", failures), failures.isEmpty());
    }

    private static void auditDisplayOnlyTree(View view, View root, String tag, List<String> failures) {
        if (view instanceof Button || view instanceof ImageButton || view instanceof CompoundButton) {
            failures.add(tag + " contains forbidden button view: " + view.getClass().getSimpleName());
        }
        if (view != root && (view.hasOnClickListeners() || view.isClickable())) {
            failures.add(tag + " contains clickable child view: " + view.getClass().getSimpleName());
        }
        if (view instanceof ViewGroup vg) {
            for (int i = 0; i < vg.getChildCount(); i++) {
                auditDisplayOnlyTree(vg.getChildAt(i), root, tag, failures);
            }
        }
    }

    private static void collectVisibleTextViews(View view, List<TextView> out) {
        if (view.getVisibility() != View.VISIBLE) return;
        if (view instanceof TextView tv) {
            if (tv.getText() != null && tv.getText().length() > 0) {
                out.add(tv);
            }
            return;
        }
        if (view instanceof ViewGroup vg) {
            for (int i = 0; i < vg.getChildCount(); i++) {
                collectVisibleTextViews(vg.getChildAt(i), out);
            }
        }
    }

    private static Rect rectInRoot(View view, View root) {
        int left = 0;
        int top = 0;
        View cur = view;
        while (cur != null && cur != root) {
            left += cur.getLeft();
            top += cur.getTop();
            if (!(cur.getParent() instanceof View)) break;
            cur = (View) cur.getParent();
        }
        return new Rect(left, top, left + view.getWidth(), top + view.getHeight());
    }
}
