package com.tokenmonitor.android;

public final class WidgetPolicyChecks {
    private static int checks;

    private static void check(boolean condition) {
        if (!condition) throw new AssertionError("Widget policy check " + (checks + 1) + " failed");
        checks++;
    }

    public static void main(String[] args) {
        check("Gemini CLI".equals(WidgetLayoutPolicy.clientLabel("gemini")));
        check("Gemini".equals(WidgetLayoutPolicy.providerLabel("gemini", "")));
        check("Gemini".equals(WidgetLayoutPolicy.providerLabel("gemini", "web")));
        check("Hermes Agent".equals(WidgetLayoutPolicy.clientLabel("hermes")));
        check("Hermes".equals(WidgetLayoutPolicy.providerLabel("hermes", "oauth")));
        check("月度".equals(WidgetLayoutPolicy.windowLabel("hermes", "billing", "Monthly")));
        check("大模型".equals(WidgetLayoutPolicy.windowLabel("hermes", "billing", "Large models")));
        check("月度额度".equals(WidgetLayoutPolicy.windowLabel("hermes", "billing", "Monthly credits")));
        check("账期".equals(WidgetLayoutPolicy.windowLabel("hermes", "billing", "Untrusted Custom")));
        check("Mistral Vibe".equals(WidgetLayoutPolicy.clientLabel("mistral")));
        check("Mistral".equals(WidgetLayoutPolicy.providerLabel("mistral", "web")));
        check("Prime Agent".equals(WidgetLayoutPolicy.clientLabel("prime-agent")));
        check("Jcode".equals(WidgetLayoutPolicy.clientLabel("jcode")));
        check("Junie".equals(WidgetLayoutPolicy.clientLabel("junie")));
        check("Junie".equals(WidgetLayoutPolicy.providerLabel("junie", "")));
        check("OpenCodeReview".equals(WidgetLayoutPolicy.clientLabel("opencodereview")));
        check("OpenCodeReview".equals(WidgetLayoutPolicy.providerLabel("opencodereview", "")));
        check("Qoder".equals(WidgetLayoutPolicy.clientLabel("qoder")));
        check("Qoder CN".equals(WidgetLayoutPolicy.clientLabel("qodercn")));
        check("OpenClaw".equals(WidgetLayoutPolicy.clientLabel("openclaw")));
        check("OpenClaw".equals(WidgetLayoutPolicy.providerLabel("openclaw", "")));
        check("Amp".equals(WidgetLayoutPolicy.clientLabel("amp")));
        check("Factory Droid".equals(WidgetLayoutPolicy.clientLabel("droid")));
        check("Qwen".equals(WidgetLayoutPolicy.clientLabel("qwen")));
        check("Grok Build".equals(WidgetLayoutPolicy.clientLabel("grok")));
        check("GitHub Copilot".equals(WidgetLayoutPolicy.clientLabel("copilot")));
        check("Pi".equals(WidgetLayoutPolicy.clientLabel("pi")));
        check("Oh My Pi".equals(WidgetLayoutPolicy.clientLabel("omp")));
        check("OmO Native".equals(WidgetLayoutPolicy.clientLabel("senpi")));
        check("OmO Native".equals(WidgetLayoutPolicy.providerLabel("senpi", "")));
        check("Goose".equals(WidgetLayoutPolicy.clientLabel("goose")));
        check("Kilo".equals(WidgetLayoutPolicy.clientLabel("kilo")));
        check("Xiaomi MiMo".equals(WidgetLayoutPolicy.clientLabel("mimo")));
        check("ZCode".equals(WidgetLayoutPolicy.clientLabel("zcode")));
        check("CodeBuddy".equals(WidgetLayoutPolicy.clientLabel("codebuddy")));
        check("Proma".equals(WidgetLayoutPolicy.clientLabel("proma")));
        check("CatPaw".equals(WidgetLayoutPolicy.clientLabel("catpaw")));
        check("Reasonix".equals(WidgetLayoutPolicy.clientLabel("reasonix")));
        check("DeepSeek Harness".equals(WidgetLayoutPolicy.clientLabel("dsh")));
        check("Cherry Studio".equals(WidgetLayoutPolicy.clientLabel("cherrystudio")));
        check("LM Studio".equals(WidgetLayoutPolicy.clientLabel("lmstudio")));
        check("Unsloth".equals(WidgetLayoutPolicy.clientLabel("unsloth")));
        check("fx".equals(WidgetLayoutPolicy.clientLabel("fx")));
        check("Raven".equals(WidgetLayoutPolicy.clientLabel("raven")));
        check("Augment Code".equals(WidgetLayoutPolicy.clientLabel("augment")));
        check("Factory Droid".equals(WidgetLayoutPolicy.clientLabel(" DROID ")));
        check("其他".equals(WidgetLayoutPolicy.clientLabel(null)));
        check("其他".equals(WidgetLayoutPolicy.clientLabel("arbitrary-user-string")));

        check(!WidgetLayoutPolicy.isQuotaWarning(0));
        check(!WidgetLayoutPolicy.isQuotaWarning(80));
        check(WidgetLayoutPolicy.isQuotaWarning(81));
        check(WidgetLayoutPolicy.isQuotaWarning(100));
        check(!WidgetLayoutPolicy.isQuotaExhausted(99));
        check(WidgetLayoutPolicy.isQuotaExhausted(100));
        check("MiniMax Code".equals(WidgetLayoutPolicy.providerLabel("minimax", "oauth")));
        check("MiniMax API".equals(WidgetLayoutPolicy.providerLabel("minimax", "api")));
        check("MiniMax".equals(WidgetLayoutPolicy.providerLabel("minimax", "")));
        check("MiniMax Code".equals(WidgetLayoutPolicy.providerLabel("mcode", "")));
        check("视频".equals(WidgetLayoutPolicy.windowLabel("minimax", "weekly", "Video")));
        check("周度".equals(WidgetLayoutPolicy.windowLabel("other", "weekly", "Video")));
        check("Standard".equals(WidgetLayoutPolicy.windowLabel("notion", "billing", "Standard")));
        check("Select".equals(WidgetLayoutPolicy.windowLabel("notion", "billing", "Select")));
        check("账期".equals(WidgetLayoutPolicy.windowLabel("notion", "billing", "Untrusted Custom")));
        check("OpenDesign".equals(WidgetLayoutPolicy.providerLabel("opendesign", "web")));
        check("Alibaba Cloud".equals(WidgetLayoutPolicy.providerLabel("alibaba", "cli")));
        check("GLM".equals(WidgetLayoutPolicy.providerLabel("zai", "api")));
        check("Kimi".equals(WidgetLayoutPolicy.providerLabel("kimi", "web")));
        check("Factory Droid".equals(WidgetLayoutPolicy.providerLabel("factory", "web")));
        check("Volcengine".equals(WidgetLayoutPolicy.providerLabel("volcengine", "api")));
        check("Trae CN".equals(WidgetLayoutPolicy.providerLabel("trae", "web")));
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.COMPACT, 0, 0) == WidgetLayoutPolicy.Size.COMPACT_BAR);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.COMPACT, 110, 56) == WidgetLayoutPolicy.Size.COMPACT_BAR);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.COMPACT, 140, 120) == WidgetLayoutPolicy.Size.SMALL);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.COMPACT, 260, 180) == WidgetLayoutPolicy.Size.MEDIUM);

        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TODAY, 0, 0) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TODAY, 140, 120) == WidgetLayoutPolicy.Size.SMALL);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TODAY, 250, 180) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TODAY, 280, 250) == WidgetLayoutPolicy.Size.LARGE);

        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.PERIODS, 0, 0) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.PERIODS, 140, 115) == WidgetLayoutPolicy.Size.SMALL);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.PERIODS, 250, 140) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.PERIODS, 260, 240) == WidgetLayoutPolicy.Size.LARGE);

        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.QUOTA, 0, 0) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.QUOTA, 140, 120) == WidgetLayoutPolicy.Size.SMALL);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.QUOTA, 250, 160) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.QUOTA, 260, 240) == WidgetLayoutPolicy.Size.LARGE);

        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TREND, 0, 0) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TREND, 140, 115) == WidgetLayoutPolicy.Size.SMALL);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TREND, 250, 140) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TREND, 260, 240) == WidgetLayoutPolicy.Size.LARGE);

        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TOOLS, 0, 0) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TOOLS, 140, 120) == WidgetLayoutPolicy.Size.SMALL);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TOOLS, 250, 160) == WidgetLayoutPolicy.Size.MEDIUM);
        check(WidgetLayoutPolicy.selectSize(WidgetLayoutPolicy.Kind.TOOLS, 260, 240) == WidgetLayoutPolicy.Size.LARGE);

        check("今".equals(WidgetLayoutPolicy.weekdayShortLabel(3, true)));
        check("一".equals(WidgetLayoutPolicy.weekdayShortLabel(1, false)));
        check("日".equals(WidgetLayoutPolicy.weekdayShortLabel(7, false)));
        check("—".equals(WidgetLayoutPolicy.weekdayShortLabel(0, false)));
        check(WidgetLayoutPolicy.shouldShowCompactBarExtra(140, 1.0f));
        check(!WidgetLayoutPolicy.shouldShowCompactBarExtra(115, 1.0f));
        check(!WidgetLayoutPolicy.shouldShowCompactBarExtra(140, 1.3f));
        check(WidgetLayoutPolicy.shouldShowTrendBarValues(1.0f));
        check(!WidgetLayoutPolicy.shouldShowTrendBarValues(1.3f));
        check("1.9M · 67%".equals(WidgetLayoutPolicy.toolShareText(WidgetLayoutPolicy.Size.MEDIUM, 1.3f, "1.9M", 67)));
        check("1.9M · 67%".equals(WidgetLayoutPolicy.toolShareText(WidgetLayoutPolicy.Size.SMALL, 1.0f, "1.9M", 67)));
        check("67%".equals(WidgetLayoutPolicy.toolShareText(WidgetLayoutPolicy.Size.SMALL, 1.3f, "1.9M", 67)));

        check("0".equals(WidgetLayoutPolicy.compact(0)));
        check("999".equals(WidgetLayoutPolicy.compact(999)));
        check("1.3K".equals(WidgetLayoutPolicy.compact(1250)));
        check("1M".equals(WidgetLayoutPolicy.compact(999_999)));
        check("2.8M".equals(WidgetLayoutPolicy.compact(2_840_000)));
        check("1B".equals(WidgetLayoutPolicy.compact(999_999_999)));
        check("—".equals(WidgetLayoutPolicy.compact(-1)));
        check("—".equals(WidgetLayoutPolicy.compact(Double.NaN)));
        check("—".equals(WidgetLayoutPolicy.compact(Double.POSITIVE_INFINITY)));

        check("—".equals(WidgetLayoutPolicy.moneyUsd(null)));
        check("—".equals(WidgetLayoutPolicy.moneyUsd(-0.01)));
        check("—".equals(WidgetLayoutPolicy.moneyUsd(Double.NaN)));
        check("$0.00".equals(WidgetLayoutPolicy.moneyUsd(0.0)));
        check("$12.46".equals(WidgetLayoutPolicy.moneyUsd(12.456)));
        check("$1,234.56".equals(WidgetLayoutPolicy.moneyUsd(1234.56)));
        check("$1,000,000.00".equals(WidgetLayoutPolicy.moneyUsd(1000000.0)));

        check("Claude".equals(WidgetLayoutPolicy.providerLabel("claude", null)));
        check("Claude".equals(WidgetLayoutPolicy.clientLabel("claude")));
        check("OpenCode".equals(WidgetLayoutPolicy.providerLabel("opencode", "oauth")));
        check("Grok".equals(WidgetLayoutPolicy.providerLabel("grok", "cli")));
        check("Codex".equals(WidgetLayoutPolicy.providerLabel(" CODEX ", null)));
        check("Hark".equals(WidgetLayoutPolicy.providerLabel("hark", "web")));
        check("Qoder".equals(WidgetLayoutPolicy.providerLabel("qoder", "web")));
        check("Qoder".equals(WidgetLayoutPolicy.providerLabel("qodercn", "web")));
        check("Muse".equals(WidgetLayoutPolicy.providerLabel("muse", "web")));
        check("Muse Code".equals(WidgetLayoutPolicy.providerLabel("muse", "cli")));
        check("其他".equals(WidgetLayoutPolicy.providerLabel("user@example.com", null)));
        check("其他".equals(WidgetLayoutPolicy.providerLabel("private-workspace", null)));
        check("其他".equals(WidgetLayoutPolicy.providerLabel(null, null)));

        check("会话".equals(WidgetLayoutPolicy.windowLabel("session")));
        check("周度".equals(WidgetLayoutPolicy.windowLabel("weekly")));
        check("每日".equals(WidgetLayoutPolicy.windowLabel("daily")));
        check("月度".equals(WidgetLayoutPolicy.windowLabel("monthly")));
        check("账期".equals(WidgetLayoutPolicy.windowLabel("billing")));
        check("额度".equals(WidgetLayoutPolicy.windowLabel("credits")));
        check("配额".equals(WidgetLayoutPolicy.windowLabel("custom-tier-name")));
        check("配额".equals(WidgetLayoutPolicy.windowLabel(null)));

        check(WidgetLayoutPolicy.quotaUsedPercent(50.0, null, null, null, null, null, false) == null);
        check(Integer.valueOf(72).equals(WidgetLayoutPolicy.quotaUsedPercent(72.4, null, null, null, null, null, true)));
        check(Integer.valueOf(85).equals(WidgetLayoutPolicy.quotaUsedPercent(null, 14.6, null, null, null, null, null)));
        check(Integer.valueOf(75).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 250.0, null, 750.0, true)));
        check(Integer.valueOf(90).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", null, 100.0, 900.0, true)));
        check(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", null, null, 50.0, true) == null);
        check(Integer.valueOf(100).equals(WidgetLayoutPolicy.quotaUsedPercent(135.0, null, null, null, null, null, true)));
        check(Integer.valueOf(0).equals(WidgetLayoutPolicy.quotaUsedPercent(-5.0, null, null, null, null, null, true)));
        check(Integer.valueOf(100).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 0.0, null, null, true)));
        check(Integer.valueOf(100).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", null, 0.0, null, null)));
        check(Integer.valueOf(100).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", -5.0, 50.0, null, true)));
        check(Integer.valueOf(0).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 30.0, null, null, true)));
        check(Integer.valueOf(25).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 30.0, 50.0, 10.0, true)));
        check(Integer.valueOf(25).equals(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", null, 30.0, 10.0, true)));
        check(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 0.0, 0.0, 0.0, false) == null);
        check(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", Double.NaN, null, 10.0, true) == null);
        check(Integer.valueOf(25).equals(WidgetLayoutPolicy.quotaUsedPercent(25.0, null, "credits", 0.0, null, null, true)));
        check(Integer.valueOf(60).equals(WidgetLayoutPolicy.quotaUsedPercent(null, 40.0, "credits", 0.0, null, null, true)));
        check(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 125.5, null, null, false) == null);
        check(WidgetLayoutPolicy.quotaUsedPercent(null, null, "credits", 0.0, null, null, false) == null);

        java.time.LocalDate today = java.time.LocalDate.parse("2026-11-04");
        java.util.Map<String, Double> sparse = new java.util.HashMap<>();
        sparse.put("2026-10-01", 100.0);
        sparse.put("2026-10-15", 200.0);
        sparse.put("2026-11-02", 10.0);
        sparse.put("2026-11-04", 5.0);
        WidgetLayoutPolicy.HistorySummary history = WidgetLayoutPolicy.history(sparse, today);
        check(history.recentDays == 2 && history.sevenDayDays == 2);
        check(Double.valueOf(15).equals(history.sevenDayTokens));
        check(Double.valueOf(10).equals(history.peakDayTokens));
        check(Double.valueOf(10).equals(history.sevenDayPeakTokens));
        check(Double.valueOf(7.5).equals(history.sevenDayAvgTokens));
        check(history.sevenDayBars.size() == 7);
        check(!history.sevenDayBars.get(0).recorded && history.sevenDayBars.get(0).heightPct == 0);
        check(history.sevenDayBars.get(4).recorded && history.sevenDayBars.get(4).heightPct == 100);
        check(history.sevenDayBars.get(6).recorded && history.sevenDayBars.get(6).isToday && history.sevenDayBars.get(6).heightPct == 50);
        sparse.put("2026-10-22", 50.0);
        sparse.put("2026-10-28", 20.0);
        sparse.put("2026-10-29", 3.0);
        sparse.put("2026-11-05", 1000.0);
        sparse.put("2026-11-31", 1000.0);
        sparse.put("2026-11-03", -1.0);
        sparse.put("invalid", 1000.0);
        history = WidgetLayoutPolicy.history(sparse, today);
        check(history.recentDays == 5 && history.sevenDayDays == 3);
        check(Double.valueOf(18).equals(history.sevenDayTokens));
        check(Double.valueOf(50).equals(history.peakDayTokens));
        check(Double.valueOf(10).equals(history.sevenDayPeakTokens));
        check(Double.valueOf(6).equals(history.sevenDayAvgTokens));
        check(history.sevenDayBars.get(0).recorded && history.sevenDayBars.get(0).heightPct == 30);
        history = WidgetLayoutPolicy.history(java.util.Map.of("2026-10-28", 20.0), today);
        check(history.sevenDayTokens == null && history.sevenDayDays == 0);
        check(history.sevenDayPeakTokens == null && history.sevenDayAvgTokens == null);
        check(Double.valueOf(20).equals(history.peakDayTokens));
        check(history.sevenDayBars.stream().noneMatch(b -> b.recorded));
        history = WidgetLayoutPolicy.history(java.util.Map.of("2026-10-21", 20.0), today);
        check(history.sevenDayTokens == null && history.peakDayTokens == null && history.recentDays == 0);
        history = WidgetLayoutPolicy.history(java.util.Map.of("2026-11-04", 0.0), today);
        check(Double.valueOf(0).equals(history.sevenDayTokens) && history.sevenDayDays == 1);
        check(Double.valueOf(0).equals(history.sevenDayAvgTokens));
        check(history.sevenDayBars.get(6).recorded && history.sevenDayBars.get(6).heightPct == 0);
        history = WidgetLayoutPolicy.history(java.util.Map.of("2024-02-29", 5.0), java.time.LocalDate.parse("2024-03-01"));
        check(Double.valueOf(5).equals(history.sevenDayTokens));
        check(history.sevenDayBars.get(5).recorded && history.sevenDayBars.get(5).heightPct == 100);

        check(!WidgetLayoutPolicy.isLargeFont(1.0f));
        check(!WidgetLayoutPolicy.isLargeFont(1.15f));
        check(WidgetLayoutPolicy.isLargeFont(1.2f));
        check(WidgetLayoutPolicy.isLargeFont(1.3f));
        check(WidgetLayoutPolicy.isLargeFont(1.5f));
        check(!WidgetLayoutPolicy.isLargeFont(Float.NaN));

        check(!WidgetLayoutPolicy.shouldHideTokenUnit(WidgetLayoutPolicy.Size.SMALL, 1.0f));
        check(WidgetLayoutPolicy.shouldHideTokenUnit(WidgetLayoutPolicy.Size.SMALL, 1.3f));
        check(!WidgetLayoutPolicy.shouldHideTokenUnit(WidgetLayoutPolicy.Size.MEDIUM, 1.3f));

        check(!WidgetLayoutPolicy.shouldUseCompactQuotaValue(WidgetLayoutPolicy.Size.SMALL, 1.0f));
        check(WidgetLayoutPolicy.shouldUseCompactQuotaValue(WidgetLayoutPolicy.Size.SMALL, 1.3f));
        check(!WidgetLayoutPolicy.shouldUseCompactQuotaValue(WidgetLayoutPolicy.Size.MEDIUM, 1.3f));
        check("88% 已用".equals(WidgetLayoutPolicy.quotaValueText(WidgetLayoutPolicy.Size.SMALL, 1.0f, "88%")));
        check("88%".equals(WidgetLayoutPolicy.quotaValueText(WidgetLayoutPolicy.Size.SMALL, 1.3f, "88%")));
        check("88% 已用".equals(WidgetLayoutPolicy.quotaValueText(WidgetLayoutPolicy.Size.MEDIUM, 1.3f, "88%")));

        check(WidgetLayoutPolicy.shouldUseCompactCostLabel(WidgetLayoutPolicy.Kind.TODAY, WidgetLayoutPolicy.Size.MEDIUM, 1.3f));
        check(!WidgetLayoutPolicy.shouldUseCompactCostLabel(WidgetLayoutPolicy.Kind.TODAY, WidgetLayoutPolicy.Size.MEDIUM, 1.0f));
        check(WidgetLayoutPolicy.shouldUseCompactQuotaBrand(WidgetLayoutPolicy.Size.MEDIUM, 1.0f));
        check(!WidgetLayoutPolicy.shouldUseCompactQuotaBrand(WidgetLayoutPolicy.Size.LARGE, 1.0f));
        check(WidgetLayoutPolicy.shouldUseCompactQuotaBrand(WidgetLayoutPolicy.Size.LARGE, 1.3f));

        check("今日".equals(WidgetLayoutPolicy.compactBarPeriodText(115, 1.0f, true, false, "11-04", "今日用量", "今日", "刷新失败")));
        check("11-04 · 今日".equals(WidgetLayoutPolicy.compactBarPeriodText(140, 1.0f, true, false, "11-04", "今日用量", "今日", "刷新失败")));
        check("11-04 今日".equals(WidgetLayoutPolicy.compactBarPeriodText(140, 1.3f, true, false, "11-04", "今日用量", "今日", "刷新失败")));
        check("今日".equals(WidgetLayoutPolicy.compactBarPeriodText(140, 1.5f, true, false, "11-04", "今日用量", "今日", "刷新失败")));
        check("刷新失败".equals(WidgetLayoutPolicy.compactBarPeriodText(115, 1.3f, true, true, "11-04", "今日用量", "今日", "刷新失败")));

        check("上次读取 · 11-04 00:00".equals(WidgetLayoutPolicy.footerText(WidgetLayoutPolicy.Size.SMALL, 1.0f, true, false, false, true, "上次读取", "更新", "11-04 00:00")));
        check("更新 11-04 00:00".equals(WidgetLayoutPolicy.footerText(WidgetLayoutPolicy.Size.SMALL, 1.3f, true, false, false, true, "上次读取", "更新", "11-04 00:00")));
        check("上次读取 · 11-04 00:00".equals(WidgetLayoutPolicy.footerText(WidgetLayoutPolicy.Size.MEDIUM, 1.3f, true, false, false, true, "上次读取", "更新", "11-04 00:00")));

        // v0.115.0 (#2339): respect plugin creditsDisplay ('percent' uses limit denominator, 'balance' omits bar).
        check(Integer.valueOf(75).equals(WidgetLayoutPolicy.quotaUsedPercent(
                null, null, "credits", 25.0, null, 0.0, true, "percent", 100.0)));
        check(WidgetLayoutPolicy.quotaUsedPercent(
                null, null, "credits", 25.0, null, 0.0, true, "balance", 100.0) == null);
        check(WidgetLayoutPolicy.quotaUsedPercent(
                null, null, "credits", 125.0, null, 0.0, true, "percent", 100.0) == null);
        check(WidgetLayoutPolicy.quotaUsedPercent(
                null, null, "credits", 25.0, null, 0.0, false, "percent", 100.0) == null);

        System.out.println(checks + " widget policy checks passed");
    }
}
