package com.tokenmonitor.android;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Display-only native launcher cards; all network work is delegated to a system-managed job. */
public final class UsageWidgetProvider extends AppWidgetProvider {
    private static final int[] TREND_BAR_IDS = {
            R.id.widget_trend_bar_0, R.id.widget_trend_bar_1, R.id.widget_trend_bar_2,
            R.id.widget_trend_bar_3, R.id.widget_trend_bar_4, R.id.widget_trend_bar_5,
            R.id.widget_trend_bar_6
    };
    private static final int[] TREND_DAY_IDS = {
            R.id.widget_trend_day_0, R.id.widget_trend_day_1, R.id.widget_trend_day_2,
            R.id.widget_trend_day_3, R.id.widget_trend_day_4, R.id.widget_trend_day_5,
            R.id.widget_trend_day_6
    };
    private static final int[] TREND_VAL_IDS = {
            R.id.widget_trend_val_0, R.id.widget_trend_val_1, R.id.widget_trend_val_2,
            R.id.widget_trend_val_3, R.id.widget_trend_val_4, R.id.widget_trend_val_5,
            R.id.widget_trend_val_6
    };
    private static final int[] TOOL_ROW_IDS = {
            R.id.widget_tool_row_1, R.id.widget_tool_row_2, R.id.widget_tool_row_3, R.id.widget_tool_row_4
    };
    private static final int[] TOOL_LABEL_IDS = {
            R.id.widget_tool_1_label, R.id.widget_tool_2_label, R.id.widget_tool_3_label, R.id.widget_tool_4_label
    };
    private static final int[] TOOL_VALUE_IDS = {
            R.id.widget_tool_1_value, R.id.widget_tool_2_value, R.id.widget_tool_3_value, R.id.widget_tool_4_value
    };
    private static final int[] TOOL_BAR_IDS = {
            R.id.widget_tool_1_bar, R.id.widget_tool_2_bar, R.id.widget_tool_3_bar, R.id.widget_tool_4_bar
    };

    static int[] ids(Context context) {
        return idsFor(context, UsageWidgetProvider.class);
    }

    static int[] idsFor(Context context, Class<? extends AppWidgetProvider> providerClass) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, providerClass));
    }

    static boolean hasAnyWidgets(Context context) {
        try {
            return idsFor(context, UsageWidgetProvider.class).length > 0
                    || idsFor(context, CompactUsageWidgetProvider.class).length > 0
                    || idsFor(context, PeriodOverviewWidgetProvider.class).length > 0
                    || idsFor(context, QuotaWidgetProvider.class).length > 0
                    || idsFor(context, TrendWidgetProvider.class).length > 0
                    || idsFor(context, ToolsWidgetProvider.class).length > 0;
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    static void renderAll(Context context) {
        synchronized (UsageWidgetStore.LOCK) {
            // A launcher/system IPC failure must not interrupt saving a Hub connection.
            try {
                AppWidgetManager manager = AppWidgetManager.getInstance(context);
                renderKind(context, manager, UsageWidgetProvider.class, WidgetLayoutPolicy.Kind.TODAY);
                renderKind(context, manager, CompactUsageWidgetProvider.class, WidgetLayoutPolicy.Kind.COMPACT);
                renderKind(context, manager, PeriodOverviewWidgetProvider.class, WidgetLayoutPolicy.Kind.PERIODS);
                renderKind(context, manager, QuotaWidgetProvider.class, WidgetLayoutPolicy.Kind.QUOTA);
                renderKind(context, manager, TrendWidgetProvider.class, WidgetLayoutPolicy.Kind.TREND);
                renderKind(context, manager, ToolsWidgetProvider.class, WidgetLayoutPolicy.Kind.TOOLS);
            } catch (RuntimeException ignored) { }
        }
    }

    private static void renderKind(Context context, AppWidgetManager manager,
                                   Class<? extends AppWidgetProvider> providerClass,
                                   WidgetLayoutPolicy.Kind kind) {
        int[] widgetIds = manager.getAppWidgetIds(new ComponentName(context, providerClass));
        if (widgetIds.length == 0) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            RemoteViews responsive = responsiveViews(context, kind);
            manager.updateAppWidget(widgetIds, responsive);
            return;
        }
        for (int id : widgetIds) {
            Bundle options = manager.getAppWidgetOptions(id);
            int minW = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
            int minH = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
            WidgetLayoutPolicy.Size size = WidgetLayoutPolicy.selectSize(kind, minW, minH);
            manager.updateAppWidget(id, viewsFor(context, kind, size, minW, minH));
        }
    }

    private static RemoteViews responsiveViews(Context context, WidgetLayoutPolicy.Kind kind) {
        Map<SizeF, RemoteViews> mapping = new LinkedHashMap<>();
        if (kind == WidgetLayoutPolicy.Kind.COMPACT) {
            mapping.put(new SizeF(110f, 56f), viewsFor(context, kind, WidgetLayoutPolicy.Size.COMPACT_BAR, 115, 60));
            mapping.put(new SizeF(136f, 56f), viewsFor(context, kind, WidgetLayoutPolicy.Size.COMPACT_BAR, 140, 56));
            mapping.put(new SizeF(140f, 118f), viewsFor(context, kind, WidgetLayoutPolicy.Size.SMALL, 150, 130));
            mapping.put(new SizeF(250f, 170f), viewsFor(context, kind, WidgetLayoutPolicy.Size.MEDIUM, 250, 180));
        } else if (kind == WidgetLayoutPolicy.Kind.TODAY) {
            mapping.put(new SizeF(140f, 115f), viewsFor(context, kind, WidgetLayoutPolicy.Size.SMALL, 150, 130));
            mapping.put(new SizeF(250f, 160f), viewsFor(context, kind, WidgetLayoutPolicy.Size.MEDIUM, 250, 180));
            mapping.put(new SizeF(250f, 240f), viewsFor(context, kind, WidgetLayoutPolicy.Size.LARGE, 280, 260));
        } else if (kind == WidgetLayoutPolicy.Kind.PERIODS || kind == WidgetLayoutPolicy.Kind.TREND) {
            mapping.put(new SizeF(140f, 115f), viewsFor(context, kind, WidgetLayoutPolicy.Size.SMALL, 150, 130));
            mapping.put(new SizeF(240f, 135f), viewsFor(context, kind, WidgetLayoutPolicy.Size.MEDIUM, 250, 140));
            mapping.put(new SizeF(250f, 230f), viewsFor(context, kind, WidgetLayoutPolicy.Size.LARGE, 280, 250));
        } else {
            mapping.put(new SizeF(140f, 115f), viewsFor(context, kind, WidgetLayoutPolicy.Size.SMALL, 150, 130));
            mapping.put(new SizeF(240f, 155f), viewsFor(context, kind, WidgetLayoutPolicy.Size.MEDIUM, 250, 160));
            mapping.put(new SizeF(250f, 230f), viewsFor(context, kind, WidgetLayoutPolicy.Size.LARGE, 280, 250));
        }
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? new RemoteViews(mapping)
                : viewsFor(context, kind, WidgetLayoutPolicy.Size.MEDIUM, 0, 0);
    }

    static RemoteViews views(Context context) {
        return viewsFor(context, WidgetLayoutPolicy.Kind.TODAY, WidgetLayoutPolicy.Size.MEDIUM, 0, 0);
    }

    static RemoteViews views(Context context, WidgetLayoutPolicy.Kind kind, int widthDp, int heightDp) {
        return viewsFor(context, kind, WidgetLayoutPolicy.selectSize(kind, widthDp, heightDp), widthDp, heightDp);
    }

    static RemoteViews viewsFor(Context context, WidgetLayoutPolicy.Kind kind, WidgetLayoutPolicy.Size size) {
        return viewsFor(context, kind, size, 0, 0);
    }

    static RemoteViews viewsFor(Context context, WidgetLayoutPolicy.Kind kind, WidgetLayoutPolicy.Size size,
                                int widthDp, int heightDp) {
        JSONObject snapshot = UsageWidgetStore.read(context);
        boolean connected = !new ConnectionStore(context).binding().isEmpty();
        long fetchedAt = snapshot.optLong("fetchedAt");
        boolean hasData = fetchedAt > 0;
        boolean failed = snapshot.optBoolean("failed");
        float fontScale = context.getResources().getConfiguration().fontScale;
        String datePart = hasData ? new SimpleDateFormat("MM-dd", Locale.getDefault()).format(new Date(fetchedAt)) : "";
        String timestamp = hasData ? new SimpleDateFormat("MM-dd HH:mm", Locale.getDefault()).format(new Date(fetchedAt)) : "";
        boolean auth = snapshot.optBoolean("authentication");
        String status = !connected ? context.getString(R.string.widget_connect)
                : auth ? context.getString(R.string.widget_authentication)
                : failed ? context.getString(hasData ? R.string.widget_offline_snapshot : R.string.widget_offline)
                : hasData ? context.getString(R.string.widget_snapshot) : context.getString(R.string.widget_waiting);
        String updatedText = WidgetLayoutPolicy.footerText(size, fontScale, connected, failed, auth, hasData,
                status, context.getString(R.string.widget_snapshot_short), timestamp);
        int updatedColor = (connected && (failed || auth)) ? Color.rgb(241, 217, 115) : Color.rgb(163, 173, 187);

        RemoteViews views;
        if (kind == WidgetLayoutPolicy.Kind.COMPACT && size == WidgetLayoutPolicy.Size.COMPACT_BAR) {
            views = renderCompactBarViews(context, snapshot, connected, hasData, failed, auth,
                    widthDp, fontScale, datePart);
            bindOpenAppIntent(context, views);
            return views;
        }

        if (kind == WidgetLayoutPolicy.Kind.QUOTA) {
            views = renderQuotaViews(context, snapshot, hasData, size, fontScale, updatedText, updatedColor);
            bindOpenAppIntent(context, views);
            return views;
        }

        if (kind == WidgetLayoutPolicy.Kind.TREND) {
            views = renderTrendViews(context, snapshot, hasData, size, fontScale, updatedText, updatedColor);
            bindOpenAppIntent(context, views);
            return views;
        }

        if (kind == WidgetLayoutPolicy.Kind.TOOLS) {
            views = renderToolsViews(context, snapshot, hasData, size, fontScale, datePart, updatedText, updatedColor);
            bindOpenAppIntent(context, views);
            return views;
        }

        if (size == WidgetLayoutPolicy.Size.SMALL) {
            views = new RemoteViews(context.getPackageName(), R.layout.widget_compact_2x2);
            views.setTextViewText(R.id.widget_period, WidgetLayoutPolicy.periodHeaderText(
                    kind, size, fontScale, hasData, datePart,
                    context.getString(R.string.widget_today),
                    context.getString(R.string.widget_today_short)));
            views.setTextViewText(R.id.widget_tokens, hasData ? snapshot.optString("tokens", "—") : "—");
            views.setViewVisibility(R.id.widget_tokens_unit,
                    WidgetLayoutPolicy.shouldHideTokenUnit(size, fontScale) ? View.GONE : View.VISIBLE);
            views.setTextViewText(R.id.widget_cost_label, context.getString(
                    snapshot.optBoolean("partialCost") ? R.string.widget_cost_partial_compact : R.string.widget_cost_short));
            views.setTextViewText(R.id.widget_cost, hasData ? snapshot.optString("cost", "—") : "—");
            views.setTextViewText(R.id.widget_month_tokens, hasData ? snapshot.optString("monthTokens", "—") : "—");
            views.setTextViewText(R.id.widget_updated, updatedText);
            views.setTextColor(R.id.widget_updated, updatedColor);
            bindOpenAppIntent(context, views);
            return views;
        }

        if (kind == WidgetLayoutPolicy.Kind.PERIODS) {
            views = renderPeriodsViews(context, snapshot, hasData, size, fontScale, datePart, updatedText, updatedColor);
            bindOpenAppIntent(context, views);
            return views;
        }

        views = renderTodayViews(context, snapshot, hasData, size, fontScale, datePart, updatedText, updatedColor);
        bindOpenAppIntent(context, views);
        return views;
    }

    private static RemoteViews renderCompactBarViews(Context context, JSONObject snapshot, boolean connected,
                                                     boolean hasData, boolean failed, boolean auth,
                                                     int widthDp, float fontScale, String datePart) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_compact_2x1);
        boolean showBarError = connected && (failed || auth);
        String shortError = context.getString(auth ? R.string.widget_authentication_short : R.string.widget_offline_short);
        views.setTextViewText(R.id.widget_period, WidgetLayoutPolicy.compactBarPeriodText(
                widthDp, fontScale, hasData, showBarError, datePart,
                context.getString(R.string.widget_today),
                context.getString(R.string.widget_today_short),
                shortError));
        views.setTextColor(R.id.widget_period,
                hasData && showBarError ? Color.rgb(241, 217, 115) : Color.rgb(163, 173, 187));
        views.setTextViewText(R.id.widget_tokens, hasData ? snapshot.optString("tokens", "—") : "—");
        String barSub = !connected ? context.getString(R.string.widget_connect_short)
                : showBarError && !hasData ? shortError
                : hasData ? snapshot.optString("cost", "—")
                : context.getString(R.string.widget_waiting_short);
        views.setTextViewText(R.id.widget_cost, barSub);
        int barSubColor = showBarError ? Color.rgb(241, 217, 115)
                : (!connected || !hasData || "—".equals(barSub)) ? Color.rgb(163, 173, 187)
                : Color.rgb(183, 234, 212);
        views.setTextColor(R.id.widget_cost, barSubColor);
        String cache = hasData ? snapshot.optString("cache", "—") : "—";
        boolean showExtra = hasData && !"—".equals(cache) && WidgetLayoutPolicy.shouldShowCompactBarExtra(widthDp, fontScale);
        views.setViewVisibility(R.id.widget_compact_extra, showExtra ? View.VISIBLE : View.GONE);
        if (showExtra) {
            views.setTextViewText(R.id.widget_compact_extra, "缓存 " + cache);
        }
        return views;
    }

    private static RemoteViews renderTodayViews(Context context, JSONObject snapshot, boolean hasData,
                                                WidgetLayoutPolicy.Size size, float fontScale, String datePart,
                                                String updatedText, int updatedColor) {
        int layoutId = size == WidgetLayoutPolicy.Size.LARGE ? R.layout.usage_widget_large : R.layout.usage_widget;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
        views.setTextViewText(R.id.widget_tokens, hasData ? snapshot.optString("tokens", "—") : "—");
        views.setTextViewText(R.id.widget_cost, hasData ? snapshot.optString("cost", "—") : "—");
        views.setTextViewText(R.id.widget_cache, hasData ? snapshot.optString("cache", "—") : "—");
        views.setTextViewText(R.id.widget_devices, hasData ? snapshot.optString("devices", "—") : "—");
        boolean partialCost = snapshot.optBoolean("partialCost");
        boolean compactCostLabel = WidgetLayoutPolicy.shouldUseCompactCostLabel(WidgetLayoutPolicy.Kind.TODAY, size, fontScale);
        views.setTextViewText(R.id.widget_cost_label, context.getString(
                compactCostLabel
                        ? (partialCost ? R.string.widget_cost_partial_compact : R.string.widget_cost_compact)
                        : (partialCost ? R.string.widget_cost_partial : R.string.widget_cost)));
        // Always date the snapshot: a delayed job must not present yesterday's reading as live usage.
        views.setTextViewText(R.id.widget_period, WidgetLayoutPolicy.periodHeaderText(
                WidgetLayoutPolicy.Kind.TODAY, size, fontScale, hasData, datePart,
                context.getString(R.string.widget_today),
                context.getString(R.string.widget_today_short)));
        int cachePct = snapshot.optInt("cachePercentInt", -1);
        if (hasData && cachePct >= 0) {
            views.setViewVisibility(R.id.widget_cache_bar, View.VISIBLE);
            views.setProgressBar(R.id.widget_cache_bar, 100, Math.max(0, Math.min(100, cachePct)), false);
        } else {
            views.setViewVisibility(R.id.widget_cache_bar, View.GONE);
        }
        if (size == WidgetLayoutPolicy.Size.LARGE) {
            String inTok = snapshot.optString("inputTokens", "—");
            String outTok = snapshot.optString("outputTokens", "—");
            boolean showIo = hasData && !"—".equals(inTok);
            views.setViewVisibility(R.id.widget_io_summary, showIo ? View.VISIBLE : View.GONE);
            if (showIo) {
                views.setTextViewText(R.id.widget_io_summary, "输入 " + inTok + " · 输出 " + outTok);
            }
            views.setTextViewText(R.id.widget_tools_summary, hasData ? formatTopClients(snapshot.optJSONArray("topClients")) : "—");
            String monthTok = hasData ? snapshot.optString("monthTokens", "—") : "—";
            boolean showMonth = hasData && !"—".equals(monthTok) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_month_summary, showMonth ? View.VISIBLE : View.GONE);
            if (showMonth) {
                views.setTextViewText(R.id.widget_month_summary, "本月 " + monthTok);
            }
        }
        views.setTextViewText(R.id.widget_updated, updatedText);
        views.setTextColor(R.id.widget_updated, updatedColor);
        return views;
    }

    private static RemoteViews renderPeriodsViews(Context context, JSONObject snapshot, boolean hasData,
                                                  WidgetLayoutPolicy.Size size, float fontScale, String datePart,
                                                  String updatedText, int updatedColor) {
        int layoutId = size == WidgetLayoutPolicy.Size.LARGE
                ? R.layout.widget_periods_large
                : R.layout.widget_periods_medium;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
        views.setTextViewText(R.id.widget_period, WidgetLayoutPolicy.periodHeaderText(
                WidgetLayoutPolicy.Kind.PERIODS, size, fontScale, hasData, datePart,
                context.getString(R.string.widget_today),
                context.getString(R.string.widget_today_short)));
        views.setTextViewText(R.id.widget_tokens, hasData ? snapshot.optString("tokens", "—") : "—");
        views.setTextViewText(R.id.widget_cost, hasData ? snapshot.optString("cost", "—") : "—");
        views.setTextViewText(R.id.widget_month_tokens, hasData ? snapshot.optString("monthTokens", "—") : "—");
        views.setTextViewText(R.id.widget_month_cost, hasData ? snapshot.optString("monthCost", "—") : "—");
        views.setTextViewText(R.id.widget_all_tokens, hasData ? snapshot.optString("allTimeTokens", "—") : "—");
        views.setTextViewText(R.id.widget_all_cost, hasData ? snapshot.optString("allTimeCost", "—") : "—");
        if (size == WidgetLayoutPolicy.Size.MEDIUM) {
            String devices = hasData ? snapshot.optString("devices", "—") : "—";
            boolean showPill = hasData && !"—".equals(devices) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_devices_pill, showPill ? View.VISIBLE : View.GONE);
            if (showPill) {
                views.setTextViewText(R.id.widget_devices_pill, "设备 " + devices);
            }
        } else if (size == WidgetLayoutPolicy.Size.LARGE) {
            boolean showDatePill = hasData && !datePart.isEmpty() && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_date_pill, showDatePill ? View.VISIBLE : View.GONE);
            if (showDatePill) {
                views.setTextViewText(R.id.widget_date_pill, datePart);
            }
            // Older summaries used recorded rows rather than calendar days.
            // Keep their other readings, but wait for a new history projection.
            boolean hasHistory = hasData && snapshot.has("sevenDayDays");
            String sevenDay = hasHistory ? snapshot.optString("sevenDayTokens", "—") : "—";
            views.setTextViewText(R.id.widget_seven_day_tokens, sevenDay);
            int days = snapshot.optInt("sevenDayDays", 0);
            views.setTextViewText(R.id.widget_seven_day_label, context.getString(days > 0 && days < 7
                    ? R.string.widget_seven_day_partial : R.string.widget_seven_day));
            views.setContentDescription(R.id.widget_seven_day_tokens, context.getString(R.string.widget_seven_day_description,
                    days, sevenDay));
            views.setTextViewText(R.id.widget_peak_tokens, hasHistory ? snapshot.optString("peakDayTokens", "—") : "—");
            views.setTextViewText(R.id.widget_cache, hasData ? snapshot.optString("cache", "—") : "—");
            views.setTextViewText(R.id.widget_devices, hasData ? snapshot.optString("devices", "—") : "—");
            views.setTextViewText(R.id.widget_tools_summary, hasData ? formatTopClients(snapshot.optJSONArray("topClients")) : "—");
        }
        views.setTextViewText(R.id.widget_updated, updatedText);
        views.setTextColor(R.id.widget_updated, updatedColor);
        return views;
    }

    private static RemoteViews renderQuotaViews(Context context, JSONObject snapshot, boolean hasData,
                                                WidgetLayoutPolicy.Size size, float fontScale,
                                                String updatedText, int updatedColor) {
        JSONArray quotas = snapshot.optJSONArray("quotas");
        int count = quotas == null ? 0 : quotas.length();
        int totalAccounts = snapshot.optInt("quotaAccounts", 0);
        int healthyAccounts = snapshot.optInt("quotaHealthy", 0);
        int alertAccounts = snapshot.optInt("quotaAlerts", 0);

        if (size == WidgetLayoutPolicy.Size.SMALL) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quota_small);
            boolean showRatio = hasData && totalAccounts > 0 && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_quota_ratio, showRatio ? View.VISIBLE : View.GONE);
            if (showRatio) {
                views.setTextViewText(R.id.widget_quota_ratio, healthyAccounts + "/" + totalAccounts);
            }
            String headline = !hasData ? "—"
                    : totalAccounts == 0 ? "未配置账户"
                    : alertAccounts > 0 ? alertAccounts + " 项需关注"
                    : healthyAccounts + " 账户正常";
            views.setTextViewText(R.id.widget_quota_headline, headline);
            views.setTextColor(R.id.widget_quota_headline,
                    hasData && alertAccounts > 0 ? Color.rgb(241, 217, 115) : Color.rgb(238, 245, 251));
            bindQuotaRow(views, quotas, 0, R.id.widget_quota_row_1, R.id.widget_quota_1_label,
                    R.id.widget_quota_1_value, R.id.widget_quota_1_bar, R.id.widget_quota_1_bar_warn,
                    R.id.widget_quota_1_bar_danger, hasData, size, fontScale);
            views.setTextViewText(R.id.widget_updated, updatedText);
            views.setTextColor(R.id.widget_updated, updatedColor);
            return views;
        }

        int layoutId = size == WidgetLayoutPolicy.Size.LARGE ? R.layout.widget_quota_large : R.layout.widget_quota_medium;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
        views.setTextViewText(R.id.widget_quota_brand, context.getString(
                WidgetLayoutPolicy.shouldUseCompactQuotaBrand(size, fontScale)
                        ? R.string.widget_quota_short_title : R.string.widget_brand_quota));
        String headline = !hasData || totalAccounts == 0 ? ""
                : "正常 " + healthyAccounts + "/" + totalAccounts + (alertAccounts > 0 ? " · 关注 " + alertAccounts : "");
        views.setViewVisibility(R.id.widget_quota_headline, headline.isEmpty() ? View.GONE : View.VISIBLE);
        views.setTextViewText(R.id.widget_quota_headline, headline);
        views.setTextColor(R.id.widget_quota_headline,
                alertAccounts > 0 ? Color.rgb(241, 217, 115) : Color.rgb(183, 234, 212));

        boolean showEmpty = !hasData || count == 0;
        views.setViewVisibility(R.id.widget_quota_empty, showEmpty ? View.VISIBLE : View.GONE);
        bindQuotaRow(views, quotas, 0, R.id.widget_quota_row_1, R.id.widget_quota_1_label,
                R.id.widget_quota_1_value, R.id.widget_quota_1_bar, R.id.widget_quota_1_bar_warn,
                R.id.widget_quota_1_bar_danger, hasData, size, fontScale);
        bindQuotaRow(views, quotas, 1, R.id.widget_quota_row_2, R.id.widget_quota_2_label,
                R.id.widget_quota_2_value, R.id.widget_quota_2_bar, R.id.widget_quota_2_bar_warn,
                R.id.widget_quota_2_bar_danger, hasData, size, fontScale);
        if (size == WidgetLayoutPolicy.Size.LARGE) {
            bindQuotaRow(views, quotas, 2, R.id.widget_quota_row_3, R.id.widget_quota_3_label,
                    R.id.widget_quota_3_value, R.id.widget_quota_3_bar, R.id.widget_quota_3_bar_warn,
                    R.id.widget_quota_3_bar_danger, hasData, size, fontScale);
            views.setTextViewText(R.id.widget_devices, hasData ? "设备 " + snapshot.optString("devices", "—") : "—");
        }
        views.setTextViewText(R.id.widget_updated, updatedText);
        views.setTextColor(R.id.widget_updated, updatedColor);
        return views;
    }

    private static RemoteViews renderTrendViews(Context context, JSONObject snapshot, boolean hasData,
                                                WidgetLayoutPolicy.Size size, float fontScale,
                                                String updatedText, int updatedColor) {
        int layoutId = size == WidgetLayoutPolicy.Size.SMALL ? R.layout.widget_trend_small
                : size == WidgetLayoutPolicy.Size.LARGE ? R.layout.widget_trend_large
                : R.layout.widget_trend_medium;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
        JSONArray bars = snapshot.optJSONArray("sevenDayBars");
        boolean hasTrend = hasData && snapshot.has("sevenDayDays") && bars != null && bars.length() == 7;
        int days = hasTrend ? snapshot.optInt("sevenDayDays", 0) : 0;
        String sevenDay = hasTrend ? snapshot.optString("sevenDayTokens", "—") : "—";
        String avgDay = hasTrend ? snapshot.optString("sevenDayAvgTokens", "—") : "—";
        String peak7 = hasTrend ? snapshot.optString("sevenDayPeakTokens", "—") : "—";
        String peak14 = hasTrend ? snapshot.optString("peakDayTokens", "—") : "—";
        String todayTok = hasData ? snapshot.optString("tokens", "—") : "—";
        String sevenDayLabel = context.getString(days > 0 && days < 7
                ? R.string.widget_seven_day_partial : R.string.widget_seven_day);

        views.setTextViewText(R.id.widget_seven_day_tokens, sevenDay);
        views.setContentDescription(R.id.widget_seven_day_tokens,
                context.getString(R.string.widget_seven_day_description, days, sevenDay));

        boolean showBarVals = size == WidgetLayoutPolicy.Size.LARGE
                && WidgetLayoutPolicy.shouldShowTrendBarValues(fontScale);
        for (int i = 0; i < 7; i++) {
            JSONObject bar = hasTrend ? bars.optJSONObject(i) : null;
            boolean recorded = bar != null && bar.optBoolean("recorded", false);
            boolean isToday = bar != null ? bar.optBoolean("isToday", i == 6) : (i == 6);
            int pct = recorded ? Math.max(0, Math.min(100, bar.optInt("heightPct", 0))) : 0;
            String dayLabel = bar != null ? bar.optString("dayLabel", isToday ? "今" : "—") : (isToday ? "今" : "—");
            views.setProgressBar(TREND_BAR_IDS[i], 100, pct, false);
            views.setTextViewText(TREND_DAY_IDS[i], dayLabel);
            int dayColor = isToday ? Color.rgb(183, 234, 212)
                    : recorded ? Color.rgb(154, 165, 180)
                    : Color.rgb(92, 103, 118);
            views.setTextColor(TREND_DAY_IDS[i], dayColor);
            if (size == WidgetLayoutPolicy.Size.LARGE) {
                boolean showThisVal = showBarVals && recorded;
                views.setViewVisibility(TREND_VAL_IDS[i], showThisVal ? View.VISIBLE : View.GONE);
                if (showThisVal) {
                    views.setTextViewText(TREND_VAL_IDS[i], bar.optString("tokens", "—"));
                    views.setTextColor(TREND_VAL_IDS[i],
                            isToday ? Color.rgb(183, 234, 212) : Color.rgb(154, 165, 180));
                }
            }
        }

        if (size == WidgetLayoutPolicy.Size.MEDIUM) {
            views.setTextViewText(R.id.widget_seven_day_label, sevenDayLabel);
            views.setTextViewText(R.id.widget_seven_day_avg, "日均 " + avgDay);
            views.setTextViewText(R.id.widget_trend_today, "今日 " + todayTok);
            boolean showBadge = hasTrend && days > 0 && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_trend_badge, showBadge ? View.VISIBLE : View.GONE);
            if (showBadge) {
                views.setTextViewText(R.id.widget_trend_badge, days < 7 ? days + "天小计" : "近 7 日");
            }
        } else if (size == WidgetLayoutPolicy.Size.LARGE) {
            views.setTextViewText(R.id.widget_seven_day_label, sevenDayLabel);
            views.setTextViewText(R.id.widget_seven_day_peak, peak7);
            views.setTextViewText(R.id.widget_seven_day_avg, avgDay);
            boolean showTodayPill = hasData && !"—".equals(todayTok) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_trend_today, showTodayPill ? View.VISIBLE : View.GONE);
            if (showTodayPill) {
                views.setTextViewText(R.id.widget_trend_today, "今日 " + todayTok);
            }
            boolean showPeak14 = hasTrend && !"—".equals(peak14) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_peak_tokens, showPeak14 ? View.VISIBLE : View.GONE);
            if (showPeak14) {
                views.setTextViewText(R.id.widget_peak_tokens, "14日峰值 " + peak14);
            }
        }

        views.setTextViewText(R.id.widget_updated, updatedText);
        views.setTextColor(R.id.widget_updated, updatedColor);
        return views;
    }

    private static RemoteViews renderToolsViews(Context context, JSONObject snapshot, boolean hasData,
                                                WidgetLayoutPolicy.Size size, float fontScale, String datePart,
                                                String updatedText, int updatedColor) {
        int layoutId = size == WidgetLayoutPolicy.Size.SMALL ? R.layout.widget_tools_small
                : size == WidgetLayoutPolicy.Size.LARGE ? R.layout.widget_tools_large
                : R.layout.widget_tools_medium;
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
        JSONArray clients = snapshot.optJSONArray("topClients");
        int count = hasData && clients != null ? clients.length() : 0;
        int maxRows = size == WidgetLayoutPolicy.Size.SMALL ? 2
                : size == WidgetLayoutPolicy.Size.LARGE ? 4 : 3;
        String todayTok = hasData ? snapshot.optString("tokens", "—") : "—";

        views.setViewVisibility(R.id.widget_tools_empty, count == 0 ? View.VISIBLE : View.GONE);
        for (int i = 0; i < maxRows; i++) {
            if (i >= count) {
                views.setViewVisibility(TOOL_ROW_IDS[i], View.GONE);
                continue;
            }
            JSONObject item = clients.optJSONObject(i);
            if (item == null) {
                views.setViewVisibility(TOOL_ROW_IDS[i], View.GONE);
                continue;
            }
            views.setViewVisibility(TOOL_ROW_IDS[i], View.VISIBLE);
            String label = item.optString("label", "其他");
            String tokens = item.optString("tokens", "—");
            int pct = Math.max(0, Math.min(100, item.optInt("percent", 0)));
            views.setTextViewText(TOOL_LABEL_IDS[i], label);
            views.setTextViewText(TOOL_VALUE_IDS[i], WidgetLayoutPolicy.toolShareText(size, fontScale, tokens, pct));
            views.setProgressBar(TOOL_BAR_IDS[i], 100, pct, false);
        }

        if (size == WidgetLayoutPolicy.Size.SMALL) {
            boolean showTotal = hasData && !"—".equals(todayTok) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_tools_total, showTotal ? View.VISIBLE : View.GONE);
            if (showTotal) {
                views.setTextViewText(R.id.widget_tools_total, todayTok);
            }
        } else if (size == WidgetLayoutPolicy.Size.MEDIUM) {
            boolean showPill = hasData && !"—".equals(todayTok) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_period, showPill ? View.VISIBLE : View.GONE);
            if (showPill) {
                views.setTextViewText(R.id.widget_period, datePart.isEmpty() ? todayTok : datePart + " · " + todayTok);
            }
            String cache = hasData ? snapshot.optString("cache", "—") : "—";
            boolean showCache = hasData && !"—".equals(cache) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_cache_footer, showCache ? View.VISIBLE : View.GONE);
            if (showCache) {
                views.setTextViewText(R.id.widget_cache_footer, "缓存 " + cache);
            }
        } else if (size == WidgetLayoutPolicy.Size.LARGE) {
            int activeCount = snapshot.has("activeToolsCount") ? snapshot.optInt("activeToolsCount", count) : count;
            boolean showBadge = hasData && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_tools_badge, showBadge ? View.VISIBLE : View.GONE);
            if (showBadge) {
                String badge = activeCount > 0
                        ? (datePart.isEmpty() ? activeCount + " 个工具" : datePart + " · " + activeCount + " 个工具")
                        : datePart;
                views.setTextViewText(R.id.widget_tools_badge, badge);
            }
            views.setTextViewText(R.id.widget_input_tokens, hasData ? snapshot.optString("inputTokens", "—") : "—");
            views.setTextViewText(R.id.widget_output_tokens, hasData ? snapshot.optString("outputTokens", "—") : "—");
            views.setTextViewText(R.id.widget_cache, hasData ? snapshot.optString("cache", "—") : "—");
            boolean showTotal = hasData && !"—".equals(todayTok) && !WidgetLayoutPolicy.isLargeFont(fontScale);
            views.setViewVisibility(R.id.widget_tools_total, showTotal ? View.VISIBLE : View.GONE);
            if (showTotal) {
                views.setTextViewText(R.id.widget_tools_total, "今日 " + todayTok);
            }
        }

        views.setTextViewText(R.id.widget_updated, updatedText);
        views.setTextColor(R.id.widget_updated, updatedColor);
        return views;
    }

    private static void bindQuotaRow(RemoteViews views, JSONArray quotas, int index, int rowId,
                                     int labelId, int valueId, int barOkId, int barWarnId, int barDangerId,
                                     boolean hasData, WidgetLayoutPolicy.Size size, float fontScale) {
        if (!hasData || quotas == null || index >= quotas.length()) {
            views.setViewVisibility(rowId, View.GONE);
            return;
        }
        JSONObject item = quotas.optJSONObject(index);
        if (item == null) {
            views.setViewVisibility(rowId, View.GONE);
            return;
        }
        views.setViewVisibility(rowId, View.VISIBLE);
        views.setTextViewText(labelId, item.optString("label", "配额"));
        int pct = Math.max(0, Math.min(100, item.optInt("percent", 0)));
        boolean warn = item.optBoolean("warn", false);
        boolean exhausted = WidgetLayoutPolicy.isQuotaExhausted(pct);
        boolean showWarn = !exhausted && (warn || WidgetLayoutPolicy.isQuotaWarning(pct));
        boolean showOk = !exhausted && !showWarn;
        views.setTextViewText(valueId, WidgetLayoutPolicy.quotaValueText(size, fontScale, item.optString("value", pct + "%")));
        int valueColor = exhausted ? Color.rgb(249, 164, 176)
                : showWarn ? Color.rgb(241, 217, 115)
                : Color.rgb(115, 189, 245);
        views.setTextColor(valueId, valueColor);
        views.setViewVisibility(barOkId, showOk ? View.VISIBLE : View.GONE);
        views.setViewVisibility(barWarnId, showWarn ? View.VISIBLE : View.GONE);
        views.setViewVisibility(barDangerId, exhausted ? View.VISIBLE : View.GONE);
        views.setProgressBar(exhausted ? barDangerId : showWarn ? barWarnId : barOkId, 100, pct, false);
    }

    private static String formatTopClients(JSONArray topClients) {
        if (topClients == null || topClients.length() == 0) return "—";
        StringBuilder sb = new StringBuilder();
        int limit = Math.min(3, topClients.length());
        for (int i = 0; i < limit; i++) {
            JSONObject item = topClients.optJSONObject(i);
            if (item == null) continue;
            if (sb.length() > 0) sb.append(" · ");
            sb.append(item.optString("label", "其他")).append(' ').append(item.optString("tokens", "0"));
        }
        return sb.length() == 0 ? "—" : sb.toString();
    }

    private static void bindOpenAppIntent(Context context, RemoteViews views) {
        PendingIntent open = PendingIntent.getActivity(context, 80, new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_card, open);
    }

    static void handleUpdate(Context context) {
        renderAll(context);
        UsageWidgetRefreshService.schedule(context);
    }

    static void handleDisabled(Context context) {
        if (!hasAnyWidgets(context)) UsageWidgetStore.clear(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        handleUpdate(context);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        renderAll(context);
    }

    @Override public void onDisabled(Context context) {
        handleDisabled(context);
    }
}
