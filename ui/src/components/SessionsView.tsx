import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Cpu,
  GitBranch,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import { MonitorModel } from '../model/monitorModel';
import {
  DeviceData,
  MonitorStats,
  PeriodData,
  PeriodId,
  SessionStatusResult,
} from '../types/monitor';
import { clientName, clientTone, formatDetailTokens, formatShortTime } from '../utils/formatters';
import { prefersReducedMotion } from '../utils/motion';
import { DeviceIcon } from './DeviceIcon';
import {
  AnimatedCollapse,
  Badge,
  CopyButton,
  EmptyState,
  InlineAlert,
  MotionSection,
  MotionStagger,
  SearchField,
  SegmentedControl,
  StatusBeacon,
} from './ui/Primitives';

interface SessionsViewProps {
  stats: MonitorStats;
  selected: {
    period: PeriodData | null;
    device: DeviceData | null;
    expired: boolean;
  };
  period: PeriodId;
  deviceId: string;
  fixedRangeStatus?: 'native' | 'ready' | 'partial' | 'loading' | 'unavailable';
  detailsAvailable?: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  tool: string;
  onToolChange: (tool: string) => void;
  sessionLimit: number;
  onLoadMore: () => void;
  onResetLimit?: () => void;
  openKeys: Set<string>;
  onToggleOpen: (key: string) => void;
  onOpenSessionDetail: (key: string) => void;
  statusHealthy: boolean;
  foreground: boolean;
  fetchedAt: number;
  now: number;
  compactDetailTokens?: boolean;
  transientExactDetail?: boolean;
  onToggleTransientExact?: () => void;
}

type StatusFilterId = 'all' | 'running' | 'waiting' | 'ended';
type SessionSortId = 'recent' | 'tokens' | 'cost';

export function renderStatusText(status: SessionStatusResult) {
  const inferred = status.source === 'inferred';
  const isRunning = status.state === 'running';
  const isWaiting = status.state === 'waiting';
  const isEnded = status.state === 'ended';

  const pillClass = isRunning
    ? inferred
      ? 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] border-dashed text-[var(--tm-success-text)]'
      : 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)] shadow-[0_0_0_1px_var(--tm-success-soft-bg)]'
    : isWaiting
    ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
    : isEnded
    ? 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)] text-[var(--tm-info-text)]'
    : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)]';

  return (
    <span
      data-session-state={status.state}
      data-state-source={status.source}
      aria-label={`会话状态：${status.label}${inferred ? '，根据最近活动推断' : ''}`}
      className={`tm-badge inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap transition-colors duration-150 ${pillClass}`}
    >
      {isRunning ? (
        <span
          className="tm-session-ring tm-session-ring--spin shrink-0"
          data-session-glyph="running"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="9" pathLength={100} />
          </svg>
        </span>
      ) : isEnded ? (
        <span
          className="tm-session-ring tm-session-ring--ended shrink-0"
          data-session-glyph="ended"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="9" pathLength={100} />
            <path d="m8.7 12.2 2.1 2.1 4.5-4.6" pathLength={1} />
          </svg>
        </span>
      ) : isWaiting ? (
        <span
          className="tm-session-ring tm-session-ring--waiting shrink-0"
          data-session-glyph="waiting"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          >
            <path d="M8 5v14M16 5v14" pathLength={1} />
          </svg>
        </span>
      ) : (
        <span data-session-glyph={status.state} className="inline-flex items-center" aria-hidden="true">
          <StatusBeacon tone="muted" size="sm" />
        </span>
      )}
      <span>{status.label}</span>
      {inferred && <span className="text-[11px] opacity-85">(推断)</span>}
    </span>
  );
}

/**
 * Keeps accordion panel content mounted for the CSS Grid collapse duration
 * while ensuring closed cards start completely unmounted (no inert controls in DOM).
 */
function SessionAccordionPanel({
  open,
  children,
}: {
  open: boolean;
  children: () => React.ReactNode;
}) {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [open]);

  const shouldRender = open || mounted;

  return (
    <AnimatedCollapse open={open}>
      {shouldRender ? children() : null}
    </AnimatedCollapse>
  );
}

export const SessionsView: React.FC<SessionsViewProps> = ({
  stats,
  selected,
  period,
  deviceId,
  fixedRangeStatus = 'native',
  detailsAvailable = true,
  search,
  onSearchChange,
  tool,
  onToolChange,
  sessionLimit,
  onLoadMore,
  onResetLimit,
  openKeys,
  onToggleOpen,
  onOpenSessionDetail,
  statusHealthy,
  foreground,
  fetchedAt,
  now,
  compactDetailTokens = false,
  transientExactDetail = false,
  onToggleTransientExact,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilterId>('all');
  const [sortBy, setSortBy] = useState<SessionSortId>('recent');
  const toolStripRef = useRef<HTMLDivElement>(null);
  const [toolCanFadeRight, setToolCanFadeRight] = useState(false);

  useEffect(() => {
    setStatusFilter('all');
  }, [period, deviceId]);

  // Compute available tools across the full period snapshot BEFORE applying text search,
  // so typing a transient zero-match search never silently destroys the active tool filter.
  const periodRows = useMemo(
    () => MonitorModel.sessions(selected.period, '', { sortBy }),
    [selected.period, sortBy],
  );
  const periodToolSelection = useMemo(
    () => MonitorModel.filterSessionTools(periodRows, tool),
    [periodRows, tool],
  );

  const searchedRows = useMemo(
    () => MonitorModel.sessions(selected.period, search, { sortBy }),
    [selected.period, search, sortBy],
  );

  // Only reset `tool` when the selected tool actually disappears from the period's sessions.
  useEffect(() => {
    if (tool && periodToolSelection.tool !== tool) onToolChange('');
  }, [tool, periodToolSelection.tool, onToolChange]);

  const activeTool = periodToolSelection.tool;
  const availableTools = periodToolSelection.tools;

  const updateToolStripFade = useCallback(() => {
    const el = toolStripRef.current;
    if (!el) {
      setToolCanFadeRight(false);
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    setToolCanFadeRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updateToolStripFade();
    const rafId = window.requestAnimationFrame(updateToolStripFade);
    const el = toolStripRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId);
    }
    const observer = new ResizeObserver(() => updateToolStripFade());
    observer.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [availableTools.length, updateToolStripFade]);

  const allRows = useMemo(() => {
    if (!activeTool) return searchedRows;
    return searchedRows.filter((row) =>
      (row.groupRows || [row]).some((member) => member.client === activeTool),
    );
  }, [searchedRows, activeTool]);

  const omitted = (selected.device || stats).sessionDetailsOmitted?.[period];
  const toolSubtotal = useMemo(() => {
    if (!activeTool || !selected.period) return null;
    return MonitorModel.sessionToolSubtotal(selected.period, periodRows, activeTool, {
      incomplete: Boolean(omitted),
    });
  }, [activeTool, selected.period, periodRows, omitted]);

  const statusOptions = useMemo(
    () => ({
      now,
      stats,
      deviceId,
      period,
      connected: statusHealthy,
      foreground,
      fetchedAt,
    }),
    [now, stats, deviceId, period, statusHealthy, foreground, fetchedAt],
  );
  const allStatuses = useMemo(
    () => allRows.map((row) => MonitorModel.sessionStatus(row, statusOptions)),
    [allRows, statusOptions],
  );

  const { counts, indices: filteredIndices } = useMemo(
    () =>
      period === 'allTime'
        ? { counts: { running: 0, waiting: 0, ended: 0 }, indices: [] as number[] }
        : MonitorModel.filterSessionStatuses(allStatuses, statusFilter),
    [period, allStatuses, statusFilter],
  );
  const { running: activeCount, waiting: waitingCount, ended: endedCount } = counts;
  const unknownCount = useMemo(
    () => allStatuses.filter((s) => s.state === 'unknown').length,
    [allStatuses],
  );
  const sortedIndices = filteredIndices;
  const remainingCount = Math.max(0, filteredIndices.length - sessionLimit);
  const nextPageBatch = Math.min(40, remainingCount);
  const hasAnyFilter = Boolean(search.trim() || activeTool || statusFilter !== 'all');

  if (period === 'allTime') {
    return (
      <EmptyState
        icon={<MessageSquare className="w-6 h-6" />}
        title="累计会话明细不通过 Hub 同步"
        description="请选择今日或本月查看会话，累计总量仍可在总览查看。"
      />
    );
  }

  if (fixedRangeStatus === 'loading' && !selected.period) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="glass-panel rounded-[18px] p-3 space-y-2.5">
          <div className="tm-skeleton h-11 rounded-[13px] w-full" />
          <div className="tm-skeleton h-9 rounded-[11px] w-full" />
        </div>
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="glass-panel rounded-[18px] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="tm-skeleton h-4 w-16 rounded-full" />
                <div className="tm-skeleton h-5 w-14 rounded-full" />
              </div>
              <div className="tm-skeleton h-4 w-24 rounded-md" />
            </div>
            <div className="tm-skeleton h-4 w-3/4 rounded-md" />
            <div className="tm-skeleton h-3.5 w-1/2 rounded-md" />
          </div>
        ))}
        <EmptyState
          compact
          icon={<MessageSquare className="w-5 h-5" />}
          title="正在同步会话明细…"
          description="正在向 Hub 读取当前固定统计区间的会话记录。"
        />
      </div>
    );
  }

  if (detailsAvailable === false) {
    return (
      <EmptyState
        icon={<MessageSquare className="w-6 h-6" />}
        title="当前范围暂无已同步的会话明细"
        description="此范围的 Token 与费用来自历史记录汇总；当采集设备上传固定区间扫描后，可在此查看会话。"
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact unified search + status + tool filter toolbar */}
      <MotionSection
        as="div"
        variant="fade"
        id="session-search"
        className="glass-panel rounded-[18px] p-2.5 space-y-2"
      >
        <SearchField
          id="search"
          value={search}
          onChange={onSearchChange}
          placeholder="搜索工具、项目、模型或会话 ID…"
          ariaLabel="搜索会话"
          clearAriaLabel="清除搜索"
        />

        {periodRows.length > 0 && (
          <SegmentedControl<StatusFilterId>
            size="sm"
            tone="neutral"
            fullWidth
            ariaLabel="按会话状态筛选"
            value={statusFilter}
            onChange={(fId) => {
              setStatusFilter(fId);
              onResetLimit?.();
            }}
            options={[
              {
                value: 'all',
                label: '全部',
                badge: allRows.length,
                dataAttrs: { 'data-session-status-filter': 'all' },
              },
              {
                value: 'running',
                label: '运行中',
                badge: activeCount,
                dataAttrs: { 'data-session-status-filter': 'running' },
              },
              {
                value: 'waiting',
                label: '等待中',
                badge: waitingCount,
                dataAttrs: { 'data-session-status-filter': 'waiting' },
              },
              {
                value: 'ended',
                label: '已结束',
                badge: endedCount,
                dataAttrs: { 'data-session-status-filter': 'ended' },
              },
            ]}
          />
        )}

        {availableTools.length > 1 && (
          <div
            ref={toolStripRef}
            onScroll={updateToolStripFade}
            role="group"
            aria-label="按工具筛选会话"
            className={`flex gap-1.5 overflow-x-auto no-scrollbar pt-0.5 ${
              toolCanFadeRight ? 'pr-6 tm-scroll-fade-right' : ''
            }`}
          >
            {['', ...availableTools].map((client) => {
              const active = activeTool === client;
              const chipTone = client ? clientTone(client) : null;
              return (
                <button
                  key={client}
                  type="button"
                  data-session-tool={client}
                  aria-pressed={active}
                  onClick={() => onToolChange(active ? '' : client)}
                  className={`tm-pressable min-h-[40px] shrink-0 px-3 rounded-full text-xs font-semibold border whitespace-nowrap inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] shadow-[var(--tm-shadow-panel)]'
                      : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)]'
                  }`}
                >
                  {chipTone && (
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${chipTone.dot}`}
                    />
                  )}
                  <span>{client ? clientName(client) : '全部工具'}</span>
                </button>
              );
            })}
          </div>
        )}
      </MotionSection>

      {toolSubtotal && (
        <MotionSection
          as="div"
          variant="fade"
          data-session-tool-subtotal={activeTool}
          className="tm-surface-elevated rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${clientTone(activeTool).dot}`}
            />
            <span className="font-semibold text-[var(--tm-text-primary)] truncate">
              {clientName(activeTool)} 小计
            </span>
            {toolSubtotal.sharePct !== null && (
              <Badge tone="neutral" size="xs" className="shrink-0">
                占比{' '}
                {toolSubtotal.sharePct >= 0.1 || toolSubtotal.sharePct === 0
                  ? `${toolSubtotal.sharePct.toFixed(1)}%`
                  : '<0.1%'}
              </Badge>
            )}
          </div>
          <div className="flex items-baseline gap-2 font-mono-tabular shrink-0">
            {toolSubtotal.tokens !== null ? (
              compactDetailTokens ? (
                <button
                  type="button"
                  data-detail-token-toggle="true"
                  onClick={() => onToggleTransientExact?.()}
                  className="font-bold text-[var(--tm-number)] underline decoration-dotted underline-offset-2"
                >
                  {formatDetailTokens(toolSubtotal.tokens, compactDetailTokens, transientExactDetail)}
                </button>
              ) : (
                <span className="font-bold text-[var(--tm-number)]">
                  {formatDetailTokens(toolSubtotal.tokens, false, false)}
                </span>
              )
            ) : (
              <span className="text-[var(--tm-text-muted)]">—</span>
            )}
            <span className="text-[11px] font-medium text-[var(--tm-success-text)]">
              {MonitorModel.money(toolSubtotal.cost)}
            </span>
          </div>
        </MotionSection>
      )}

      {omitted ? (
        <InlineAlert tone="amber">
          {omitted} 条会话明细未上传；总览的 Token 和费用仍包含完整汇总。
        </InlineAlert>
      ) : null}

      {filteredIndices.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="w-6 h-6" />}
          title="暂无匹配会话"
          description={
            statusFilter !== 'all'
              ? '当前状态筛选下没有会话，可切换至「全部」查看。'
              : search && activeTool
              ? `工具「${clientName(activeTool)}」下没有匹配「${search.trim()}」的会话。`
              : search
              ? '试试其他工具、项目或模型名称。'
              : '采集设备可能尚未提供会话明细。'
          }
          action={
            hasAnyFilter ? (
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {statusFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      onResetLimit?.();
                    }}
                    className="tm-pressable min-h-[44px] px-4 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)]"
                  >
                    显示全部状态 ({allRows.length})
                  </button>
                )}
                {(search || activeTool) && (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      onToolChange('');
                      setStatusFilter('all');
                      onResetLimit?.();
                    }}
                    className="tm-pressable min-h-[44px] px-4 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-semibold text-[var(--tm-text-primary)] inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>重置全部筛选</span>
                  </button>
                )}
              </div>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-between flex-wrap gap-2 px-1 text-xs">
            <div className="flex items-center gap-2 flex-wrap tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--tm-text-secondary)]">
                {activeCount > 0 && (
                  <StatusBeacon tone="success" pulse size="sm" />
                )}
                <span>
                  <strong className="text-[var(--tm-text-primary)] font-display-tabular">
                    {filteredIndices.length}
                  </strong>{' '}
                  条{hasAnyFilter ? '匹配' : ''}会话
                </span>
              </span>
              {unknownCount > 0 &&
                activeCount === 0 &&
                waitingCount === 0 &&
                (!statusHealthy || !foreground || unknownCount === allRows.length) && (
                  <Badge tone="warning" size="xs">
                    状态待同步 {unknownCount}
                  </Badge>
                )}
            </div>

            <SegmentedControl<SessionSortId>
              size="sm"
              tone="neutral"
              fullWidth={false}
              ariaLabel="会话排序方式"
              value={sortBy}
              onChange={(sId) => {
                setSortBy(sId);
                onResetLimit?.();
              }}
              options={[
                { value: 'recent', label: '最近', dataAttrs: { 'data-session-sort': 'recent' } },
                { value: 'tokens', label: '用量', dataAttrs: { 'data-session-sort': 'tokens' } },
                { value: 'cost', label: '费用', dataAttrs: { 'data-session-sort': 'cost' } },
              ]}
            />
          </div>

          <div className="space-y-2.5">
            {sortedIndices.slice(0, sessionLimit).map((rowIndex, displayIdx) => {
              const row = allRows[rowIndex];
              const status = allStatuses[rowIndex];
              const encodedKey = encodeURIComponent(row.key);
              const isOpen = openKeys.has(encodedKey);
              const isRunning = status.state === 'running';
              const tone = clientTone(row.client);
              const modelNames = MonitorModel.sessionModelLabel(row);
              const latestModel = MonitorModel.sessionLatestModel(row);
              const supportsConversation =
                row.client === 'codex' || row.client === 'antigravity';

              const inTok = MonitorModel.count(row.inputTokens);
              const outTok = MonitorModel.count(row.outputTokens);
              const cacheTok = MonitorModel.count(row.cacheReadTokens);
              const cacheWriteTok = MonitorModel.count(row.cacheWriteTokens);
              const partSum = inTok + outTok + cacheTok + cacheWriteTok;
              const cacheEff = MonitorModel.sessionCacheEfficiency(row);
              const effort = MonitorModel.sessionReasoningEffort(row);
              const sources = MonitorModel.sessionDevices(row, stats, period, deviceId);
              const usageDisplay = MonitorModel.sessionUsageDisplay(row);
              const presentation = MonitorModel.sessionListPresentation(row);
              const ageTs = row.lastUsedAt || row.startedAt;
              const ageShort = MonitorModel.sessionAgeShort(ageTs, now);
              const ageText = MonitorModel.sessionAgeText(ageTs, now);
              const stagger =
                displayIdx < 8 ? ((displayIdx + 1) as MotionStagger) : undefined;

              return (
                <MotionSection
                  as="section"
                  variant={displayIdx < 8 ? 'up' : 'fade'}
                  stagger={stagger}
                  key={row.key}
                  data-session={encodedKey}
                  className={`session rounded-[18px] overflow-hidden transition-[border-color,background-color,box-shadow] duration-[200ms] ease-[var(--tm-ease-smooth)] ${
                    isOpen
                      ? 'tm-surface-elevated border-[var(--tm-border-accent)]'
                      : isRunning
                      ? 'glass-panel border-[var(--tm-success-soft-border)]'
                      : 'glass-panel'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleOpen(encodedKey)}
                    aria-expanded={isOpen}
                    className="session-toggle w-full text-left px-3.5 pt-3 pb-2.5 hover:bg-[var(--tm-bg-row)] active:bg-[var(--tm-bg-row-hover)] transition-colors duration-150"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`}
                          />
                          <span className={`text-xs font-semibold tracking-tight ${tone.text}`}>
                            {clientName(row.client)}
                          </span>
                        </span>
                        {renderStatusText(status)}
                        {supportsConversation && (
                          <Badge tone="accent" size="xs">
                            对话
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-baseline gap-1.5 shrink-0 font-mono-tabular pt-0.5">
                        {(() => {
                          const rawTok = MonitorModel.numeric(row.totalTokens);
                          const tokVal = rawTok !== null ? rawTok : usageDisplay.pending ? 0 : null;
                          if (tokVal === null) {
                            return (
                              <span className="text-[13px] font-bold text-[var(--tm-number)]">
                                {usageDisplay.tokensText}
                              </span>
                            );
                          }
                          const tokText = formatDetailTokens(
                            tokVal,
                            compactDetailTokens,
                            transientExactDetail,
                          );
                          return compactDetailTokens ? (
                            <span
                              role="button"
                              tabIndex={0}
                              data-detail-token-toggle="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTransientExact?.();
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onToggleTransientExact?.();
                                }
                              }}
                              className="text-[13px] font-bold text-[var(--tm-number)] underline decoration-dotted underline-offset-2 cursor-pointer"
                            >
                              {tokText}
                            </span>
                          ) : (
                            <span className="text-[13px] font-bold text-[var(--tm-number)]">
                              {tokText}
                            </span>
                          );
                        })()}
                        <span className="text-[11px] font-medium text-[var(--tm-success-text)]">
                          {usageDisplay.costText}
                        </span>
                      </div>
                    </div>

                    <div className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--tm-text-primary)] leading-snug mt-1.5 mb-1 break-words">
                      {presentation.heading}
                    </div>

                    {!isOpen && presentation.showInlineSessionId && (row.sessionId || row.key) && (
                      <div
                        data-session-inline-id={row.sessionId || row.key}
                        className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] truncate mb-1"
                      >
                        {row.sessionId || row.key}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-x-2.5 gap-y-1 mb-1.5 text-[11px] text-[var(--tm-text-muted)]">
                      {sources.length ? (
                        sources.map((source) => (
                          <span
                            key={source.deviceId}
                            data-session-device={source.deviceId}
                            title={source.deviceId}
                            className="inline-flex items-center gap-1 min-w-0 max-w-full"
                          >
                            <DeviceIcon kind={source.deviceKind} className="w-3.5 h-3.5 shrink-0 text-[var(--tm-text-subtle)]" />
                            <span className="truncate">{source.hostname}</span>
                          </span>
                        ))
                      ) : (
                        <span>来源设备未知</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--tm-text-muted)]">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span className="font-mono-tabular shrink-0">
                          {formatShortTime(row.lastUsedAt)}
                        </span>
                        {ageShort && (
                          <>
                            <span className="shrink-0 opacity-60" aria-hidden="true">
                              ·
                            </span>
                            <span
                              role="img"
                              aria-label={ageText}
                              className="font-mono-tabular shrink-0"
                            >
                              {ageShort}
                            </span>
                          </>
                        )}
                        <span className="shrink-0 opacity-60" aria-hidden="true">
                          ·
                        </span>
                        <span
                          data-session-model
                          title={[
                            latestModel ? `最近使用：${latestModel}` : '',
                            ...Object.keys(row.models || {}),
                          ]
                            .filter(Boolean)
                            .join('\n')}
                          className="inline-flex items-center font-mono-tabular text-[var(--tm-text-secondary)] px-1.5 py-0.5 leading-tight rounded-[6px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] truncate min-w-0"
                        >
                          {modelNames}
                        </span>
                      </div>
                      <ChevronDown
                        aria-hidden="true"
                        className={`w-4 h-4 shrink-0 transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                          isOpen
                            ? 'rotate-180 text-[var(--tm-accent-text)]'
                            : 'text-[var(--tm-text-muted)]'
                        }`}
                      />
                    </div>

                    {(effort || row.subagentCount) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {effort && (
                          <Badge tone="info" size="xs" data-reasoning-effort={effort}>
                            推理 {effort}
                          </Badge>
                        )}
                        {row.subagentCount ? (
                          <Badge tone="violet" size="xs" className="tabular-nums" data-subagent-count={row.subagentCount}>
                            {row.subagentCount} 个子代理
                          </Badge>
                        ) : null}
                      </div>
                    )}
                  </button>

                  {!isOpen && (
                    <div className="px-3.5 border-t border-[var(--tm-border-subtle)] bg-[var(--tm-bg-row)] flex items-center justify-end">
                      <button
                        type="button"
                        data-session-quick-detail={encodeURIComponent(row.detailKey || row.key)}
                        onClick={() => onOpenSessionDetail(row.detailKey || row.key)}
                        className="tm-pressable w-full min-h-[40px] py-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--tm-accent-text)] hover:text-[var(--tm-accent)]"
                      >
                        <span>
                          {supportsConversation
                            ? '查看对话与详情'
                            : row.groupRows
                            ? '查看主会话详情'
                            : '查看会话详情'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <SessionAccordionPanel open={isOpen}>
                    {() => (
                      <div className="px-3.5 pb-3.5 pt-3 border-t border-[var(--tm-border-subtle)] space-y-3">
                        {partSum > 0 && (
                          <div className="space-y-2">
                            <div
                              className="h-2 w-full rounded-full tm-meter-track overflow-hidden flex gap-px"
                              aria-hidden="true"
                            >
                              {inTok > 0 && (
                                <div
                                  style={{
                                    width: `${(inTok / partSum) * 100}%`,
                                    backgroundColor: 'var(--tm-chart-input)',
                                  }}
                                  className="h-full min-w-[3px] transition-[width] duration-[360ms] ease-[var(--tm-ease-spring)]"
                                />
                              )}
                              {outTok > 0 && (
                                <div
                                  style={{
                                    width: `${(outTok / partSum) * 100}%`,
                                    backgroundColor: 'var(--tm-chart-output)',
                                  }}
                                  className="h-full min-w-[3px] transition-[width] duration-[360ms] ease-[var(--tm-ease-spring)]"
                                />
                              )}
                              {cacheTok > 0 && (
                                <div
                                  style={{
                                    width: `${(cacheTok / partSum) * 100}%`,
                                    backgroundColor: 'var(--tm-chart-cache-read)',
                                  }}
                                  className="h-full min-w-[3px] transition-[width] duration-[360ms] ease-[var(--tm-ease-spring)]"
                                />
                              )}
                              {cacheWriteTok > 0 && (
                                <div
                                  style={{
                                    width: `${(cacheWriteTok / partSum) * 100}%`,
                                    backgroundColor: 'var(--tm-chart-cache-write)',
                                  }}
                                  className="h-full min-w-[3px] transition-[width] duration-[360ms] ease-[var(--tm-ease-spring)]"
                                />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
                              <span className="inline-flex items-center gap-1 text-[var(--tm-chart-input-text,var(--tm-info-text))]">
                                <i
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: 'var(--tm-chart-input)' }}
                                />
                                输入{' '}
                                <span className="font-mono-tabular">
                                  {formatDetailTokens(inTok, compactDetailTokens, transientExactDetail)}
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 text-[var(--tm-violet-text)]">
                                <i
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: 'var(--tm-chart-output)' }}
                                />
                                输出{' '}
                                <span className="font-mono-tabular">
                                  {formatDetailTokens(outTok, compactDetailTokens, transientExactDetail)}
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 text-[var(--tm-success-text)]">
                                <i
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: 'var(--tm-chart-cache-read)' }}
                                />
                                缓存读取{' '}
                                <span className="font-mono-tabular">
                                  {formatDetailTokens(cacheTok, compactDetailTokens, transientExactDetail)}
                                </span>
                              </span>
                              {cacheWriteTok > 0 && (
                                <span className="inline-flex items-center gap-1 text-[var(--tm-warning-text)]">
                                  <i
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: 'var(--tm-chart-cache-write)' }}
                                  />
                                  缓存写入{' '}
                                  <span className="font-mono-tabular">
                                    {formatDetailTokens(cacheWriteTok, compactDetailTokens, transientExactDetail)}
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <dl className="glass-inset rounded-[12px] p-3 grid grid-cols-2 gap-3 text-xs">
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">当前状态</dt>
                            <dd className="text-[var(--tm-text-primary)] font-medium mt-0.5 break-words">
                              {status.label}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">状态依据</dt>
                            <dd className="text-[var(--tm-text-secondary)] mt-0.5 break-words">
                              {status.detail}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">状态观测</dt>
                            <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-0.5">
                              {status.observedAt ? formatShortTime(status.observedAt) : '—'}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">项目</dt>
                            <dd className="text-[var(--tm-text-secondary)] mt-0.5 truncate">
                              {row.projectLabel || '—'}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">最近使用模型</dt>
                            <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-0.5 truncate">
                              {latestModel || '未知'}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">缓存命中率</dt>
                            <dd className="font-mono-tabular text-[var(--tm-success-text)] mt-0.5 font-semibold">
                              {cacheEff ? `${cacheEff.percent.toFixed(1)}%` : '—'}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] text-[var(--tm-text-muted)]">消息数</dt>
                            <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-0.5">
                              {MonitorModel.numeric(row.messageCount) === null
                                ? '—'
                                : MonitorModel.compact(row.messageCount)}
                            </dd>
                          </div>
                          <div className="col-span-2 min-w-0 pt-2 border-t border-[var(--tm-border-subtle)]">
                            <dt className="text-[11px] text-[var(--tm-text-muted)] flex items-center justify-between gap-2">
                              <span>会话 ID</span>
                              <CopyButton
                                text={row.sessionId || row.key}
                                ariaLabel="复制会话 ID"
                                label="复制 ID"
                              />
                            </dt>
                            <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-1 break-all">
                              {row.sessionId || row.key}
                            </dd>
                          </div>
                        </dl>

                        {row.unpricedTokens ? (
                          <InlineAlert tone="amber">
                            {MonitorModel.compact(row.unpricedTokens)} tokens 暂无定价，费用为已知小计
                          </InlineAlert>
                        ) : null}

                        {row.groupRows && (
                          <div className="pt-2.5 border-t border-[var(--tm-border-subtle)] space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--tm-text-secondary)] tabular-nums">
                                <GitBranch className="w-3.5 h-3.5 text-[var(--tm-accent-text)]" aria-hidden="true" />
                                <span>主会话与子代理 · {row.groupRows.length} 条记录</span>
                              </span>
                            </div>
                            <ul className="space-y-2">
                              {row.groupRows.map((member) => {
                                const memberUsage = MonitorModel.sessionUsageDisplay(member);
                                const isMainMember = member.groupRole === 'main';
                                return (
                                  <li key={member.key}>
                                    <button
                                      type="button"
                                      data-session-member={encodeURIComponent(member.key)}
                                      onClick={() => onOpenSessionDetail(member.key)}
                                      className={`tm-pressable w-full min-h-[44px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] border-l-2 ${
                                        isMainMember
                                          ? 'border-l-[var(--tm-accent)]'
                                          : 'border-l-[var(--tm-violet)]'
                                      } rounded-[11px] p-3 text-left space-y-1.5`}
                                    >
                                      <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="inline-flex items-center gap-1.5 min-w-0">
                                          <Badge tone={isMainMember ? 'accent' : 'violet'} size="xs">
                                            {isMainMember ? '主会话' : '子代理'}
                                          </Badge>
                                          <span className={`text-[11px] font-semibold ${clientTone(member.client).text}`}>
                                            {clientName(member.client)}
                                          </span>
                                        </div>
                                        {renderStatusText(
                                          MonitorModel.sessionStatus(member, statusOptions),
                                        )}
                                      </div>
                                      <div className="text-xs font-medium text-[var(--tm-text-primary)] break-words">
                                        {member.title?.trim() ||
                                          `${clientName(member.client)} · ${MonitorModel.sessionModelLabel(member)}`}
                                      </div>
                                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--tm-text-muted)] font-mono-tabular">
                                        <span className="min-w-0 truncate">
                                          {member.sessionId || member.key}
                                        </span>
                                        <span className="shrink-0">
                                          {(() => {
                                            const mRaw = MonitorModel.numeric(member.totalTokens);
                                            const mVal = mRaw !== null ? mRaw : memberUsage.pending ? 0 : null;
                                            return mVal !== null
                                              ? formatDetailTokens(mVal, compactDetailTokens, transientExactDetail)
                                              : memberUsage.tokensText;
                                          })()}
                                          {' · '}
                                          {memberUsage.costText}
                                        </span>
                                        <ChevronRight
                                          className="w-4 h-4 shrink-0 text-[var(--tm-accent-text)]"
                                          aria-hidden="true"
                                        />
                                      </div>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenSessionDetail(row.detailKey || row.key)}
                          data-session-detail={encodeURIComponent(row.detailKey || row.key)}
                          className="tm-pressable w-full min-h-[44px] px-3.5 py-2.5 rounded-[11px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] flex items-center justify-between text-xs font-semibold text-[var(--tm-accent-text)]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{row.groupRows ? '查看主会话详情' : '查看完整详情'}</span>
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </SessionAccordionPanel>
                </MotionSection>
              );
            })}
          </div>

          {remainingCount > 0 && (
            <button
              type="button"
              onClick={onLoadMore}
              className="tm-pressable w-full min-h-[44px] rounded-[13px] glass-panel-interactive text-xs font-semibold text-[var(--tm-accent-text)]"
            >
              再显示 {nextPageBatch} 条（剩余 {remainingCount}）
            </button>
          )}
        </>
      )}
    </div>
  );
};
