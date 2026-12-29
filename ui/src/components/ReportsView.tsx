import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  Code2,
  FileText,
  FolderGit2,
  Info,
  Laptop,
  Layers,
  MessageCircle,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { MonitorModel } from '../model/monitorModel';
import { reportErrorLabel } from '../reportsState';
import type { LimitProvider, ReportGranularity, ReportsState } from '../types/monitor';
import {
  clientName,
  clientTone,
  formatExact,
  formatShortTime,
  limitStatusLabel,
  providerName,
} from '../utils/formatters';
import { MarkdownRenderer } from './MarkdownRenderer';
import type { ReportWindowTab } from './ReportWindowDialog';
import {
  AnimatedCollapse,
  Badge,
  CopyButton,
  EmptyState,
  InlineAlert,
  MotionSection,
  ProgressMeter,
  SectionHeader,
  SegmentedControl,
  StatusBeacon,
} from './ui/Primitives';

interface ReportsViewProps {
  reports: ReportsState;
  providers?: LimitProvider[];
  connected: boolean;
  foreground: boolean;
  onBack: () => void;
  onSelectGranularity: (granularity: ReportGranularity) => void;
  onSelectPeriodKey: (granularity: ReportGranularity, periodKey: string) => void;
  onRefresh: (granularity: ReportGranularity, periodKey: string) => void;
  onOpenWindow: (tab: ReportWindowTab) => void;
  onCancel: () => void;
}

const GRANULARITY_TABS: Array<{ id: ReportGranularity; label: string }> = [
  { id: 'daily', label: '日报' },
  { id: 'weekly', label: '周报' },
  { id: 'monthly', label: '月报' },
];

const ATTRIBUTION_SOURCE_LABELS: Record<string, string> = {
  'live-period': '实时周期快照',
  'daily-snapshots': '逐日项目快照',
  'session-window': '会话时间窗归因',
  partial: '部分项目归因',
  none: '暂无项目归因',
};

const TIMELINE_COLLAPSED_LIMIT = 10;

function formatDeltaPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function formatDurationMs(ms: number): string {
  if (!ms || ms <= 0) return '—';
  const mins = Math.round(ms / 60000);
  if (mins < 1) return '< 1 分钟';
  if (mins < 60) return `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours} 小时 ${remMins} 分` : `${hours} 小时`;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  reports,
  providers = [],
  connected,
  foreground,
  onBack,
  onSelectGranularity,
  onSelectPeriodKey,
  onRefresh,
  onOpenWindow,
  onCancel,
}) => {
  const [viewMode, setViewMode] = useState<'structured' | 'markdown'>('structured');
  const [markdownSubMode, setMarkdownSubMode] = useState<'rendered' | 'source'>('rendered');
  const [showAllTimeline, setShowAllTimeline] = useState(false);

  const granTrackRef = useRef<HTMLDivElement | null>(null);
  const granBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [granIndicator, setGranIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });
  const syncGranIndicator = useCallback(() => {
    const activeEl = granBtnRefs.current[reports.granularity];
    if (!activeEl || activeEl.offsetWidth <= 0) {
      setGranIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    setGranIndicator((prev) =>
      prev.ready && prev.left === left && prev.width === width ? prev : { left, width, ready: true },
    );
  }, [reports.granularity]);

  useLayoutEffect(() => {
    syncGranIndicator();
    const track = granTrackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncGranIndicator());
    observer.observe(track);
    for (const tab of GRANULARITY_TABS) {
      const btn = granBtnRefs.current[tab.id];
      if (btn) observer.observe(btn);
    }
    return () => observer.disconnect();
  }, [syncGranIndicator]);

  const mdTrackRef = useRef<HTMLDivElement | null>(null);
  const mdBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [mdIndicator, setMdIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });
  const syncMdIndicator = useCallback(() => {
    const activeEl = mdBtnRefs.current[markdownSubMode];
    if (!activeEl || activeEl.offsetWidth <= 0) {
      setMdIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    setMdIndicator((prev) =>
      prev.ready && prev.left === left && prev.width === width ? prev : { left, width, ready: true },
    );
  }, [markdownSubMode]);

  useLayoutEffect(() => {
    if (viewMode !== 'markdown') return;
    syncMdIndicator();
    const track = mdTrackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncMdIndicator());
    observer.observe(track);
    for (const mode of ['rendered', 'source'] as const) {
      const btn = mdBtnRefs.current[mode];
      if (btn) observer.observe(btn);
    }
    return () => observer.disconnect();
  }, [viewMode, syncMdIndicator]);

  useEffect(() => {
    if (!foreground || !connected) return;
    onRefresh(reports.granularity, reports.periodKey || 'current');
    return () => {
      onCancel();
    };
    // Trigger on entry / connection / foreground changes via explicit callbacks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foreground, connected]);

  useEffect(() => {
    setShowAllTimeline(false);
  }, [reports.granularity, reports.periodKey]);

  const matchingArchiveItems = useMemo(
    () => reports.items.filter((item) => item.granularity === reports.granularity),
    [reports.items, reports.granularity],
  );

  const aiReadyArchiveCount = useMemo(
    () => matchingArchiveItems.filter((item) => item.hasAiAnalysis).length,
    [matchingArchiveItems],
  );

  const periodChoices = useMemo(() => {
    const choices: Array<{
      key: string;
      label: string;
      isCurrentOption?: boolean;
      hasAiAnalysis?: boolean;
    }> = [{ key: 'current', label: '当期实时', isCurrentOption: true }];
    const seen = new Set<string>(['current']);
    for (const item of matchingArchiveItems) {
      if (seen.has(item.periodKey)) continue;
      seen.add(item.periodKey);
      choices.push({
        key: item.periodKey,
        label: item.periodKey,
        hasAiAnalysis: Boolean(item.hasAiAnalysis),
      });
    }
    return choices;
  }, [matchingArchiveItems]);

  const periodStripRef = useRef<HTMLDivElement>(null);
  const [periodFadeRight, setPeriodFadeRight] = useState(false);

  const updatePeriodStripFade = useCallback(() => {
    const el = periodStripRef.current;
    if (!el) {
      setPeriodFadeRight(false);
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    setPeriodFadeRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updatePeriodStripFade();
    const el = periodStripRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updatePeriodStripFade());
    observer.observe(el);
    return () => observer.disconnect();
  }, [periodChoices.length, updatePeriodStripFade]);

  const report = reports.report;
  const isLoading = reports.detailLoading || reports.listLoading;
  const activeError =
    reports.detailError || (!report && reports.listError ? reports.listError : '');
  const activeGranularityLabel =
    GRANULARITY_TABS.find((t) => t.id === reports.granularity)?.label || reports.granularity;

  const thirdPartyProviders = useMemo(
    () =>
      providers.filter(
        (p) =>
          p.provider === 'thirdparty' ||
          (p.balance && p.balance.amount !== null && p.balance.amount !== undefined),
      ),
    [providers],
  );

  const timelineMaxTokens = useMemo(() => {
    if (!report?.timeline?.length) return 0;
    return Math.max(1, ...report.timeline.map((row) => row.tokens));
  }, [report]);

  const { olderTimelineRows, recentTimelineRows, hasCollapsibleTimeline } = useMemo(() => {
    const rows = report?.timeline || [];
    if (rows.length <= TIMELINE_COLLAPSED_LIMIT) {
      return {
        olderTimelineRows: [] as typeof rows,
        recentTimelineRows: rows,
        hasCollapsibleTimeline: false,
      };
    }
    return {
      olderTimelineRows: rows.slice(0, -TIMELINE_COLLAPSED_LIMIT),
      recentTimelineRows: rows.slice(-TIMELINE_COLLAPSED_LIMIT),
      hasCollapsibleTimeline: true,
    };
  }, [report]);

  const preferredWindowTab: ReportWindowTab =
    viewMode === 'markdown'
      ? 'rendered'
      : reports.aiAnalysis?.summaryMarkdown
        ? 'ai'
        : 'rendered';

  const reportAnimationKey = report
    ? `${reports.granularity}:${reports.periodKey || 'current'}:${report.reportId}`
    : `${reports.granularity}:${reports.periodKey || 'current'}:empty`;

  const renderOpenClawStatus = (stagger?: 1 | 2 | 3 | 4 | 5 | 6) => {
    if (!reports.integrations?.openclaw?.enabled) return null;
    const lastPush = reports.integrations.lastPush;
    return (
      <MotionSection as="div" stagger={stagger} variant="up">
        <InlineAlert
          id="reports-openclaw-status"
          tone="emerald"
          icon={<MessageCircle className="w-4 h-4" />}
          className="py-2 px-3"
          action={
            lastPush ? (
              <Badge
                tone={lastPush.ok ? 'success' : 'danger'}
                size="xs"
                dot
              >
                {lastPush.ok ? '已触达' : '待排查'}
              </Badge>
            ) : undefined
          }
        >
          <p className="font-semibold text-[var(--tm-success-text)] break-words leading-snug">
            OpenClaw 微信通道已接入 · {reports.integrations.openclaw.channel || 'openclaw-weixin'}
            {reports.integrations.openclaw.pushOnRollover ? '（周期自动推送）' : ''}
          </p>
          {lastPush && (
            <p className="text-[11px] text-[var(--tm-text-secondary)] tabular-nums mt-0.5 break-words">
              {lastPush.ok
                ? `最近推送成功 · ${formatShortTime(lastPush.at)}`
                : `最近推送失败：${lastPush.message || lastPush.error || 'error'}`}
            </p>
          )}
        </InlineAlert>
      </MotionSection>
    );
  };

  return (
    <div id="reports-view" className="space-y-3">
      {/* Unified Executive Control Header (consolidated to keep primary + secondary KPIs above the fold) */}
      <div className="glass-panel rounded-[16px] p-2.5 space-y-2 relative overflow-hidden">
        {isLoading && report && (
          <div
            aria-hidden="true"
            className="tm-skeleton absolute inset-x-0 top-0 h-[2px]"
          />
        )}

        {/* Row 1: Navigation + Window & Refresh Controls */}
        <div className="flex items-center justify-between gap-1.5">
          <button
            id="reports-back"
            type="button"
            onClick={onBack}
            className="tm-pressable min-h-[40px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-text-primary)] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[var(--tm-accent-text)]" aria-hidden="true" />
            <span>返回总览</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0 justify-end">
            <button
              id="reports-open-window"
              type="button"
              disabled={!connected && !report}
              onClick={() => onOpenWindow(preferredWindowTab)}
              className="tm-pressable min-h-[40px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-accent-text)] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>报告窗口</span>
            </button>

            <button
              id="reports-refresh"
              type="button"
              disabled={isLoading || !connected}
              aria-busy={isLoading || undefined}
              onClick={() => onRefresh(reports.granularity, reports.periodKey || 'current')}
              aria-label={isLoading ? '正在刷新分析报告' : '刷新分析报告'}
              className="tm-pressable min-h-[40px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-text-primary)] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isLoading ? 'animate-spin text-[var(--tm-accent)]' : 'text-[var(--tm-text-secondary)]'
                }`}
                aria-hidden="true"
              />
              <span>刷新</span>
            </button>
          </div>
        </div>

        {/* Row 2: Granularity SegmentedControl + Structured/Markdown View Switcher */}
        <div className="flex items-center gap-2">
          <div
            ref={granTrackRef}
            id="reports-granularity-tabs"
            role="tablist"
            aria-label="报告周期类型"
            className="tm-seg-track flex-1 min-w-0 p-[3px] rounded-[11px] flex gap-0.5"
          >
            {granIndicator.ready && (
              <span
                aria-hidden="true"
                style={{
                  width: `${granIndicator.width}px`,
                  transform: `translateX(${granIndicator.left}px)`,
                }}
                className="tm-seg-indicator top-[3px] bottom-[3px] left-0 rounded-[8px] motion-reduce:transition-none"
              />
            )}
            {GRANULARITY_TABS.map((tab) => {
              const active = reports.granularity === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    granBtnRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  data-report-granularity={tab.id}
                  aria-selected={active}
                  onClick={() => onSelectGranularity(tab.id)}
                  className={`relative z-[1] flex-1 min-h-[40px] rounded-[8px] border text-xs font-semibold transition-colors duration-150 whitespace-nowrap active:scale-[0.975] ${
                    active
                      ? !granIndicator.ready
                        ? 'bg-[var(--tm-selection-bg)] text-[var(--tm-selection-text)] border-[var(--tm-selection-border)]'
                        : 'text-[var(--tm-selection-text)] border-transparent'
                      : 'border-transparent text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <SegmentedControl<'structured' | 'markdown'>
            ariaLabel="切换图表或排版报告视图"
            size="sm"
            tone="neutral"
            fullWidth={false}
            value={viewMode}
            onChange={setViewMode}
            className="shrink-0 [&>button]:min-h-[40px]"
            options={[
              {
                value: 'structured',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>图表</span>
                  </span>
                ),
                dataAttrs: { 'data-report-view-mode': 'structured' },
              },
              {
                value: 'markdown',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>排版</span>
                  </span>
                ),
                dataAttrs: { 'data-report-view-mode': 'markdown' },
              },
            ]}
          />
        </div>

        {/* Row 3: Compact Period Selector Strip + Archive Telemetry Pill */}
        <div className="flex items-center gap-2 pt-1.5 border-t border-[var(--tm-border-subtle)]">
          <div
            ref={periodStripRef}
            onScroll={updatePeriodStripFade}
            id="reports-period-chips"
            className={`flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 ${
              periodFadeRight ? 'pr-6 tm-scroll-fade-right' : ''
            }`}
          >
            {periodChoices.map((choice) => {
              const active = (reports.periodKey || 'current') === choice.key;
              return (
                <button
                  key={choice.key}
                  type="button"
                  data-report-period={choice.key}
                  aria-pressed={active}
                  onClick={() => onSelectPeriodKey(reports.granularity, choice.key)}
                  className={`tm-pressable min-h-[40px] px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 tabular-nums ${
                    active
                      ? 'bg-[var(--tm-accent-soft-bg)] text-[var(--tm-accent-text)] border-[var(--tm-accent-soft-border)]'
                      : 'bg-[var(--tm-bg-row)] text-[var(--tm-text-secondary)] border-[var(--tm-border-subtle)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)]'
                  }`}
                >
                  {choice.hasAiAnalysis && (
                    <i
                      aria-hidden="true"
                      title="包含 AI 智能分析"
                      className="w-1.5 h-1.5 rounded-full bg-[var(--tm-violet)] shrink-0"
                    />
                  )}
                  <span>{choice.label}</span>
                </button>
              );
            })}
          </div>

          <div
            id="reports-archive-summary"
            title={`${activeGranularityLabel}归档 ${matchingArchiveItems.length} 期 · 含 AI 总结 ${aiReadyArchiveCount} 期`}
            className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] text-[11px] text-[var(--tm-text-muted)] tabular-nums"
          >
            <Archive className="w-3 h-3 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-[var(--tm-text-primary)] font-semibold">
                {matchingArchiveItems.length}
              </strong>{' '}
              期
            </span>
            <span className="opacity-35" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              <i aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[var(--tm-violet)]" />
              <span>AI</span>
              <strong className="text-[var(--tm-violet-text)] font-semibold">
                {aiReadyArchiveCount}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* 主 Hub 自动报告状态提示 */}
      {reports.config && !reports.config.enabled && (
        <InlineAlert tone="amber" icon={<Info className="w-4 h-4" />}>
          主 Hub 尚未开启自动定期归档。以下展示即时汇总结果；如需保留长期逐日项目快照与历史周/月归档，请在桌面端 Host 或 Node Hub 开启报告功能。
        </InlineAlert>
      )}

      {/* 错误状态 */}
      {activeError && (
        <InlineAlert id="reports-error" tone="rose" role="status">
          {reportErrorLabel(activeError)}
        </InlineAlert>
      )}

      {/* 未连接状态 */}
      {!connected && !report && !isLoading && (
        <EmptyState
          compact
          icon={<FileText className="w-6 h-6" />}
          title="未连接 Hub"
          description="连接电脑端 Node Hub 后，可在此只读查看日报 / 周报 / 月报汇总与 AI 分析总结。"
        />
      )}

      {/* 高保真加载骨架（匹配 KPI 总览 + AI 总结结构） */}
      {!report && isLoading && (
        <div
          aria-busy="true"
          aria-label="正在读取分析报告"
          className="space-y-3 tm-enter-fade"
        >
          <div className="glass-hero rounded-[16px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <div className="tm-skeleton h-5 w-12 rounded-full" />
                <div className="tm-skeleton h-5 w-14 rounded-full" />
                <div className="tm-skeleton h-5 w-20 rounded-full" />
              </div>
              <RefreshCw className="w-3.5 h-3.5 text-[var(--tm-accent)] animate-spin shrink-0" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <div className="tm-skeleton h-5 w-44 rounded-lg" />
              <div className="tm-skeleton h-3 w-56 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="glass-inset rounded-[12px] p-3 space-y-2">
                <div className="tm-skeleton h-3 w-16 rounded" />
                <div className="tm-skeleton h-6 w-24 rounded-md" />
                <div className="tm-skeleton h-3 w-20 rounded" />
              </div>
              <div className="glass-inset rounded-[12px] p-3 space-y-2">
                <div className="tm-skeleton h-3 w-14 rounded" />
                <div className="tm-skeleton h-6 w-20 rounded-md" />
                <div className="tm-skeleton h-3 w-20 rounded" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="tm-skeleton h-12 rounded-[11px]" />
              <div className="tm-skeleton h-12 rounded-[11px]" />
              <div className="tm-skeleton h-12 rounded-[11px]" />
            </div>
          </div>

          <div className="glass-panel rounded-[16px] p-4 space-y-2.5 border-[var(--tm-violet-soft-border)]">
            <div className="flex items-center gap-2">
              <div className="tm-skeleton h-7 w-7 rounded-[9px]" />
              <div className="space-y-1 flex-1">
                <div className="tm-skeleton h-4 w-32 rounded" />
                <div className="tm-skeleton h-3 w-44 rounded" />
              </div>
            </div>
            <div className="tm-skeleton h-20 w-full rounded-[11px]" />
          </div>
        </div>
      )}

      {/* 空状态（已连接但无数据且无报错/加载） */}
      {connected && !report && !isLoading && !activeError && (
        <EmptyState
          compact
          icon={<FileText className="w-6 h-6" />}
          title="暂无可展示的分析报告"
          description="可点击刷新向主 Hub 读取当前周期汇总报告。"
          action={
            <button
              type="button"
              onClick={() => onRefresh(reports.granularity, reports.periodKey || 'current')}
              className="tm-pressable min-h-[44px] px-4 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重新读取</span>
            </button>
          }
        />
      )}

      {/* OpenClaw 状态在无报告时也保持可见 */}
      {!report && renderOpenClawStatus(2)}

      {/* 排版报告 / Markdown 模式 */}
      {report && viewMode === 'markdown' && (
        <div key={`md-${reportAnimationKey}`} className="space-y-3">
          <MotionSection
            as="section"
            stagger={1}
            variant="fade"
            className="glass-panel rounded-[16px] p-4 space-y-3.5"
          >
            <SectionHeader
              headingLevel="h2"
              icon={
                <span className="tm-icon-badge w-7 h-7">
                  <FileText className="w-3.5 h-3.5" />
                </span>
              }
              title={`标准 Markdown 报告 (${report.reportId})`}
              subtitle={`${report.schema} · 支持排版精读与源码复制`}
              action={
                <button
                  id="reports-open-doc-window"
                  type="button"
                  onClick={() => onOpenWindow('rendered')}
                  className="tm-pressable min-h-[40px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] shrink-0 inline-flex items-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>精读</span>
                </button>
              }
            />

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div
                ref={mdTrackRef}
                role="group"
                aria-label="报告文档阅读形式"
                className="tm-seg-track inline-flex rounded-[11px] p-[3px] gap-0.5"
              >
                {mdIndicator.ready && (
                  <span
                    aria-hidden="true"
                    style={{
                      width: `${mdIndicator.width}px`,
                      transform: `translateX(${mdIndicator.left}px)`,
                    }}
                    className="tm-seg-indicator top-[3px] bottom-[3px] left-0 rounded-[8px] motion-reduce:transition-none"
                  />
                )}
                <button
                  ref={(el) => {
                    mdBtnRefs.current.rendered = el;
                  }}
                  id="reports-markdown-rendered-toggle"
                  type="button"
                  aria-pressed={markdownSubMode === 'rendered'}
                  onClick={() => setMarkdownSubMode('rendered')}
                  className={`relative z-[1] min-h-[40px] px-3 rounded-[8px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-[0.975] ${
                    markdownSubMode === 'rendered'
                      ? !mdIndicator.ready
                        ? 'bg-[var(--tm-selection-bg)] text-[var(--tm-selection-text)] border-[var(--tm-selection-border)]'
                        : 'text-[var(--tm-selection-text)] border-transparent'
                      : 'border-transparent text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)]'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>排版阅读</span>
                </button>
                <button
                  ref={(el) => {
                    mdBtnRefs.current.source = el;
                  }}
                  id="reports-markdown-source-toggle"
                  type="button"
                  aria-pressed={markdownSubMode === 'source'}
                  onClick={() => setMarkdownSubMode('source')}
                  className={`relative z-[1] min-h-[40px] px-3 rounded-[8px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-[0.975] ${
                    markdownSubMode === 'source'
                      ? !mdIndicator.ready
                        ? 'bg-[var(--tm-selection-bg)] text-[var(--tm-selection-text)] border-[var(--tm-selection-border)]'
                        : 'text-[var(--tm-selection-text)] border-transparent'
                      : 'border-transparent text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)]'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>原始 MD</span>
                </button>
              </div>

              <CopyButton
                id="reports-copy-markdown"
                text={reports.markdown}
                ariaLabel="复制报告 Markdown 全文"
                label="复制全文"
                copiedLabel="已复制"
                className="min-h-[40px] px-3 text-xs"
              />
            </div>

            {markdownSubMode === 'rendered' ? (
              <div
                key="rendered"
                id="reports-markdown-rendered"
                className="tm-enter-fade rounded-[12px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] p-3.5 sm:p-4"
              >
                <MarkdownRenderer
                  markdown={reports.markdown}
                  variant="reader"
                  showFrontmatter
                  accent="sky"
                  idPrefix="reports-doc"
                  emptyText="当前响应未包含 Markdown 文本。"
                />
              </div>
            ) : (
              <pre
                key="source"
                id="reports-markdown-pre"
                className="tm-enter-fade glass-inset rounded-[12px] p-3.5 text-[11.5px] leading-relaxed font-mono-tabular text-[var(--tm-text-primary)] overflow-x-auto whitespace-pre-wrap break-words max-h-[65vh] select-text"
              >
                {reports.markdown || '当前响应未包含 Markdown 文本。'}
              </pre>
            )}
          </MotionSection>

          {renderOpenClawStatus(2)}
        </div>
      )}

      {/* 结构化图表分析模式 */}
      {report && viewMode === 'structured' && (
        <div key={`struct-${reportAnimationKey}`} className="space-y-3">
          {/* 1. 核心总览 (Executive Hero KPI Card — fits primary + secondary KPIs above the fold) */}
          <MotionSection
            as="section"
            stagger={1}
            id="reports-summary-card"
            className="glass-hero rounded-[16px] p-4 space-y-3 relative overflow-hidden"
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] [background:var(--tm-accent-gradient)] opacity-80 pointer-events-none"
            />

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge tone="accent" size="xs">
                  {activeGranularityLabel}
                </Badge>
                {report.period.isCurrent && (
                  <Badge tone="success" size="xs" className="gap-1.5">
                    <StatusBeacon tone="success" pulse size="sm" />
                    <span>进行中</span>
                  </Badge>
                )}
                <Badge tone="neutral" size="xs">
                  {ATTRIBUTION_SOURCE_LABELS[report.coverage.projectAttributionSource] ||
                    report.coverage.projectAttributionSource}
                </Badge>
              </div>
              <h2 className="text-[17px] font-bold text-[var(--tm-text-primary)] tracking-[-0.02em] leading-snug break-words pt-0.5">
                {report.period.label || report.period.key}
              </h2>
              <p className="text-[11px] text-[var(--tm-text-muted)] tabular-nums break-words">
                {report.period.startDate} ~ {report.period.endDate} · 生成于{' '}
                {formatShortTime(report.period.generatedAt)}
              </p>
            </div>

            {/* Primary 2-up KPI Tiles */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="glass-inset rounded-[12px] p-3 space-y-0.5 min-w-0">
                <p className="text-[11px] font-medium text-[var(--tm-text-muted)]">总 Token 消耗</p>
                <p className="text-[22px] leading-tight font-bold font-display-tabular text-[var(--tm-number)] tracking-[-0.025em] truncate">
                  {MonitorModel.compact(report.summary.totalTokens)}
                </p>
                <p className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] truncate">
                  {formatExact(report.summary.totalTokens)} tokens
                </p>
              </div>

              <div className="glass-inset rounded-[12px] p-3 space-y-0.5 min-w-0">
                <p className="text-[11px] font-medium text-[var(--tm-text-muted)]">已知费用</p>
                <p className="text-[22px] leading-tight font-bold font-display-tabular text-[var(--tm-success-text)] tracking-[-0.025em] truncate">
                  {MonitorModel.money(report.summary.knownCostUsd)}
                </p>
                <p className="text-[11px] tabular-nums text-[var(--tm-text-muted)] truncate">
                  {report.summary.unpricedTokens > 0
                    ? `含未定价 ${MonitorModel.compact(report.summary.unpricedTokens)}`
                    : '全部已定价'}
                </p>
              </div>
            </div>

            {/* Period-over-Period Comparison Strip */}
            {report.summary.comparison && (() => {
              const tokenDelta = report.summary.comparison.tokenDelta || 0;
              return (
                <div className="rounded-[11px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] px-3 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  <span className="text-[var(--tm-text-muted)] min-w-0 break-words">
                    较上期（{report.summary.comparison.previousPeriodKey}）
                  </span>
                  <div className="flex items-center gap-2.5 tabular-nums flex-wrap shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold font-mono-tabular ${
                        tokenDelta > 0
                          ? 'text-[var(--tm-accent-text)]'
                          : tokenDelta < 0
                            ? 'text-[var(--tm-success-text)]'
                            : 'text-[var(--tm-text-muted)]'
                      }`}
                    >
                      {tokenDelta > 0 ? (
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : tokenDelta < 0 ? (
                        <TrendingDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : null}
                      Token {formatDeltaPct(report.summary.comparison.tokenDeltaPct)}
                    </span>
                    <span className="text-[var(--tm-text-secondary)] font-mono-tabular">
                      费用 {formatDeltaPct(report.summary.comparison.costDeltaPct)}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Secondary 3-up Insight Tiles */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-[11px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] py-2 px-2 min-w-0">
                <p className="text-[11px] text-[var(--tm-text-muted)] truncate">缓存命中率</p>
                <p className="text-[13px] font-bold font-mono-tabular text-[var(--tm-accent-text)] mt-0.5 truncate">
                  {report.summary.cacheHitRatePct !== null
                    ? `${report.summary.cacheHitRatePct.toFixed(1)}%`
                    : '—'}
                </p>
              </div>
              <div className="rounded-[11px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] py-2 px-2 min-w-0">
                <p className="text-[11px] text-[var(--tm-text-muted)] truncate">平均速率</p>
                <p className="text-[13px] font-bold font-mono-tabular text-[var(--tm-text-primary)] mt-0.5 truncate">
                  {report.summary.throughput.avgOutputTokensPerSec !== null
                    ? `${report.summary.throughput.avgOutputTokensPerSec.toFixed(1)} tok/s`
                    : '—'}
                </p>
              </div>
              <div className="rounded-[11px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] py-2 px-2 min-w-0">
                <p className="text-[11px] text-[var(--tm-text-muted)] truncate">活跃 / 项目</p>
                <p className="text-[13px] font-bold tabular-nums text-[var(--tm-text-primary)] mt-0.5 truncate">
                  {report.summary.activeDays} 天 · {report.summary.projectCount} 项
                </p>
              </div>
            </div>

            {(report.summary.peakDay || report.summary.activeTimeMs > 0) && (
              <div className="text-[11px] text-[var(--tm-text-muted)] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 border-t border-[var(--tm-border-subtle)] tabular-nums">
                {report.summary.peakDay ? (
                  <span className="min-w-0 break-words">
                    峰值日：
                    <span className="font-mono-tabular font-semibold text-[var(--tm-text-primary)]">
                      {report.summary.peakDay.date}
                    </span>
                    （{MonitorModel.compact(report.summary.peakDay.tokens)} ·{' '}
                    {MonitorModel.money(report.summary.peakDay.costUsd)}）
                  </span>
                ) : (
                  <span>活跃时长</span>
                )}
                <span className="shrink-0 font-medium text-[var(--tm-text-secondary)]">
                  {formatDurationMs(report.summary.activeTimeMs)}
                </span>
              </div>
            )}
          </MotionSection>

          {/* 1.5 第三方 AI API 智能分析总结 (Highlight Editorial Card with violet accent top border + glow) */}
          {(reports.aiAnalysis || reports.integrations?.ai?.enabled) && (
            <MotionSection
              as="section"
              stagger={2}
              id="reports-ai-analysis"
              className="glass-panel rounded-[16px] p-4 space-y-3 relative overflow-hidden border-[var(--tm-violet-soft-border)]"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-[var(--tm-violet)] via-[var(--tm-accent)] to-transparent opacity-90 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-[var(--tm-violet-soft-bg)] blur-2xl opacity-75 pointer-events-none"
              />

              <SectionHeader
                icon={
                  <span className="w-7 h-7 rounded-[9px] bg-[var(--tm-violet-soft-bg)] border border-[var(--tm-violet-soft-border)] text-[var(--tm-violet-text)] inline-flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
                    <Bot className="w-4 h-4" />
                  </span>
                }
                title="第三方 AI 智能分析"
                subtitle={
                  reports.aiAnalysis
                    ? `${reports.aiAnalysis.providerLabel || reports.aiAnalysis.protocol} · ${reports.aiAnalysis.model} · ${formatShortTime(reports.aiAnalysis.generatedAt)}`
                    : `${reports.integrations?.ai?.providerLabel || reports.integrations?.ai?.protocol || 'AI'} · ${reports.integrations?.ai?.model || '未配置模型'}`
                }
                badge={
                  <>
                    {reports.aiAnalysis?.stale && (
                      <Badge tone="warning" size="xs">
                        数据已更新
                      </Badge>
                    )}
                    {reports.aiAnalysis?.tokenUsage && (
                      <Badge
                        tone="violet"
                        size="xs"
                        title={`输入 ${formatExact(reports.aiAnalysis.tokenUsage.inputTokens)} · 输出 ${formatExact(reports.aiAnalysis.tokenUsage.outputTokens)}`}
                      >
                        {MonitorModel.compact(reports.aiAnalysis.tokenUsage.totalTokens)} tok
                      </Badge>
                    )}
                  </>
                }
              />

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  id="reports-open-ai-window"
                  type="button"
                  onClick={() => onOpenWindow('ai')}
                  className="tm-pressable flex-1 min-h-[40px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-violet-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-violet-soft-border)] text-xs font-semibold text-[var(--tm-violet-text)] inline-flex items-center justify-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>精读全文</span>
                </button>
                {reports.aiAnalysis?.summaryMarkdown && (
                  <CopyButton
                    id="reports-copy-ai"
                    text={reports.aiAnalysis.summaryMarkdown}
                    ariaLabel="复制 AI 智能分析"
                    label="复制分析"
                    copiedLabel="已复制"
                    className="min-h-[40px] px-3 text-xs"
                  />
                )}
              </div>

              {reports.aiAnalysis?.question && (
                <div className="rounded-[11px] bg-[var(--tm-violet-soft-bg)] border border-[var(--tm-violet-soft-border)] border-l-[3px] border-l-[var(--tm-violet)] px-3 py-2 text-xs text-[var(--tm-text-primary)] leading-relaxed">
                  <span className="font-semibold text-[var(--tm-violet-text)]">分析提问：</span>
                  <span>{reports.aiAnalysis.question}</span>
                </div>
              )}

              {reports.aiAnalysis?.summaryMarkdown ? (
                <div className="glass-inset rounded-[12px] p-3.5">
                  <MarkdownRenderer
                    markdown={reports.aiAnalysis.summaryMarkdown}
                    variant="compact"
                    fontScale="sm"
                    accent="violet"
                    idPrefix="reports-ai"
                  />
                </div>
              ) : (
                <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed">
                  当前周期暂无缓存的 AI 分析结果；可在桌面端设置或 OpenClaw / MCP 对话中触发「AI 智能分析」。
                </p>
              )}
            </MotionSection>
          )}

          {/* 1.7 OpenClaw 微信通道接入与推送状态 */}
          {renderOpenClawStatus(3)}

          {/* 1.8 第三方 AI API 与余额快照 */}
          {thirdPartyProviders.length > 0 && (
            <MotionSection
              as="section"
              stagger={3}
              id="reports-thirdparty-quotas"
              className="glass-panel rounded-[16px] p-4 space-y-3"
            >
              <SectionHeader
                icon={
                  <span className="w-7 h-7 rounded-[9px] bg-[var(--tm-success-soft-bg)] border border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)] inline-flex items-center justify-center">
                    <Wallet className="w-3.5 h-3.5" />
                  </span>
                }
                title="第三方 AI API 与余额快照"
                action={
                  <Badge tone="neutral" size="xs">
                    {thirdPartyProviders.length} 个账户
                  </Badge>
                }
              />
              <div className="space-y-2">
                {thirdPartyProviders.slice(0, 6).map((prov, idx) => {
                  const title =
                    prov.accountLabel ||
                    prov.planLabel ||
                    prov.accountName ||
                    providerName(prov.provider);
                  const currency = prov.balance?.currency || 'USD';
                  const balAmt = prov.balance?.amount;
                  const hasBalance = balAmt !== null && balAmt !== undefined;
                  const monthSpend = prov.balance?.monthSpend;
                  const todaySpend = prov.balance?.todaySpend;
                  const statusText = limitStatusLabel(prov);
                  const provHealthy = prov.status === 'ok' && !prov.stale;
                  const spendParts: string[] = [];
                  if (todaySpend !== null && todaySpend !== undefined) {
                    spendParts.push(`今日 ${MonitorModel.money(todaySpend, currency)}`);
                  }
                  if (monthSpend !== null && monthSpend !== undefined) {
                    spendParts.push(`本月 ${MonitorModel.money(monthSpend, currency)}`);
                  }
                  if (prov.stale) {
                    spendParts.push('已过期');
                  }
                  return (
                    <div
                      key={`${prov.provider}-${prov.accountKey || title}-${idx}`}
                      className="glass-inset rounded-[11px] px-3 py-2.5 flex items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[var(--tm-text-primary)] truncate">
                          {title}
                          {prov.adapterId ? (
                            <span className="ml-1.5 text-[11px] font-mono-tabular text-[var(--tm-accent-text)]">
                              [{prov.adapterId}]
                            </span>
                          ) : null}
                        </p>
                        {spendParts.length > 0 && (
                          <p className="text-[11px] text-[var(--tm-text-muted)] tabular-nums mt-0.5 truncate">
                            {spendParts.join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        {hasBalance ? (
                          <>
                            <p className="font-semibold font-mono-tabular text-[var(--tm-success-text)]">
                              {MonitorModel.money(balAmt, currency)}
                            </p>
                            <p className="text-[11px] text-[var(--tm-text-muted)]">{statusText}</p>
                          </>
                        ) : (
                          <p
                            className={`font-semibold text-xs ${
                              provHealthy
                                ? 'text-[var(--tm-success-text)]'
                                : 'text-[var(--tm-warning-text)]'
                            }`}
                          >
                            {statusText}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </MotionSection>
          )}

          {/* 2. 自动化信号 */}
          {report.signals.length > 0 && (
            <MotionSection
              as="section"
              stagger={4}
              className="glass-panel rounded-[16px] p-4 space-y-3"
            >
              <SectionHeader
                icon={
                  <span className="w-7 h-7 rounded-[9px] bg-[var(--tm-warning-soft-bg)] border border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)] inline-flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                }
                title="关键特征信号"
                action={
                  <Badge tone="neutral" size="xs">
                    {report.signals.length} 条
                  </Badge>
                }
              />
              <div className="space-y-2">
                {report.signals.map((signal, idx) => {
                  const isWarn = signal.severity === 'warning' || signal.severity === 'alert';
                  const hasValuePct =
                    signal.valuePct !== undefined &&
                    signal.valuePct !== null &&
                    Number.isFinite(signal.valuePct);
                  return (
                    <div
                      key={`${signal.code}-${idx}`}
                      className={`rounded-[11px] px-3.5 py-2.5 text-xs leading-relaxed border border-l-[3px] flex items-start gap-2.5 ${
                        isWarn
                          ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] border-l-[var(--tm-warning)] text-[var(--tm-text-primary)]'
                          : 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)] border-l-[var(--tm-info)] text-[var(--tm-text-primary)]'
                      }`}
                    >
                      {isWarn ? (
                        <AlertTriangle
                          className="w-4 h-4 text-[var(--tm-warning-text)] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <Info
                          className="w-4 h-4 text-[var(--tm-info-text)] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        {(signal.project || signal.model || hasValuePct) && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {signal.project && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold bg-[var(--tm-bg-control-hover)] text-[var(--tm-text-primary)] max-w-[190px] truncate">
                                {signal.project}
                              </span>
                            )}
                            {signal.model && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono-tabular bg-[var(--tm-bg-control)] text-[var(--tm-text-secondary)] max-w-[170px] truncate">
                                {signal.model}
                              </span>
                            )}
                            {hasValuePct && (
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold border bg-[var(--tm-bg-surface)] ${
                                  isWarn
                                    ? 'border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
                                    : 'border-[var(--tm-info-soft-border)] text-[var(--tm-info-text)]'
                                }`}
                              >
                                {signal.valuePct! > 0 && signal.code.includes('delta')
                                  ? `+${signal.valuePct!.toFixed(1)}%`
                                  : `${signal.valuePct!.toFixed(1)}%`}
                              </span>
                            )}
                          </div>
                        )}
                        <p className="break-words text-[var(--tm-text-secondary)]">{signal.summary}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </MotionSection>
          )}

          {/* 3. 项目使用深度分析 */}
          <MotionSection
            as="section"
            stagger={5}
            id="reports-projects-section"
            className="glass-panel rounded-[16px] p-4 space-y-3"
          >
            <SectionHeader
              icon={
                <span className="tm-icon-badge w-7 h-7">
                  <FolderGit2 className="w-3.5 h-3.5" />
                </span>
              }
              title={`项目使用分析 (${report.projects.length})`}
              action={
                !report.coverage.projectsComplete ? (
                  <Badge tone="warning" size="xs">
                    部分归因
                  </Badge>
                ) : undefined
              }
            />

            {report.projects.length > 0 ? (
              <div className="space-y-2.5">
                {report.projects.map((proj, idx) => (
                  <div
                    key={proj.key || proj.label}
                    data-report-project={proj.key || proj.label}
                    className="rounded-[12px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] p-3 space-y-2"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--tm-bg-control)] text-[11px] font-mono-tabular font-semibold text-[var(--tm-text-muted)] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-[var(--tm-text-primary)] truncate">
                          {proj.label}
                        </span>
                        <span className="text-[11px] font-mono-tabular font-semibold text-[var(--tm-accent-text)] shrink-0">
                          {proj.tokenSharePct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 font-mono-tabular shrink-0">
                        <span className="font-semibold text-[var(--tm-text-primary)]">
                          {MonitorModel.compact(proj.tokens)}
                        </span>
                        <span className="text-[11px] text-[var(--tm-success-text)]">
                          {MonitorModel.money(proj.costUsd)}
                        </span>
                      </div>
                    </div>

                    <ProgressMeter
                      percent={proj.tokenSharePct}
                      tone="custom"
                      heightClass="h-[5px]"
                      barClassName="[background:var(--tm-accent-gradient)]"
                    />

                    {(proj.clients.length > 0 || proj.models.length > 0) && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {proj.clients.slice(0, 3).map((c) => (
                          <span
                            key={c.client}
                            className="px-2 py-0.5 rounded-md bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] text-[11px] text-[var(--tm-text-secondary)] tabular-nums"
                          >
                            {clientName(c.client)} {c.sharePct.toFixed(0)}%
                          </span>
                        ))}
                        {proj.models.slice(0, 2).map((m) => (
                          <span
                            key={m.model}
                            className="px-2 py-0.5 rounded-md bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[11px] text-[var(--tm-accent-text)] font-mono-tabular truncate max-w-[180px]"
                          >
                            {m.model}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-xs text-[var(--tm-text-muted)] py-4">
                本周期暂无已归因的项目用量明细
              </p>
            )}
          </MotionSection>

          {/* 4. 工具与模型效率 */}
          <MotionSection
            as="section"
            stagger={6}
            className="glass-panel rounded-[16px] p-4 space-y-3.5"
          >
            <SectionHeader
              icon={
                <span className="tm-icon-badge w-7 h-7">
                  <Layers className="w-3.5 h-3.5" />
                </span>
              }
              title="工具与模型效率"
            />

            {report.clients.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--tm-text-muted)]">
                  AI 编程工具
                </p>
                {report.clients.map((item) => {
                  const tone = clientTone(item.client);
                  return (
                    <div
                      key={item.client}
                      className="rounded-[12px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] px-3 py-2.5 space-y-1.5"
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <i
                            className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`}
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-[var(--tm-text-primary)] truncate min-w-0">
                            {clientName(item.client)}
                          </span>
                        </div>
                        <div className="flex items-baseline gap-2 font-mono-tabular shrink-0">
                          <span className="font-semibold text-[var(--tm-text-primary)]">
                            {MonitorModel.compact(item.tokens)}
                          </span>
                          <span className="text-[11px] text-[var(--tm-success-text)]">
                            {MonitorModel.money(item.costUsd)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                        <span className="text-[var(--tm-text-muted)]">
                          占比{' '}
                          <span className="font-mono-tabular font-medium text-[var(--tm-text-secondary)]">
                            {item.tokenSharePct.toFixed(1)}%
                          </span>
                        </span>
                        {item.cacheHitRatePct !== null && (
                          <span className="font-mono-tabular font-medium text-[var(--tm-accent-text)]">
                            缓存 {item.cacheHitRatePct.toFixed(0)}%
                          </span>
                        )}
                      </div>
                      <ProgressMeter
                        percent={item.tokenSharePct}
                        tone="custom"
                        heightClass="h-1.5"
                        barClassName={`bg-gradient-to-r ${tone.bar}`}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {report.models.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-[var(--tm-border-subtle)]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--tm-text-muted)]">
                  主力模型
                </p>
                <div className="rounded-[12px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] px-3 tm-feathered-list">
                  {report.models.slice(0, 8).map((item) => (
                    <div
                      key={item.model}
                      className="flex items-center justify-between gap-2.5 text-xs py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[var(--tm-text-primary)] truncate font-mono-tabular">
                          {item.model}
                        </p>
                        <p className="text-[11px] text-[var(--tm-text-muted)] tabular-nums truncate mt-0.5">
                          占比 {item.tokenSharePct.toFixed(1)}%
                          {item.cacheHitRatePct !== null
                            ? ` · 缓存 ${item.cacheHitRatePct.toFixed(0)}%`
                            : ''}
                          {item.avgOutputTokensPerSec !== null
                            ? ` · ${item.avgOutputTokensPerSec.toFixed(1)} tok/s`
                            : ''}
                        </p>
                      </div>
                      <div className="text-right font-mono-tabular shrink-0">
                        <p className="font-semibold text-[var(--tm-text-primary)]">
                          {MonitorModel.compact(item.tokens)}
                        </p>
                        <p className="text-[11px] text-[var(--tm-success-text)]">
                          {MonitorModel.money(item.costUsd)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </MotionSection>

          {/* 5. 时间趋势与设备贡献 */}
          {(report.timeline.length > 1 || report.devices.length > 0) && (
            <MotionSection
              as="section"
              stagger={7}
              className="glass-panel rounded-[16px] p-4 space-y-3.5"
            >
              {report.timeline.length > 1 && (
                <div className="space-y-2.5">
                  <SectionHeader
                    title="逐日用量趋势"
                    action={
                      hasCollapsibleTimeline ? (
                        <Badge tone="neutral" size="xs">
                          {showAllTimeline
                            ? `全部 ${report.timeline.length} 天`
                            : `近 ${TIMELINE_COLLAPSED_LIMIT} / ${report.timeline.length} 天`}
                        </Badge>
                      ) : undefined
                    }
                  />

                  <div className="space-y-1.5">
                    {hasCollapsibleTimeline && (
                      <AnimatedCollapse open={showAllTimeline}>
                        <div className="space-y-1.5 pb-1.5">
                          {olderTimelineRows.map((row) => {
                            const pct =
                              timelineMaxTokens > 0 ? (row.tokens / timelineMaxTokens) * 100 : 0;
                            return (
                              <div
                                key={row.date}
                                className="flex items-center gap-2 text-[11px] font-mono-tabular"
                              >
                                <span className="text-[var(--tm-text-muted)] w-11 shrink-0">
                                  {row.date.slice(5)}
                                </span>
                                <div className="flex-1 min-w-[36px]">
                                  <ProgressMeter
                                    percent={row.tokens > 0 ? pct : 0}
                                    tone="sky"
                                    heightClass="h-2"
                                  />
                                </div>
                                <span className="text-[var(--tm-text-primary)] min-w-[52px] text-right shrink-0 whitespace-nowrap">
                                  {MonitorModel.compact(row.tokens)}
                                </span>
                                <span className="text-[var(--tm-success-text)] min-w-[56px] text-right shrink-0 whitespace-nowrap">
                                  {MonitorModel.money(row.costUsd)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </AnimatedCollapse>
                    )}

                    {recentTimelineRows.map((row) => {
                      const pct = timelineMaxTokens > 0 ? (row.tokens / timelineMaxTokens) * 100 : 0;
                      return (
                        <div
                          key={row.date}
                          className="flex items-center gap-2 text-[11px] font-mono-tabular"
                        >
                          <span className="text-[var(--tm-text-muted)] w-11 shrink-0">
                            {row.date.slice(5)}
                          </span>
                          <div className="flex-1 min-w-[36px]">
                            <ProgressMeter
                              percent={row.tokens > 0 ? pct : 0}
                              tone="sky"
                              heightClass="h-2"
                            />
                          </div>
                          <span className="text-[var(--tm-text-primary)] min-w-[52px] text-right shrink-0 whitespace-nowrap">
                            {MonitorModel.compact(row.tokens)}
                          </span>
                          <span className="text-[var(--tm-success-text)] min-w-[56px] text-right shrink-0 whitespace-nowrap">
                            {MonitorModel.money(row.costUsd)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {hasCollapsibleTimeline && (
                    <button
                      type="button"
                      aria-expanded={showAllTimeline}
                      onClick={() => setShowAllTimeline((prev) => !prev)}
                      className="tm-pressable w-full min-h-[42px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-text-primary)] inline-flex items-center justify-center gap-1.5"
                    >
                      <span>
                        {showAllTimeline
                          ? `收起至最近 ${TIMELINE_COLLAPSED_LIMIT} 天`
                          : `展开全部 ${report.timeline.length} 天`}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                          showAllTimeline ? 'rotate-180 text-[var(--tm-accent-text)]' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
              )}

              {report.devices.length > 0 && (
                <div
                  className={`space-y-2.5 ${
                    report.timeline.length > 1 ? 'pt-3 border-t border-[var(--tm-border-subtle)]' : ''
                  }`}
                >
                  <SectionHeader
                    icon={
                      <span className="tm-icon-badge w-7 h-7">
                        <Laptop className="w-3.5 h-3.5" />
                      </span>
                    }
                    title={`设备贡献 (${report.devices.length})`}
                  />
                  <div className="rounded-[12px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] px-3 tm-feathered-list">
                    {report.devices.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className="flex items-center justify-between gap-2.5 text-xs py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <StatusBeacon
                              tone={dev.stale ? 'warning' : 'success'}
                              size="sm"
                            />
                            <p className="font-semibold text-[var(--tm-text-primary)] truncate">
                              {dev.hostname || dev.deviceId}
                            </p>
                          </div>
                          <p className="text-[11px] text-[var(--tm-text-muted)] tabular-nums truncate mt-0.5 pl-3">
                            {dev.platform || 'unknown'} · 占比 {dev.tokenSharePct.toFixed(1)}%
                            {dev.stale ? ' · 状态过期' : ''}
                          </p>
                        </div>
                        <div className="text-right font-mono-tabular shrink-0">
                          <p className="font-semibold text-[var(--tm-text-primary)]">
                            {MonitorModel.compact(dev.tokens)}
                          </p>
                          <p className="text-[11px] text-[var(--tm-success-text)]">
                            {MonitorModel.money(dev.costUsd)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </MotionSection>
          )}
        </div>
      )}
    </div>
  );
};
