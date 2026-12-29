package com.tokenmonitor.android;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Pure, bounded formatting and responsive breakpoint rules for home screen widgets. */
final class WidgetLayoutPolicy {
    enum Kind { TODAY, COMPACT, PERIODS, QUOTA, TREND, TOOLS }
    enum Size { COMPACT_BAR, SMALL, MEDIUM, LARGE }

    private WidgetLayoutPolicy() { }

    static Size selectSize(Kind kind, int widthDp, int heightDp) {
        if (kind == Kind.COMPACT) {
            if (widthDp >= 250 && heightDp >= 165) return Size.MEDIUM;
            if (widthDp >= 130 && heightDp >= 115) return Size.SMALL;
            return Size.COMPACT_BAR;
        }
        if (widthDp <= 0 || heightDp <= 0) return Size.MEDIUM;
        if (kind == Kind.TODAY) {
            if (widthDp < 220 || heightDp < 145) return Size.SMALL;
            if (widthDp >= 250 && heightDp >= 235) return Size.LARGE;
            return Size.MEDIUM;
        }
        if (kind == Kind.PERIODS || kind == Kind.TREND) {
            if (widthDp < 215 || heightDp < 125) return Size.SMALL;
            if (widthDp >= 240 && heightDp >= 225) return Size.LARGE;
            return Size.MEDIUM;
        }
        if (widthDp < 220 || heightDp < 145) return Size.SMALL;
        if (widthDp >= 240 && heightDp >= 225) return Size.LARGE;
        return Size.MEDIUM;
    }

    static boolean isLargeFont(float fontScale) {
        return Float.isFinite(fontScale) && fontScale >= 1.2f;
    }

    static boolean shouldHideTokenUnit(Size size, float fontScale) {
        return size == Size.SMALL && isLargeFont(fontScale);
    }

    static boolean shouldUseCompactQuotaValue(Size size, float fontScale) {
        return size == Size.SMALL && isLargeFont(fontScale);
    }

    static boolean shouldUseCompactCostLabel(Kind kind, Size size, float fontScale) {
        return kind == Kind.TODAY && size == Size.MEDIUM && isLargeFont(fontScale);
    }

    static boolean shouldUseCompactQuotaBrand(Size size, float fontScale) {
        return size == Size.MEDIUM || isLargeFont(fontScale);
    }

    static boolean shouldShowCompactBarExtra(int widthDp, float fontScale) {
        return widthDp >= 136 && !isLargeFont(fontScale);
    }

    static boolean shouldShowTrendBarValues(float fontScale) {
        return !isLargeFont(fontScale);
    }

    static String toolShareText(Size size, float fontScale, String tokens, int percent) {
        if (size == Size.SMALL && isLargeFont(fontScale)) return percent + "%";
        return tokens + " · " + percent + "%";
    }

    static String weekdayShortLabel(int isoDayOfWeek, boolean isToday) {
        if (isToday) return "今";
        return switch (isoDayOfWeek) {
            case 1 -> "一";
            case 2 -> "二";
            case 3 -> "三";
            case 4 -> "四";
            case 5 -> "五";
            case 6 -> "六";
            case 7 -> "日";
            default -> "—";
        };
    }

    static String compactBarPeriodText(int widthDp, float fontScale, boolean hasData,
                                       boolean showBarError, String datePart, String todayFull,
                                       String todayShort, String shortError) {
        if (!hasData) return (widthDp > 0 && widthDp < 130) || isLargeFont(fontScale) ? todayShort : todayFull;
        if (showBarError) {
            return (widthDp > 0 && widthDp < 130) || isLargeFont(fontScale)
                    ? shortError : datePart + " · " + shortError;
        }
        if (widthDp > 0 && widthDp < 130) return todayShort;
        if (Float.isFinite(fontScale) && fontScale >= 1.4f && widthDp > 0 && widthDp < 160) return todayShort;
        if (isLargeFont(fontScale)) return datePart + " " + todayShort;
        return datePart + " · " + todayShort;
    }

    static String periodHeaderText(Kind kind, Size size, float fontScale, boolean hasData,
                                   String datePart, String todayFull, String todayShort) {
        if (!hasData) return kind == Kind.PERIODS ? todayShort : todayFull;
        if (kind == Kind.PERIODS) {
            return isLargeFont(fontScale) ? datePart + " " + todayShort : datePart + " · " + todayShort;
        }
        if (kind == Kind.TODAY && size == Size.LARGE) {
            return isLargeFont(fontScale) ? datePart + " · " + todayShort : datePart + " · " + todayFull;
        }
        if (size == Size.SMALL) {
            return isLargeFont(fontScale) ? datePart + " " + todayShort : datePart + " · " + todayShort;
        }
        return isLargeFont(fontScale) ? datePart + " · " + todayShort : datePart + " · " + todayFull;
    }

    static String footerText(Size size, float fontScale, boolean connected, boolean failed,
                             boolean auth, boolean hasData, String status, String shortSnapshotLabel,
                             String timestamp) {
        if (!hasData) return status;
        if (size == Size.SMALL && isLargeFont(fontScale) && connected && !failed && !auth) {
            return shortSnapshotLabel + " " + timestamp;
        }
        return status + " · " + timestamp;
    }

    static String quotaValueText(Size size, float fontScale, String value) {
        if (shouldUseCompactQuotaValue(size, fontScale)) return value;
        return value + " 已用";
    }

    // Match the shared formatter's western units and rounded-unit promotion.
    static String compact(double value) {
        if (!Double.isFinite(value) || value < 0) return "—";
        double[] divisors = {1e3, 1e6, 1e9};
        String[] suffixes = {"K", "M", "B"};
        if (value < 1000) return String.format(Locale.US, "%.0f", value);
        int index = value >= 1e9 ? 2 : value >= 1e6 ? 1 : 0;
        double scaled = Math.round(value / divisors[index] * 10) / 10.0;
        if (scaled >= 1000 && index < 2) scaled = Math.round(value / divisors[++index] * 10) / 10.0;
        return String.format(Locale.US, "%.1f", scaled).replaceAll("\\.0$", "") + suffixes[index];
    }

    static String moneyUsd(Double value) {
        if (value == null || !Double.isFinite(value) || value < 0) return "—";
        return String.format(Locale.US, "$%,.2f", value);
    }

    /** Allowlist known provider IDs so custom or sensitive Hub strings never enter widget storage. */
    static String providerLabel(String provider, String source) {
        if (provider == null) return "其他";
        return switch (provider.trim().toLowerCase(Locale.ROOT)) {
            case "claude" -> "Claude";
            case "codex" -> "Codex";
            case "cursor" -> "Cursor";
            case "copilot" -> "Copilot";
            case "deepseek" -> "DeepSeek";
            case "opencode" -> "OpenCode";
            case "antigravity" -> "Antigravity";
            case "cline" -> "Cline";
            case "factory" -> "Factory Droid";
            case "kimi" -> "Kimi";
            case "grok" -> "Grok";
            case "zed" -> "Zed";
            case "commandcode" -> "Command Code";
            case "zai" -> "GLM";
            case "zaiteam" -> "GLM Team";
            case "kiro" -> "Kiro";
            case "workbuddy" -> "WorkBuddy";
            case "devin" -> "Devin";
            case "typesafe" -> "TypeSafe";
            case "openrouter" -> "OpenRouter";
            case "volcengine" -> "Volcengine";
            case "muse" -> "web".equalsIgnoreCase(source) ? "Muse" : "Muse Code";
            case "ollama" -> "Ollama";
            case "trae" -> "Trae CN";
            case "alibaba" -> "Alibaba Cloud";
            case "stepfun" -> "StepFun";
            case "notion" -> "Notion AI";
            case "manus" -> "Manus";
            case "minimax" -> "oauth".equals(source) ? "MiniMax Code" : "api".equals(source) ? "MiniMax API" : "MiniMax";
            case "mcode" -> "MiniMax Code";
            case "mistral" -> "Mistral";
            case "hark" -> "Hark";
            case "qoder", "qodercn" -> "Qoder";
            case "mimo" -> "MiMo";
            case "gemini" -> "Gemini";
            case "hermes" -> "Hermes";
            case "prime-agent" -> "Prime Agent";
            case "jcode" -> "Jcode";
            case "junie" -> "Junie";
            case "opencodereview" -> "OpenCodeReview";
            case "opendesign" -> "OpenDesign";
            case "thirdparty" -> "Third-party APIs";
            case "senpi" -> "OmO Native";
            case "openclaw" -> "OpenClaw";
            default -> "其他";
        };
    }

    static String windowLabel(String kind) {
        if (kind == null) return "配额";
        return switch (kind.trim()) {
            case "session" -> "会话";
            case "weekly" -> "周度";
            case "daily" -> "每日";
            case "monthly" -> "月度";
            case "billing" -> "账期";
            case "credits" -> "额度";
            default -> "配额";
        };
    }

    static String clientLabel(String client) {
        if (client == null) return "其他";
        return switch (client.trim().toLowerCase(Locale.ROOT)) {
            case "gemini" -> "Gemini CLI";
            case "hermes" -> "Hermes Agent";
            case "mistral" -> "Mistral Vibe";
            case "qodercn" -> "Qoder CN";
            case "openclaw" -> "OpenClaw";
            case "amp" -> "Amp";
            case "droid" -> "Factory Droid";
            case "qwen" -> "Qwen";
            case "grok" -> "Grok Build";
            case "copilot" -> "GitHub Copilot";
            case "pi" -> "Pi";
            case "omp" -> "Oh My Pi";
            case "senpi" -> "OmO Native";
            case "goose" -> "Goose";
            case "kilo" -> "Kilo";
            case "mimo" -> "Xiaomi MiMo";
            case "zcode" -> "ZCode";
            case "codebuddy" -> "CodeBuddy";
            case "proma" -> "Proma";
            case "catpaw" -> "CatPaw";
            case "reasonix" -> "Reasonix";
            case "dsh" -> "DeepSeek Harness";
            case "cherrystudio" -> "Cherry Studio";
            case "lmstudio" -> "LM Studio";
            case "unsloth" -> "Unsloth";
            case "fx" -> "fx";
            case "raven" -> "Raven";
            case "augment" -> "Augment Code";
            default -> providerLabel(client, "");
        };
    }

    /** Match MonitorModel.limitWarning: remaining < 20% (used > 80%) warns; remaining <= 0% (used >= 100%) is exhausted. */
    static final int QUOTA_WARNING_USED_PERCENT = 80;
    static final int QUOTA_EXHAUSTED_USED_PERCENT = 100;

    static boolean isQuotaWarning(int usedPercent) {
        return usedPercent > QUOTA_WARNING_USED_PERCENT;
    }

    static boolean isQuotaExhausted(int usedPercent) {
        return usedPercent >= QUOTA_EXHAUSTED_USED_PERCENT;
    }

    static String windowLabel(String provider, String kind, String label) {
        if ("minimax".equals(provider) && "Video".equals(label)) return "视频";
        if ("notion".equals(provider)) {
            if ("Standard".equals(label)) return "Standard";
            if ("Select".equals(label)) return "Select";
        }
        if ("hermes".equals(provider)) {
            if ("Monthly".equals(label)) return "月度";
            if ("Large models".equals(label)) return "大模型";
            if ("Monthly credits".equals(label)) return "月度额度";
        }
        return windowLabel(kind);
    }

    static final class DayBar {
        final int dayOfWeek;
        final boolean isToday;
        final boolean recorded;
        final Double tokens;
        final int heightPct;

        DayBar(int dayOfWeek, boolean isToday, boolean recorded, Double tokens, int heightPct) {
            this.dayOfWeek = dayOfWeek;
            this.isToday = isToday;
            this.recorded = recorded;
            this.tokens = tokens;
            this.heightPct = heightPct;
        }
    }

    static final class HistorySummary {
        final int recentDays, sevenDayDays;
        final Double sevenDayTokens, peakDayTokens, sevenDayPeakTokens, sevenDayAvgTokens;
        final List<DayBar> sevenDayBars;

        HistorySummary(int recentDays, int sevenDayDays, Double sevenDayTokens, Double peakDayTokens,
                       Double sevenDayPeakTokens, Double sevenDayAvgTokens, List<DayBar> sevenDayBars) {
            this.recentDays = recentDays;
            this.sevenDayDays = sevenDayDays;
            this.sevenDayTokens = sevenDayTokens;
            this.peakDayTokens = peakDayTokens;
            this.sevenDayPeakTokens = sevenDayPeakTokens;
            this.sevenDayAvgTokens = sevenDayAvgTokens;
            this.sevenDayBars = Collections.unmodifiableList(sevenDayBars);
        }
    }

    static HistorySummary history(Map<String, Double> daily, LocalDate today) {
        LocalDate start = today.minusDays(13), weekStart = today.minusDays(6);
        Map<LocalDate, Double> valid = new HashMap<>();
        int recentDays = 0, sevenDayDays = 0;
        double week = 0, peak = 0, weekPeak = 0;
        for (Map.Entry<String, Double> row : daily.entrySet()) {
            if (row.getKey() == null || !row.getKey().matches("\\d{4}-\\d{2}-\\d{2}")) continue;
            LocalDate date;
            try { date = LocalDate.parse(row.getKey()); }
            catch (java.time.format.DateTimeParseException ignored) { continue; }
            Double tokens = row.getValue();
            if (date.isBefore(start) || date.isAfter(today) || tokens == null || !Double.isFinite(tokens) || tokens < 0) continue;
            valid.merge(date, tokens, Math::max);
        }
        for (Map.Entry<LocalDate, Double> entry : valid.entrySet()) {
            double tokens = entry.getValue();
            recentDays++;
            peak = Math.max(peak, tokens);
            if (!entry.getKey().isBefore(weekStart)) {
                sevenDayDays++;
                week += tokens;
                weekPeak = Math.max(weekPeak, tokens);
            }
        }
        List<DayBar> bars = new ArrayList<>(7);
        for (int offset = 6; offset >= 0; offset--) {
            LocalDate date = today.minusDays(offset);
            boolean isToday = offset == 0;
            Double tokens = valid.get(date);
            boolean recorded = tokens != null;
            int heightPct = 0;
            if (recorded && tokens > 0 && weekPeak > 0) {
                heightPct = Math.max(8, Math.min(100, (int) Math.round(tokens / weekPeak * 100.0)));
            }
            bars.add(new DayBar(date.getDayOfWeek().getValue(), isToday, recorded, tokens, heightPct));
        }
        return new HistorySummary(
                recentDays,
                sevenDayDays,
                sevenDayDays > 0 ? week : null,
                recentDays > 0 ? peak : null,
                sevenDayDays > 0 ? weekPeak : null,
                sevenDayDays > 0 ? week / sevenDayDays : null,
                bars);
    }

    // Match the shared balance display: explicit percentages win, otherwise a
    // wallet is measured against its remaining funds plus observed month spend.
    static Integer quotaUsedPercent(Double usedPercent, Double remainingPercent, String metric,
                                    Double remaining, Double balanceAmount, Double monthSpend, Boolean showMeter) {
        return quotaUsedPercent(usedPercent, remainingPercent, metric, remaining, balanceAmount, monthSpend, showMeter, null, null);
    }

    static Integer quotaUsedPercent(Double usedPercent, Double remainingPercent, String metric,
                                    Double remaining, Double balanceAmount, Double monthSpend, Boolean showMeter,
                                    String creditsDisplay, Double limit) {
        if (Boolean.FALSE.equals(showMeter)) return null;
        if ("credits".equals(metric)) {
            if ("balance".equals(creditsDisplay)) return null;
            if ("percent".equals(creditsDisplay)) {
                Double amount = remaining != null && Double.isFinite(remaining) ? remaining : balanceAmount;
                if (limit == null || !Double.isFinite(limit) || limit <= 0
                        || amount == null || !Double.isFinite(amount) || amount < 0 || amount > limit) {
                    return null;
                }
                int clamped = (int) Math.round(Math.max(0.0, Math.min(100.0, 100.0 - (amount / limit) * 100.0)));
                return clamped;
            }
        }
        Double pct = null;
        if (usedPercent != null && Double.isFinite(usedPercent)) {
            pct = usedPercent;
        } else if (remainingPercent != null && Double.isFinite(remainingPercent)) {
            pct = 100.0 - remainingPercent;
        } else if ("credits".equals(metric)) {
            Double amount = remaining != null && Double.isFinite(remaining) ? remaining : balanceAmount;
            if (amount == null || !Double.isFinite(amount)) return null;
            double funds = Math.max(0, amount);
            double spend = monthSpend != null && Double.isFinite(monthSpend) ? Math.max(0, monthSpend) : 0;
            pct = funds == 0 ? 100.0 : 100.0 - funds / (funds + spend) * 100.0;
        }
        if (pct == null || !Double.isFinite(pct)) return null;
        int clamped = (int) Math.round(Math.max(0.0, Math.min(100.0, pct)));
        return clamped;
    }
}
