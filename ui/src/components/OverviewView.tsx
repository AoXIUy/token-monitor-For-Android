import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Database,
  ChevronDown,
  ChevronRight,
  Gauge,
  Layers,
  MessageSquare,
  Server,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { DeviceIcon } from './DeviceIcon';
import { HistoryChart } from './HistoryChart';
import {
  AnimatedCollapse,
  Badge,
  DetailsDisclosure,
  EmptyState,
  InlineAlert,
  MotionSection,
  ProgressMeter,
  SearchField,
  SectionHeader,
  SegmentedControl,
  StatusBeacon,
} from './ui/Primitives';
import { DeviceBreakdownRow, MonitorModel } from '../model/monitorModel';
import {
  BreakdownKind,
  DeviceData,
  LimitAccountPresentationMap,
  LimitProvider,
  LimitsPrefs,
  MonitorStats,
  PageId,
  PeriodData,
  PeriodId,
  ReportGranularity,
} from '../types/monitor';
import {
  clientTone,
  formatDetailTokens,
  formatExact,
  formatRelativeCountdown,
  PERIOD_LABELS,
  clientName,
  providerName,
} from '../utils/formatters';
import { sha256Hex } from '../utils/limitsPrefs';
import { scrollElementIntoView } from '../utils/motion';

interface OverviewViewProps {
  stats: MonitorStats;
  selected: {
    period: PeriodData | null;
    providers: LimitProvider[];
    device: DeviceData | null;
    expired: boolean;
  };
  period: PeriodId;
  deviceId: string;
  breakdownKind: BreakdownKind;
  onBreakdownChange: (kind: BreakdownKind) => void;
  fixedRangeStatus?: 'native' | 'ready' | 'partial' | 'loading' | 'unavailable';
  fixedRangeRange?: { start: string; end: string } | null;
  detailsAvailable?: boolean;
  statusHealthy?: boolean;
  foreground?: boolean;
  fetchedAt?: number;
  now?: number;
  onSelectDevice?: (deviceId: string) => void;
  onNavigate?: (page: PageId) => void;
  onOpenSessionDetail?: (key: string) => void;
  onSelectToolSessions?: (tool: string) => void;
  onSelectSessionQuery?: (query: string) => void;
  onOpenReports?: (granularity: ReportGranularity) => void;
  onOpenReportWindow?: (granularity?: ReportGranularity) => void;
  recapInviteYear?: string;
  onOpenRecap?: (fromInvite?: boolean) => void;
  onDismissRecapInvite?: (year: string) => void;
  separateQoderClients?: boolean;
  exactTrendTokens?: boolean;
  compactDetailTokens?: boolean;
  transientExactDetail?: boolean;
  onToggleTransientExact?: () => void;
  allTimeProjectsLoading?: boolean;
  limitAccountPresentation?: LimitAccountPresentationMap;
  limitsPrefs?: LimitsPrefs;
}

type BreakdownSortBy = 'tokens' | 'cost';

const BREAKDOWN_SEARCH_LABELS: Record<BreakdownKind, string> = {
  clients: '筛选工具名称',
  devices: '搜索设备名称、ID 或系统',
  models: '筛选模型名称',
  projects: '筛选项目名称',
};

const ROW_STAGGER_CLASSES = [
  'tm-stagger-1',
  'tm-stagger-2',
  'tm-stagger-3',
  'tm-stagger-4',
  'tm-stagger-5',
  'tm-stagger-6',
  'tm-stagger-7',
  'tm-stagger-8',
] as const;

function formatSharePct(pct: number): string {
  if (pct <= 0) return '0.0%';
  return pct >= 0.1 ? `${pct.toFixed(1)}%` : '<0.1%';
}

interface DeviceBreakdownRowCardProps {
  row: DeviceBreakdownRow;
  rank: number;
  staggerClass?: string;
  breakdownSort: BreakdownSortBy;
  activeTokensTotal: number;
  activeCostTotal: number | null;
  isExpanded: boolean;
  onToggle: () => void;
  onSelectDevice?: (deviceId: string) => void;
  compactDetailTokens?: boolean;
  transientExactDetail?: boolean;
  onToggleTransientExact?: () => void;
}

const DeviceBreakdownRowCard: React.FC<DeviceBreakdownRowCardProps> = ({
  row,
  rank,
  staggerClass = '',
  breakdownSort,
  activeTokensTotal,
  activeCostTotal,
  isExpanded,
  onToggle,
  onSelectDevice,
  compactDetailTokens = false,
  transientExactDetail = false,
  onToggleTransientExact,
}) => {
  const tokenPct =
    row.available && row.tokens !== null && activeTokensTotal > 0
      ? Math.min(100, (row.tokens / activeTokensTotal) * 100)
      : 0;
  const costPct =
    row.available && activeCostTotal !== null && activeCostTotal > 0 && row.cost !== null
      ? Math.min(100, (row.cost / activeCostTotal) * 100)
      : null;
  const pct = breakdownSort === 'cost' && costPct !== null ? costPct : tokenPct;
  const osLabel = row.osName
    ? row.osVersion
      ? `${row.osName} ${row.osVersion}`
      : row.osName
    : row.platform || '';
  const subtitleParts = [
    row.hostname && row.hostname !== row.deviceId ? row.deviceId : null,
    osLabel || null,
    row.available && row.stale ? '状态过期' : null,
  ].filter(Boolean) as string[];

  // Note: Do NOT add `truncate` (text-overflow: ellipsis) on spans inside this card;
  // StartupTest asserts full unwrapped/wrapped visibility without ellipsis clipping.
  return (
    <div
      data-breakdown-device={row.deviceId}
      className={`${staggerClass ? `tm-enter-up ${staggerClass} ` : ''}rounded-[12px] bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)] transition-colors duration-150 p-3.5 space-y-2.5`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          data-breakdown-device-toggle={row.deviceId}
          aria-expanded={row.available ? isExpanded : undefined}
          disabled={!row.available}
          onClick={onToggle}
          className={`flex-1 min-w-0 min-h-[44px] text-left flex items-start gap-1.5 py-1 ${
            row.available ? 'cursor-pointer' : 'cursor-default opacity-85'
          }`}
        >
          <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] w-5 shrink-0 pt-0.5">
            {String(rank).padStart(2, '0')}
          </span>
          {row.available && (
            <ChevronRight
              aria-hidden="true"
              className={`w-3.5 h-3.5 shrink-0 mt-0.5 transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                isExpanded
                  ? 'rotate-90 text-[var(--tm-accent)]'
                  : 'text-[var(--tm-text-muted)]'
              }`}
            />
          )}
          <DeviceIcon kind={row.deviceKind} className="w-3.5 h-3.5 text-[var(--tm-accent)] shrink-0 mt-0.5" />
          <i
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${
              !row.available
                ? 'bg-[var(--tm-text-muted)]'
                : row.stale
                ? 'bg-[var(--tm-warning)]'
                : 'bg-[var(--tm-success)]'
            }`}
          />
          <span className="text-[13px] leading-snug font-semibold text-[var(--tm-text-primary)] [overflow-wrap:anywhere] min-w-0">
            {row.label}
          </span>
        </button>

        {onSelectDevice && (
          <button
            type="button"
            data-breakdown-device-filter={row.deviceId}
            onClick={() => onSelectDevice(row.deviceId)}
            aria-label={`筛选设备 ${row.label}`}
            className="tm-pressable inline-flex items-center justify-center gap-1 min-h-[44px] px-3 py-1 rounded-[9px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-border-default)] hover:border-[var(--tm-accent-soft-border)] text-[11px] font-semibold text-[var(--tm-accent-text)] shrink-0"
          >
            <span>筛选</span>
            <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        onClick={row.available ? onToggle : undefined}
        className={`space-y-2 ${row.available ? 'cursor-pointer' : ''}`}
      >
        {subtitleParts.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-snug text-[var(--tm-text-muted)] tabular-nums">
            {row.hostname && row.hostname !== row.deviceId && (
              <span className="font-mono-tabular text-[var(--tm-text-secondary)] [overflow-wrap:anywhere]">
                {row.deviceId}
              </span>
            )}
            {osLabel && <span className="[overflow-wrap:anywhere]">{osLabel}</span>}
            {row.available && row.stale && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--tm-warning-soft-bg)] border border-[var(--tm-warning-soft-border)] text-[11px] text-[var(--tm-warning-text)]">
                状态过期
              </span>
            )}
          </div>
        )}

        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          {row.available ? (
            <>
              <span className="text-[11px] text-[var(--tm-text-muted)]">占比 {formatSharePct(pct)}</span>
              <div className="flex items-baseline gap-2.5 text-xs font-mono-tabular">
                <span
                  role={compactDetailTokens ? 'button' : undefined}
                  tabIndex={compactDetailTokens ? 0 : undefined}
                  data-detail-token-toggle={compactDetailTokens ? 'true' : undefined}
                  onClick={
                    compactDetailTokens
                      ? (e) => {
                          e.stopPropagation();
                          onToggleTransientExact?.();
                        }
                      : undefined
                  }
                  onKeyDown={
                    compactDetailTokens
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onToggleTransientExact?.();
                          }
                        }
                      : undefined
                  }
                  className={`${
                    breakdownSort === 'tokens'
                      ? 'font-semibold text-[var(--tm-text-primary)]'
                      : 'text-[11px] text-[var(--tm-text-muted)]'
                  }${compactDetailTokens ? ' underline decoration-dotted underline-offset-2 cursor-pointer' : ''}`}
                >
                  {formatDetailTokens(row.tokens, compactDetailTokens, transientExactDetail)}
                </span>
                <span
                  className={
                    breakdownSort === 'cost'
                      ? 'font-semibold text-[var(--tm-success-text)]'
                      : 'text-[11px] text-[var(--tm-text-muted)]'
                  }
                >
                  {MonitorModel.money(row.cost)}
                </span>
              </div>
            </>
          ) : (
            <>
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--tm-bg-control)] text-[var(--tm-text-secondary)]">
                {row.expired ? '周期已结束' : '暂无读数'}
              </span>
              <span className="text-xs font-mono-tabular font-semibold text-[var(--tm-text-muted)]">—</span>
            </>
          )}
        </div>

        <ProgressMeter percent={row.available && (row.tokens ?? 0) > 0 ? pct : 0} tone="sky" />
      </div>

      {isExpanded && row.available && (
        <div
          data-breakdown-device-tools={row.deviceId}
          className="tm-enter-up pt-2.5 mt-1 border-t border-[var(--tm-border-subtle)] space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--tm-text-muted)]">
            <span>工具构成</span>
            {row.agentVersion && (
              <span className="font-mono-tabular">Agent v{row.agentVersion}</span>
            )}
          </div>
          {row.clients.length > 0 ? (
            <div className="space-y-2">
              {row.clients.map((tool) => {
                const isUnattributed = tool.id === '__unattributed__';
                const toolPct =
                  row.tokens && row.tokens > 0
                    ? Math.min(100, (tool.tokens / row.tokens) * 100)
                    : 0;
                const tTone = isUnattributed
                  ? { dot: 'bg-[var(--tm-text-muted)]', bar: 'from-slate-400 to-slate-500' }
                  : clientTone(tool.id);
                const toolTitle = isUnattributed ? '未归因' : clientName(tool.label);
                return (
                  <div key={tool.id} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-[11px] flex-wrap">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <i
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${tTone.dot}`}
                          aria-hidden="true"
                        />
                        <span className="text-[var(--tm-text-primary)] [overflow-wrap:anywhere]">{toolTitle}</span>
                        <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] shrink-0">
                          {formatSharePct(toolPct)}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 shrink-0 font-mono-tabular text-[11px]">
                        <span
                          role={compactDetailTokens ? 'button' : undefined}
                          tabIndex={compactDetailTokens ? 0 : undefined}
                          data-detail-token-toggle={compactDetailTokens ? 'true' : undefined}
                          onClick={
                            compactDetailTokens
                              ? (e) => {
                                  e.stopPropagation();
                                  onToggleTransientExact?.();
                                }
                              : undefined
                          }
                          onKeyDown={
                            compactDetailTokens
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onToggleTransientExact?.();
                                  }
                                }
                              : undefined
                          }
                          className={`text-[var(--tm-text-primary)]${
                            compactDetailTokens
                              ? ' underline decoration-dotted underline-offset-2 cursor-pointer'
                              : ''
                          }`}
                        >
                          {formatDetailTokens(tool.tokens, compactDetailTokens, transientExactDetail)}
                        </span>
                        <span className="text-[var(--tm-text-muted)]">{MonitorModel.money(tool.cost)}</span>
                      </div>
                    </div>
                    <ProgressMeter
                      percent={tool.tokens > 0 ? toolPct : 0}
                      tone="custom"
                      barClassName={`bg-gradient-to-r ${tTone.bar}`}
                      heightClass="h-1"
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--tm-text-muted)] py-1">
              {(row.tokens ?? 0) === 0 ? '当前周期暂无工具用量记录' : '该设备暂未上报各工具明细'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  selected,
  period,
  deviceId,
  breakdownKind,
  onBreakdownChange,
  fixedRangeStatus = 'native',
  fixedRangeRange = null,
  detailsAvailable = true,
  statusHealthy = true,
  foreground = true,
  fetchedAt = 0,
  now = Date.now(),
  onSelectDevice,
  onNavigate,
  onOpenSessionDetail,
  onSelectToolSessions,
  onSelectSessionQuery,
  onOpenReports,
  onOpenReportWindow,
  recapInviteYear = '',
  onOpenRecap,
  onDismissRecapInvite,
  separateQoderClients = false,
  exactTrendTokens = false,
  compactDetailTokens = false,
  transientExactDetail = false,
  onToggleTransientExact,
  allTimeProjectsLoading = false,
  limitAccountPresentation,
  limitsPrefs,
}) => {
  const formatTrendTokens = (tokens: unknown) =>
    exactTrendTokens ? formatExact(tokens) : MonitorModel.compact(tokens);
  const formatDetail = (tokens: unknown) =>
    formatDetailTokens(tokens, compactDetailTokens, transientExactDetail);
  const breakdownSectionRef = useRef<HTMLDivElement>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [chartMode, setChartMode] = useState<'daily' | 'cumulative'>('daily');
  const [chartStyle, setChartStyle] = useState<'line' | 'bar'>('line');
  const [showDailyList, setShowDailyList] = useState(false);
  const [breakdownSort, setBreakdownSort] = useState<BreakdownSortBy>('tokens');
  const [breakdownSearch, setBreakdownSearch] = useState('');
  const [showAllBreakdown, setShowAllBreakdown] = useState(false);
  const [expandedBreakdownDevices, setExpandedBreakdownDevices] = useState<Set<string>>(() => new Set());
  const [showAllLimits, setShowAllLimits] = useState(false);
  const [overviewSessionsMode, setOverviewSessionsMode] = useState<'detailed' | 'compact'>('detailed');

  useEffect(() => {
    setShowAllBreakdown(false);
    setExpandedBreakdownDevices(new Set());
  }, [period, deviceId, breakdownKind]);

  // Clear cross-domain search query whenever breakdown dimension changes (tools / devices / models / projects).
  useEffect(() => {
    setBreakdownSearch('');
  }, [breakdownKind]);

  useEffect(() => {
    setShowAllLimits(false);
  }, [deviceId]);

  const p = selected.period;

  const sessionPulse = useMemo(() => {
    if (!p || period === 'allTime' || detailsAvailable === false) return null;
    const allRows = MonitorModel.sessions(p);
    if (!allRows.length) return null;
    const statusOptions = {
      now,
      stats,
      deviceId,
      period,
      connected: statusHealthy,
      foreground,
      fetchedAt,
    };
    const statuses = allRows.map((row) => MonitorModel.sessionStatus(row, statusOptions));
    const { counts } = MonitorModel.filterSessionStatuses(statuses, 'all');
    const paired = allRows.map((row, idx) => ({ row, status: statuses[idx], idx }));
    const priority = (state: string) =>
      state === 'running' ? 0 : state === 'waiting' ? 1 : state === 'ended' ? 2 : 3;
    const topItems = paired
      .slice()
      .sort((a, b) => priority(a.status.state) - priority(b.status.state) || a.idx - b.idx)
      .slice(0, 3);
    const sessionMembers = allRows.flatMap((row) => row.groupRows || [row]);
    const toolHasSessions = new Set(
      sessionMembers.map((m) => m.client).filter(Boolean)
    );
    const modelHasSessions = new Set<string>();
    const projectHasSessions = new Set<string>();
    for (const m of sessionMembers) {
      if (m.latestModel) modelHasSessions.add(m.latestModel);
      for (const modelKey of Object.keys(m.models || {})) {
        if (modelKey) modelHasSessions.add(modelKey);
      }
      if (m.projectLabel) projectHasSessions.add(m.projectLabel);
    }
    return {
      totalCount: allRows.length,
      runningCount: counts.running,
      waitingCount: counts.waiting,
      endedCount: counts.ended,
      topItems,
      toolHasSessions,
      modelHasSessions,
      projectHasSessions,
    };
  }, [p, period, detailsAvailable, now, stats, deviceId, statusHealthy, foreground, fetchedAt]);

  const limitsPulse = useMemo(() => {
    const providers = selected.providers || [];
    if (!providers.length) return null;
    const hasValidReading = (val?: string | null) =>
      Boolean(val) && val !== '暂无读数' && !String(val).startsWith('—');
    const hiddenHashes = new Set(limitsPrefs?.hiddenAccountHashes || []);
    const showRemaining = Boolean(limitsPrefs?.showRemaining);

    const orderedProviders = MonitorModel.limitGroups(providers, stats, deviceId, limitAccountPresentation)
      .flatMap((group) => group.providers);
    const items = orderedProviders
      .map((provider, index) => {
        const account = MonitorModel.limitAccount(provider, stats, deviceId, limitAccountPresentation);
        if (hiddenHashes.size > 0 && hiddenHashes.has(sha256Hex(account.key))) {
          return null;
        }
        const windows = MonitorModel.limitWindows(provider);
        const quotas = windows.map((win) => ({
          win,
          q: MonitorModel.quota(provider, win, { showUsed: !showRemaining }),
        }));
        const validQuotas = quotas.filter(
          (item) => item.q.percent !== null || hasValidReading(item.q.value)
        );
        const metered = validQuotas
          .filter((item) => item.q.percent !== null)
          .slice()
          .sort((a, b) => {
            const usedA = a.q.remaining ? 100 - (a.q.percent ?? 100) : (a.q.percent ?? 0);
            const usedB = b.q.remaining ? 100 - (b.q.percent ?? 100) : (b.q.percent ?? 0);
            return usedB - usedA;
          });
        const spend = MonitorModel.limitSpend(provider).filter((row) => hasValidReading(row.value));
        const balanceDetails = MonitorModel.limitBalanceDetails(provider).filter((row) =>
          hasValidReading(row.value)
        );

        const primary =
          metered[0] ||
          validQuotas[0] ||
          (spend[0]
            ? {
                win: null,
                q: {
                  label: `${spend[0].label}消费`,
                  value: spend[0].value,
                  percent: null,
                  remaining: false,
                },
              }
            : null) ||
          (balanceDetails[0]
            ? {
                win: null,
                q: {
                  label: balanceDetails[0].label,
                  value: balanceDetails[0].value,
                  percent: null,
                  remaining: true,
                },
              }
            : null);

        const secondaryQuotas = validQuotas
          .filter((item) => item !== primary)
          .slice(0, 2)
          .map((item) => item.q);

        const dataTier =
          metered.length > 0
            ? 3
            : validQuotas.length > 0
            ? 2
            : spend.length > 0 || balanceDetails.length > 0
            ? 1
            : 0;
        const hasCollectedData = dataTier > 0;
        const isFresh = (!provider.status || provider.status === 'ok') && !provider.stale;

        const usedScore =
          primary && primary.q.percent !== null
            ? primary.q.remaining
              ? 100 - primary.q.percent
              : primary.q.percent
            : -1;
        const isAbnormal = Boolean(provider.stale || (provider.status && provider.status !== 'ok'));
        const primaryWarn = hasCollectedData && primary !== null ? MonitorModel.limitWarning(primary.q) : null;
        const isWarn = primaryWarn !== null;

        return {
          key: `${account.key}:${index}`,
          provider,
          account,
          primary,
          primaryWarn,
          validQuotas,
          secondaryQuotas,
          dataTier,
          hasCollectedData,
          isFresh,
          usedScore,
          isAbnormal,
          isWarn,
          index,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (!items.length) return null;

    const sortedItems = items.slice().sort((a, b) => {
      if (a.hasCollectedData !== b.hasCollectedData) {
        return Number(b.hasCollectedData) - Number(a.hasCollectedData);
      }
      if (a.isFresh !== b.isFresh) {
        return Number(b.isFresh) - Number(a.isFresh);
      }
      if (a.dataTier !== b.dataTier) {
        return b.dataTier - a.dataTier;
      }
      if (a.isWarn !== b.isWarn) {
        return Number(b.isWarn) - Number(a.isWarn);
      }
      if (b.usedScore !== a.usedScore) {
        return b.usedScore - a.usedScore;
      }
      return a.index - b.index;
    });

    const collectedItems = sortedItems.filter((item) => item.hasCollectedData);
    const warnCount = collectedItems.filter((item) => item.isWarn).length;

    return {
      totalCount: items.length,
      collectedCount: collectedItems.length,
      warnCount,
      collectedItems,
      fallbackItems: sortedItems.slice(0, 3),
    };
  }, [selected.providers, stats, deviceId, limitAccountPresentation, limitsPrefs]);

  const devicesPulse = useMemo(() => {
    const list = stats.devices || [];
    if (deviceId || list.length <= 1) return null;
    const rows = list
      .map((dev, index) => {
        const devSelection = MonitorModel.select(stats, dev.deviceId, period, now);
        const tokens = devSelection.period
          ? MonitorModel.count(devSelection.period.totalTokens)
          : null;
        const cost = MonitorModel.numeric(devSelection.period?.costUsd);
        return {
          device: dev,
          tokens,
          cost,
          expired: devSelection.expired,
          index,
        };
      })
      .sort(
        (a, b) =>
          (b.tokens ?? -1) - (a.tokens ?? -1) ||
          Number(a.device.stale) - Number(b.device.stale) ||
          a.index - b.index
      );
    return rows.slice(0, 4);
  }, [stats, deviceId, period, now]);

  const effectiveBreakdownKind: BreakdownKind =
    deviceId && breakdownKind === 'devices' ? 'clients' : breakdownKind;

  const deviceRows = useMemo(
    () => (deviceId ? [] : MonitorModel.deviceBreakdown(stats, period, now, { separateQoderClients })),
    [stats, period, deviceId, now, separateQoderClients]
  );

  const allBreakdownCounts = useMemo(() => {
    return {
      clients: p ? MonitorModel.breakdown(p, 'clients', { separateQoderClients }).length : 0,
      devices: deviceRows.length,
      models: p ? MonitorModel.breakdown(p, 'models').length : 0,
      projects: p ? MonitorModel.breakdown(p, 'projects').length : 0,
    };
  }, [p, deviceRows, separateQoderClients]);

  if (!p) {
    if (fixedRangeStatus === 'loading') {
      return (
        <div className="space-y-3 tm-enter-fade" aria-busy="true">
          <div className="glass-hero rounded-[20px] px-4 py-4 sm:px-5 space-y-3.5" aria-hidden="true">
            <div className="flex items-center justify-between gap-2">
              <div className="tm-skeleton h-4 w-28 rounded-md" />
              <div className="tm-skeleton h-5 w-24 rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-4 py-1">
              <div className="space-y-2 flex-1">
                <div className="tm-skeleton h-10 w-36 rounded-lg" />
                <div className="tm-skeleton h-3.5 w-44 rounded-md" />
              </div>
              <div className="tm-skeleton w-[96px] h-[96px] rounded-full shrink-0" />
            </div>
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              <div className="tm-skeleton h-14 rounded-[10px]" />
              <div className="tm-skeleton h-14 rounded-[10px]" />
              <div className="tm-skeleton h-14 rounded-[10px]" />
              <div className="tm-skeleton h-14 rounded-[10px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3" aria-hidden="true">
            <div className="tm-kpi-capsule space-y-2.5">
              <div className="tm-skeleton h-4 w-20 rounded-md" />
              <div className="tm-skeleton h-7 w-24 rounded-md" />
              <div className="tm-skeleton h-3 w-28 rounded-md" />
            </div>
            <div className="tm-kpi-capsule space-y-2.5">
              <div className="tm-skeleton h-4 w-24 rounded-md" />
              <div className="tm-skeleton h-7 w-20 rounded-md" />
              <div className="tm-skeleton h-3 w-28 rounded-md" />
            </div>
          </div>
          <EmptyState
            compact
            title="正在同步此范围统计…"
            description="正在向 Hub 读取固定区间扫描与设备历史记录。"
          />
        </div>
      );
    }
    if (fixedRangeStatus === 'partial' || fixedRangeStatus === 'unavailable') {
      return (
        <EmptyState
          title={selected.expired ? '此设备的统计周期已结束' : '当前范围暂无可用统计'}
          description="等待采集设备上传固定区间扫描，或在采集端开启历史记录同步。"
        />
      );
    }
    return (
      <EmptyState
        title={selected.expired ? '此设备的统计周期已结束' : '暂无统计数据'}
        description="等待采集设备向 Hub 上报当前周期的数据。"
      />
    );
  }

  const components = MonitorModel.components(p);
  const cache = MonitorModel.cacheEfficiency(p);
  const cacheRows = MonitorModel.cacheSessions(p);
  const activity = MonitorModel.activityDays(stats);
  const devices = stats.devices || [];
  const activeDevicesCount = devices.filter((d) => !d.stale).length;
  const unpriced = MonitorModel.count(p.unpricedTokens);
  const unclassified = MonitorModel.count(p.unclassifiedTokens);
  const trend = MonitorModel.daily(stats);
  const rows =
    effectiveBreakdownKind === 'devices'
      ? []
      : MonitorModel.breakdown(
          p,
          effectiveBreakdownKind,
          effectiveBreakdownKind === 'clients' ? { separateQoderClients } : undefined
        );
  const totalTokensCount = MonitorModel.count(p.totalTokens);
  const totalCostNum = MonitorModel.numeric(p.costUsd);
  const inputTokensCount = MonitorModel.count(p.inputTokens);
  const outputTokensCount = MonitorModel.count(p.outputTokens);
  const cacheReadTokensCount = MonitorModel.count(p.cacheReadTokens);
  const cacheWriteTokensCount = MonitorModel.count(p.cacheWriteTokens);
  const heroPartsSum =
    inputTokensCount + outputTokensCount + cacheReadTokensCount + cacheWriteTokensCount;

  const avgCostPerMillion =
    totalCostNum !== null && totalCostNum > 0 && totalTokensCount > 0 && unpriced === 0
      ? (totalCostNum / totalTokensCount) * 1_000_000
      : null;

  // Dedupe trend dates for clean daily list keys
  const uniqueTrend = Array.from(
    trend.reduce((acc, row) => {
      if (row?.date) acc.set(row.date, row);
      return acc;
    }, new Map<string, (typeof trend)[number]>()).values(),
  );
  const trendTotalTokens = uniqueTrend.reduce((sum, row) => sum + MonitorModel.count(row.tokens), 0);
  const activeTrendDay =
    uniqueTrend.find((row) => row.date === selectedDate) || uniqueTrend[uniqueTrend.length - 1] || null;
  const activeDayShare =
    activeTrendDay && trendTotalTokens > 0
      ? ((MonitorModel.count(activeTrendDay.tokens) / trendTotalTokens) * 100).toFixed(1)
      : null;

  const searchKeyword = breakdownSearch.trim().toLocaleLowerCase();
  const filteredBreakdownRows = rows.filter((row) => {
    if (!searchKeyword) return true;
    const displayLabel = effectiveBreakdownKind === 'clients' ? clientName(row.label) : row.label;
    return (
      displayLabel.toLocaleLowerCase().includes(searchKeyword) ||
      row.id.toLocaleLowerCase().includes(searchKeyword) ||
      Boolean(row.ids?.some((id) => id.toLocaleLowerCase().includes(searchKeyword)))
    );
  });

  const sortedBreakdownRows =
    breakdownSort === 'cost'
      ? filteredBreakdownRows.slice().sort((a, b) => {
          const costA = a.cost ?? -1;
          const costB = b.cost ?? -1;
          if (costB !== costA) return costB - costA;
          return b.tokens - a.tokens || a.label.localeCompare(b.label);
        })
      : filteredBreakdownRows;

  const activeDeviceTokensTotal = deviceRows.reduce(
    (sum, row) => sum + (row.available && row.tokens !== null ? row.tokens : 0),
    0
  );
  const activeDeviceCosts = deviceRows.filter((row) => row.available && row.cost !== null);
  const activeDeviceCostTotal =
    activeDeviceCosts.length > 0
      ? activeDeviceCosts.reduce((sum, row) => sum + (row.cost as number), 0)
      : null;
  const unavailableDevicesCount = deviceRows.filter((row) => !row.available).length;

  const filteredDeviceRows = deviceRows.filter((row) => {
    if (!searchKeyword) return true;
    return [row.label, row.deviceId, row.hostname, row.osName, row.platform].some((val) =>
      String(val || '').toLocaleLowerCase().includes(searchKeyword)
    );
  });

  const sortedDeviceRows =
    breakdownSort === 'cost'
      ? filteredDeviceRows.slice().sort((a, b) => {
          if (a.available !== b.available) return a.available ? -1 : 1;
          if (a.available && b.available) {
            const costA = a.cost ?? -1;
            const costB = b.cost ?? -1;
            if (costB !== costA) return costB - costA;
            return (
              (b.tokens ?? 0) - (a.tokens ?? 0) ||
              a.label.localeCompare(b.label) ||
              a.deviceId.localeCompare(b.deviceId)
            );
          }
          return (
            Number(a.expired) - Number(b.expired) ||
            a.label.localeCompare(b.label) ||
            a.deviceId.localeCompare(b.deviceId)
          );
        })
      : filteredDeviceRows;

  const visibleRows = showAllBreakdown
    ? sortedBreakdownRows
    : sortedBreakdownRows.slice(0, 30);
  const visibleDeviceRows = showAllBreakdown
    ? sortedDeviceRows
    : sortedDeviceRows.slice(0, 30);
  const totalRawBreakdownCount =
    effectiveBreakdownKind === 'devices' ? deviceRows.length : rows.length;
  const sortedBreakdownCount =
    effectiveBreakdownKind === 'devices' ? sortedDeviceRows.length : sortedBreakdownRows.length;
  const visibleBreakdownCount =
    effectiveBreakdownKind === 'devices' ? visibleDeviceRows.length : visibleRows.length;

  const heroSegments = [
    {
      key: 'input',
      label: '输入',
      count: inputTokensCount,
      colorVar: 'var(--tm-chart-input)',
      textClass: 'text-[var(--tm-chart-input-text,var(--tm-info-text))]',
    },
    {
      key: 'output',
      label: '输出',
      count: outputTokensCount,
      colorVar: 'var(--tm-chart-output)',
      textClass: 'text-[var(--tm-violet-text)]',
    },
    {
      key: 'cacheRead',
      label: '缓存读取',
      count: cacheReadTokensCount,
      colorVar: 'var(--tm-chart-cache-read)',
      textClass: 'text-[var(--tm-success-text)]',
    },
    {
      key: 'cacheWrite',
      label: '缓存写入',
      count: cacheWriteTokensCount,
      colorVar: 'var(--tm-chart-cache-write)',
      textClass: 'text-[var(--tm-warning-text)]',
    },
  ].filter((seg) => seg.count > 0);

  return (
    <div className="space-y-2.5">
      {/* Quiet compact Annual Recap strip keeping the primary Hero commanding above the fold */}
      {recapInviteYear && onOpenRecap && (
        <section
          id="overview-recap-invite"
          aria-label={`${recapInviteYear} 年度回顾邀请`}
          className="tm-enter-up glass-panel rounded-[13px] px-2.5 py-1.5 border-[var(--tm-border-default)] flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span aria-hidden="true" className="tm-icon-badge w-7 h-7 rounded-[8px] shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[12.5px] font-semibold text-[var(--tm-text-primary)] leading-tight truncate">
                {recapInviteYear} 年度回顾已就绪
              </h2>
              <p className="text-[11px] text-[var(--tm-text-muted)] mt-0.5 leading-tight truncate">
                粒子动画与全年分享卡片
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              id="overview-recap-invite-play"
              type="button"
              onClick={() => onOpenRecap(true)}
              className="tm-pressable min-h-[40px] px-3 rounded-[9px] bg-[var(--tm-accent-soft-bg)] hover:brightness-105 border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] font-semibold text-xs inline-flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>立即观看</span>
            </button>
            {onDismissRecapInvite && (
              <button
                id="overview-recap-invite-dismiss"
                type="button"
                aria-label="不再显示年度回顾邀请"
                title="不再显示"
                onClick={() => onDismissRecapInvite(recapInviteYear)}
                className="tm-pressable min-h-[40px] min-w-[40px] rounded-[9px] text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* Primary Hero Card: Elevated Whisper-Glass surface + crisp typography + animated composition ring */}
      <MotionSection
        as="section"
        variant="up"
        stagger={1}
        className="glass-hero tm-usage rounded-[20px] px-4 pb-3.5 pt-2.5 sm:px-5"
      >
        <div className="flex items-center justify-between gap-x-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h2 className="text-[13px] font-semibold text-[var(--tm-text-secondary)] tracking-[-0.01em]">
              {PERIOD_LABELS[period]} Token 用量
            </h2>
            {fixedRangeRange && (
              <span
                data-fixed-range-badge
                className="px-2 py-0.5 rounded-full bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] text-[11px] font-mono-tabular text-[var(--tm-text-muted)]"
              >
                {fixedRangeRange.start === fixedRangeRange.end
                  ? fixedRangeRange.start
                  : `${fixedRangeRange.start} ~ ${fixedRangeRange.end}`}
              </span>
            )}
          </div>

          {deviceId ? (
            <button
              type="button"
              data-clear-device="true"
              onClick={() => onSelectDevice?.('')}
              aria-label="返回全部设备统计"
              className="tm-pressable inline-flex items-center gap-1 min-h-[40px] px-2.5 -mr-1 rounded-full hover:bg-[var(--tm-accent-soft-bg)] text-xs font-semibold text-[var(--tm-accent-text)]"
            >
              <span>全部设备</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate?.('devices')}
              className="tm-pressable inline-flex items-center gap-1.5 min-h-[40px] px-2 -mr-1 rounded-full hover:bg-[var(--tm-bg-control)] text-xs tabular-nums text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)]"
            >
              <StatusBeacon
                tone={activeDevicesCount > 0 ? 'success' : 'muted'}
                pulse={activeDevicesCount > 0}
                size="sm"
              />
              <span>{activeDevicesCount}/{devices.length} 台近期上报</span>
              <ChevronRight size={14} className="text-[var(--tm-text-muted)]" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0 flex-1 py-0.5">
            <div className="token-total text-[clamp(38px,11.5vw,52px)] font-bold tracking-[-0.045em] text-[var(--tm-number)] font-display-tabular leading-none break-all">
              {MonitorModel.compact(p.totalTokens)}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-[var(--tm-text-muted)] tabular-nums break-words">
              <span>精确用量</span>
              <span className="font-mono-tabular font-medium text-[var(--tm-text-secondary)]">
                {formatExact(totalTokensCount)}
              </span>
            </div>
            {unclassified > 0 && (
              <p className="mt-1 text-xs text-[var(--tm-text-muted)] tabular-nums">
                未分类 <span className="font-mono-tabular">{MonitorModel.compact(unclassified)}</span>
              </p>
            )}
            {components && heroPartsSum === 0 && (
              <p className="mt-1 text-xs text-[var(--tm-violet-text)]">
                输出 {MonitorModel.compact(components.output)}
              </p>
            )}
          </div>

          {/* Composition ring: STRICTLY keep only heroSegments circles inside <g> (contract: .tm-usage svg g circle === 4) */}
          {components && heroPartsSum > 0 && (
            <div aria-hidden="true" className="tm-enter-scale relative w-[33%] max-w-[116px] shrink-0">
              <svg viewBox="0 0 120 120" fill="none" className="w-full drop-shadow-[0_4px_12px_rgba(0,0,0,0.12)]">
                <circle
                  cx="60"
                  cy="60"
                  r="58"
                  stroke="var(--tm-border-strong)"
                  strokeOpacity="0.65"
                  strokeWidth="2.5"
                  pathLength="60"
                  strokeDasharray="0.2 0.8"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  stroke="var(--tm-track-bg)"
                  strokeWidth="12.5"
                />
                <g transform="rotate(-90 60 60)">
                  {heroSegments.map((seg, index) => {
                    // Use the same classified total as the legend. Keep tiny segments visible.
                    const start = heroSegments.slice(0, index).reduce((sum, part) => sum + part.count, 0);
                    const share = (seg.count / heroPartsSum) * 100;
                    const gap = heroSegments.length === 1 ? 0 : Math.min(1.1, share / 4);
                    return (
                      <circle
                        key={seg.key}
                        cx="60"
                        cy="60"
                        r="46"
                        pathLength="100"
                        stroke={seg.colorVar}
                        strokeWidth="12.5"
                        strokeDasharray={`${share - gap} 100`}
                        strokeDashoffset={-(start / heroPartsSum) * 100 - gap / 2}
                        className="transition-[stroke-dasharray,stroke-dashoffset,opacity] duration-[460ms] ease-[var(--tm-ease-spring)]"
                      />
                    );
                  })}
                </g>
                <circle
                  cx="60"
                  cy="60"
                  r="32"
                  fill="var(--tm-bg-surface-elevated)"
                  stroke="var(--tm-border-subtle)"
                />
              </svg>
              <Layers className="absolute inset-0 m-auto w-[23%] h-[23%] text-[var(--tm-accent-text)]" strokeWidth={1.7} />
            </div>
          )}
        </div>

        {/* Unified hairline-divided 4-part composition inset tray */}
        {components && heroPartsSum > 0 && (
          <div className="mt-1 rounded-[14px] border border-[var(--tm-border-subtle)] bg-[var(--tm-bg-inset)] overflow-hidden shadow-[var(--tm-shadow-inset)]">
            <dl
              aria-label="已分类 Token 构成"
              className="tm-usage-legend grid gap-px bg-[var(--tm-row-divider)]"
            >
              {heroSegments.map((seg) => (
                <div
                  key={seg.key}
                  className="min-w-0 bg-[var(--tm-bg-inset)] px-2.5 py-2"
                >
                  <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--tm-text-secondary)]">
                    <i
                      aria-hidden="true"
                      className="size-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.colorVar }}
                    />
                    <span className="truncate">{seg.label}</span>
                  </dt>
                  <dd className="mt-1 tabular-nums break-all">
                    <span className="block text-[14px] font-semibold font-mono-tabular text-[var(--tm-number)] leading-tight">
                      {MonitorModel.compact(seg.count)}
                    </span>
                    <span className={`text-[11px] font-mono-tabular font-semibold ${seg.textClass}`}>
                      {((seg.count / heroPartsSum) * 100).toFixed(1)}%
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </MotionSection>

      {/* Secondary KPI Capsules */}
      <MotionSection as="div" variant="up" stagger={2} className="grid grid-cols-2 gap-2.5">
        <section className="tm-kpi-capsule flex flex-col justify-between gap-2.5">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-medium text-[var(--tm-text-secondary)]">
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-[7px] bg-[var(--tm-info-soft-bg)] border border-[var(--tm-info-soft-border)] text-[var(--tm-info)] inline-flex items-center justify-center shrink-0"
              >
                <Wallet size={13} />
              </span>
              <span>费用 · USD</span>
            </h2>
            <div className="text-[24px] sm:text-[26px] font-bold font-display-tabular text-[var(--tm-number)] mt-2 tracking-[-0.03em] leading-none break-all">
              {MonitorModel.money(p.costUsd)}
            </div>
            {avgCostPerMillion !== null && (
              <p className="mt-1.5 text-[11px] font-mono-tabular font-medium text-[var(--tm-info-text)]">
                均价 {MonitorModel.money(avgCostPerMillion)} / 1M
              </p>
            )}
          </div>
          <p className="pt-2 border-t border-[var(--tm-border-subtle)] text-[11px] text-[var(--tm-text-muted)] leading-snug tabular-nums">
            {unpriced ? (
              <>
                <span className="block">
                  <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
                    {MonitorModel.compact(unpriced)}
                  </span>{' '}
                  tokens 暂无定价
                </span>
                <span className="block">仅统计已知费用</span>
              </>
            ) : (
              '按采集端定价统计'
            )}
          </p>
        </section>

        <section data-cache-hit className="tm-kpi-capsule flex flex-col justify-between gap-2.5">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-medium text-[var(--tm-text-secondary)]">
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-[7px] bg-[var(--tm-success-soft-bg)] border border-[var(--tm-success-soft-border)] text-[var(--tm-success)] inline-flex items-center justify-center shrink-0"
              >
                <Database size={13} />
              </span>
              <span>输入缓存命中率</span>
            </h2>
            <div className="text-[24px] sm:text-[26px] font-bold font-display-tabular text-[var(--tm-number)] mt-2 tracking-[-0.03em] leading-none">
              {cache ? `${cache.percent.toFixed(1)}%` : '—'}
            </div>
            {cache && (
              <div className="mt-2">
                <ProgressMeter percent={cache.percent} tone="emerald" />
              </div>
            )}
          </div>
          <p className="pt-2 border-t border-[var(--tm-border-subtle)] text-[11px] text-[var(--tm-text-muted)] leading-snug tabular-nums">
            {cache ? (
              <span className="inline-flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
                <span className="whitespace-nowrap">
                  命中{' '}
                  <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
                    {MonitorModel.compact(cache.hit)}
                  </span>
                </span>
                <span className="opacity-55 select-none" aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  未命中{' '}
                  <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
                    {MonitorModel.compact(cache.miss)}
                  </span>
                </span>
              </span>
            ) : (
              '暂无可用的输入缓存读数'
            )}
          </p>
        </section>
      </MotionSection>

      {/* Cache Sessions Disclosure */}
      {cache && cacheRows.length > 0 && (
        <DetailsDisclosure
          data-cache-sessions=""
          className="tm-enter-up tm-stagger-3 glass-panel rounded-[14px] px-4"
          summary={
            <span className="inline-flex items-center gap-2 text-[var(--tm-accent-text)] font-semibold tabular-nums">
              <Database className="w-3.5 h-3.5 text-[var(--tm-success)] shrink-0" aria-hidden="true" />
              <span>会话缓存明细</span>
              <Badge tone="neutral" size="xs">
                {cacheRows.length}
              </Badge>
            </span>
          }
        >
          <p className="text-[11px] text-[var(--tm-text-muted)] mb-2.5 leading-relaxed">
            按已观测输入量排序，包含已结束会话；输出与未知用量不计入命中率。
          </p>
          <ul className="tm-feathered-list max-h-80 overflow-y-auto pb-3" aria-label="会话缓存命中明细">
            {cacheRows.map((row) => (
              <li key={row.key} className="py-2.5 first:pt-1 last:pb-1 text-xs">
                <div className="flex justify-between items-start gap-2.5">
                  <span className="min-w-0 flex-1 break-words text-[var(--tm-text-primary)] font-medium leading-snug">
                    {row.title}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[var(--tm-success-text)] font-mono-tabular font-semibold">
                      {row.percent.toFixed(1)}%
                    </span>
                    {onOpenSessionDetail && period !== 'allTime' && (
                      <button
                        type="button"
                        onClick={() => onOpenSessionDetail(row.key)}
                        aria-label={`查看会话 ${row.title} 详情`}
                        className="tm-pressable min-h-[40px] px-2.5 rounded-[9px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-border-default)] hover:border-[var(--tm-accent-soft-border)] text-[11px] font-semibold text-[var(--tm-accent-text)]"
                      >
                        详情
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-[var(--tm-text-muted)] mt-1 tabular-nums">
                  {clientName(row.client)} · 命中{' '}
                  <span className="font-mono-tabular">{MonitorModel.compact(row.hit)}</span> · 未命中{' '}
                  <span className="font-mono-tabular">{MonitorModel.compact(row.miss)}</span>
                </p>
              </li>
            ))}
          </ul>
        </DetailsDisclosure>
      )}

      {/* 3. 全局关键状态速览 */}
      {(sessionPulse || limitsPulse || devicesPulse) && (
        <div className="space-y-3">
          {/* 3A. 实时会话速览 */}
          {sessionPulse && (
            <MotionSection
              as="section"
              variant="up"
              stagger={3}
              data-overview-sessions="true"
              className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
            >
              <SectionHeader
                icon={<MessageSquare className="w-4 h-4" />}
                title="实时会话速览"
                badge={
                  <div className="flex items-center gap-1 flex-wrap tabular-nums">
                    {sessionPulse.runningCount > 0 && (
                      <Badge tone="success" size="xs">
                        <StatusBeacon tone="success" pulse={true} size="sm" />
                        <span>{sessionPulse.runningCount} 运行中</span>
                      </Badge>
                    )}
                    {sessionPulse.waitingCount > 0 && (
                      <Badge tone="warning" size="xs">
                        <span>{sessionPulse.waitingCount} 等待</span>
                      </Badge>
                    )}
                    {sessionPulse.runningCount === 0 && sessionPulse.waitingCount === 0 && (
                      <span className="text-[11px] text-[var(--tm-text-muted)]">共 {sessionPulse.totalCount} 个会话</span>
                    )}
                  </div>
                }
                action={
                  <div className="flex items-center gap-1.5">
                    <SegmentedControl<'detailed' | 'compact'>
                      size="sm"
                      tone="neutral"
                      fullWidth={false}
                      ariaLabel="会话速览展示密度"
                      value={overviewSessionsMode}
                      onChange={setOverviewSessionsMode}
                      className="[&>button]:px-1.5 [&>button]:text-[11px]"
                      options={[
                        {
                          value: 'detailed',
                          label: '详细',
                          dataAttrs: { 'data-overview-sessions-mode': 'detailed' },
                        },
                        {
                          value: 'compact',
                          label: '紧凑',
                          dataAttrs: { 'data-overview-sessions-mode': 'compact' },
                        },
                      ]}
                    />
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('sessions')}
                        className="tm-pressable inline-flex items-center gap-0.5 min-h-[42px] px-2.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-[11px] font-semibold text-[var(--tm-accent-text)] tabular-nums whitespace-nowrap"
                      >
                        <span>全部 {sessionPulse.totalCount}</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                }
              />

              <div key={overviewSessionsMode} className="tm-enter-fade tm-feathered-list -mx-1">
                {sessionPulse.topItems.map(({ row, status }) => {
                  const tone = clientTone(row.client);
                  const targetKey = row.detailKey || row.key;
                  const usageDisplay = MonitorModel.sessionUsageDisplay(row);
                  const presentation = MonitorModel.sessionListPresentation(row);
                  const sources = !deviceId
                    ? MonitorModel.sessionDevices(row, stats, period, deviceId)
                    : [];
                  const ageTs = row.lastUsedAt || row.startedAt;
                  const ageShort = MonitorModel.sessionAgeShort(ageTs, now);
                  const ageText = MonitorModel.sessionAgeText(ageTs, now);
                  const isLiveActive = status.state === 'running' || status.state === 'waiting';
                  const showAge =
                    Boolean(ageShort) &&
                    !(overviewSessionsMode === 'compact' && isLiveActive && ageShort === '<1m');
                  const inferred = status.source === 'inferred';
                  const stateTone =
                    status.state === 'running'
                      ? 'text-[var(--tm-success-text)]'
                      : status.state === 'waiting'
                      ? 'text-[var(--tm-warning-text)]'
                      : status.state === 'ended'
                      ? 'text-[var(--tm-info-text)]'
                      : 'text-[var(--tm-text-muted)]';
                  const renderStateIndicator = () => {
                    if (status.state === 'running' && !inferred) {
                      return <StatusBeacon tone="success" pulse={true} size="sm" />;
                    }
                    if (status.state === 'running' && inferred) {
                      return (
                        <i
                          className="w-1.5 h-1.5 rounded-full shrink-0 border border-[var(--tm-success)] bg-[var(--tm-success-soft-bg)]"
                          aria-hidden="true"
                        />
                      );
                    }
                    if (status.state === 'waiting') {
                      return <StatusBeacon tone="warning" pulse={true} size="sm" />;
                    }
                    if (status.state === 'ended') {
                      return <StatusBeacon tone="info" size="sm" />;
                    }
                    return <StatusBeacon tone="muted" size="sm" />;
                  };

                  if (overviewSessionsMode === 'compact') {
                    return (
                      <button
                        key={row.key}
                        type="button"
                        data-overview-session={targetKey}
                        onClick={() =>
                          onOpenSessionDetail
                            ? onOpenSessionDetail(targetKey)
                            : onNavigate?.('sessions')
                        }
                        className="tm-pressable w-full min-h-[44px] text-left px-2 py-2.5 rounded-[10px] hover:bg-[var(--tm-bg-row-hover)] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <i className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
                          <span className="text-xs font-medium text-[var(--tm-text-primary)] truncate min-w-0">
                            {presentation.heading}
                          </span>
                          {sources.length > 0 && (
                            <span className="text-[11px] text-[var(--tm-text-muted)] shrink-0 max-w-[96px] truncate">
                              · {sources[0].hostname}
                              {sources.length > 1 ? ` +${sources.length - 1}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono-tabular text-[11px]">
                          {showAge && (
                            <span
                              role="img"
                              aria-label={ageText}
                              className="text-[var(--tm-text-muted)]"
                            >
                              {ageShort}
                            </span>
                          )}
                          <span className="text-xs font-semibold text-[var(--tm-text-primary)]">
                            {usageDisplay.tokensText}
                          </span>
                          {renderStateIndicator()}
                        </div>
                      </button>
                    );
                  }
                  return (
                    <button
                      key={row.key}
                      type="button"
                      data-overview-session={targetKey}
                      onClick={() =>
                        onOpenSessionDetail
                          ? onOpenSessionDetail(targetKey)
                          : onNavigate?.('sessions')
                      }
                      className="tm-pressable w-full min-h-[52px] text-left px-2 py-2.5 rounded-[10px] hover:bg-[var(--tm-bg-row-hover)] flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <i className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
                          <span className="text-xs font-medium text-[var(--tm-text-primary)] truncate">
                            {presentation.heading}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1 text-[11px] text-[var(--tm-text-muted)]">
                          <span className="min-w-0 max-w-full">
                            <span>{clientName(row.client)}</span>
                            <span aria-hidden="true" className="mx-1">·</span>
                            <span className="font-mono-tabular inline-block max-w-full align-bottom truncate">
                              {MonitorModel.sessionModelLabel(row)}
                            </span>
                          </span>
                          {sources.length > 0 && (
                            <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                              <DeviceIcon kind={sources[0].deviceKind} className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {sources[0].hostname}
                                {sources.length > 1 ? ` +${sources.length - 1}` : ''}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="inline-flex items-baseline justify-end gap-1.5 font-mono-tabular">
                          {showAge && (
                            <span
                              role="img"
                              aria-label={ageText}
                              className="text-[11px] font-normal text-[var(--tm-text-muted)]"
                            >
                              {ageShort}
                            </span>
                          )}
                          <span className="text-xs font-semibold text-[var(--tm-text-primary)]">
                            {usageDisplay.tokensText}
                          </span>
                        </div>
                        <div className={`flex items-center justify-end gap-1.5 text-[11px] mt-0.5 ${stateTone}`}>
                          {renderStateIndicator()}
                          <span>{status.label}</span>
                          {inferred && <span className="opacity-85">(推断)</span>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </MotionSection>
          )}

          {/* 3B. 核心额度速览与预警 */}
          {limitsPulse && (
            <MotionSection
              as="section"
              variant="up"
              stagger={4}
              data-overview-limits="true"
              className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
            >
              <SectionHeader
                icon={<Gauge className="w-4 h-4" />}
                title="核心额度速览"
                badge={
                  limitsPulse.collectedCount > 0 ? (
                    limitsPulse.warnCount > 0 ? (
                      <Badge tone="warning" size="xs" dot>
                        已采集 {limitsPulse.collectedCount} · {limitsPulse.warnCount} 项预警
                      </Badge>
                    ) : (
                      <Badge tone="success" size="xs" dot>
                        已采集 {limitsPulse.collectedCount} 个账户
                      </Badge>
                    )
                  ) : (
                    <Badge tone="neutral" size="xs">
                      共 {limitsPulse.totalCount} 个账户
                    </Badge>
                  )
                }
                action={
                  onNavigate ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('limits')}
                      className="tm-pressable inline-flex items-center gap-0.5 min-h-[42px] px-3 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-[11px] font-semibold text-[var(--tm-accent-text)] whitespace-nowrap"
                    >
                      <span>全部额度</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : undefined
                }
              />

              {limitsPulse.collectedCount === 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate?.('limits')}
                  className="tm-pressable w-full min-h-[48px] text-left px-3.5 py-3 rounded-[11px] bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border border-[var(--tm-border-subtle)] text-xs text-[var(--tm-text-secondary)] flex items-center justify-between gap-2"
                >
                  <span className="leading-relaxed">
                    当前尚无已采集到有效读数的额度账户，点击查看账户配置状态
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--tm-text-muted)] shrink-0" aria-hidden="true" />
                </button>
              ) : (
                <>
                  <div className="tm-feathered-list -mx-1">
                    {(showAllLimits
                      ? limitsPulse.collectedItems
                      : limitsPulse.collectedItems.slice(0, 4)
                    ).map(
                      (
                        {
                          key,
                          provider,
                          account,
                          primary,
                          primaryWarn,
                          validQuotas,
                          isFresh,
                        },
                        itemIdx,
                      ) => {
                        const tone = clientTone(provider.provider);
                        const soleThirdparty =
                          limitsPulse.collectedItems.filter(
                            (entry) => entry.provider.provider === 'thirdparty',
                          ).length === 1;
                        const soleTitle = soleThirdparty
                          ? MonitorModel.soleAccountTitle(provider, account)
                          : '';
                        const displayTitle =
                          soleTitle || account.productLabel || providerName(provider.provider);
                        const rawSubLabel =
                          account.displayName ||
                          (provider.provider === 'devin'
                            ? provider.accountEmail || provider.accountName
                            : provider.accountName || provider.accountEmail) ||
                          account.planLabel ||
                          account.regionLabel ||
                          '';
                        const subLabel =
                          soleTitle && rawSubLabel === soleTitle
                            ? account.planLabel || account.regionLabel || ''
                            : rawSubLabel;
                        const q = primary?.q || null;
                        const formatQuotaVal = (
                          quota: { value: string; remaining?: boolean },
                        ) =>
                          quota.remaining && !String(quota.value).includes('剩余')
                            ? `剩余 ${quota.value}`
                            : quota.value;
                        return (
                          <button
                            key={key}
                            type="button"
                            data-overview-limit={account.key}
                            onClick={() => onNavigate?.('limits')}
                            className={`${
                              itemIdx >= 4 ? 'tm-enter-up ' : ''
                            }tm-pressable w-full text-left px-2 py-3 rounded-[10px] hover:bg-[var(--tm-bg-row-hover)] space-y-2.5`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                <i
                                  className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`}
                                  aria-hidden="true"
                                />
                                <span className="text-xs font-semibold text-[var(--tm-text-primary)] truncate">
                                  {displayTitle}
                                </span>
                                {subLabel && (
                                  <span className="text-[11px] text-[var(--tm-text-muted)] truncate">
                                    · {subLabel}
                                  </span>
                                )}
                              </div>
                              {!isFresh && (
                                <Badge tone="warning" size="xs" className="shrink-0">
                                  历史读数
                                </Badge>
                              )}
                            </div>

                            {validQuotas.length > 0 ? (
                              <div className="space-y-2.5">
                                {validQuotas.map(({ win, q: wq }, wIdx) => {
                                  const winWarning = MonitorModel.limitWarning(wq);
                                  const resetHint = win?.resetsAt
                                    ? formatRelativeCountdown(
                                        win.resetsAt,
                                        now,
                                        win.boundaryKind === 'expiry' ? '已到期' : '即将重置',
                                      )
                                    : wq.description ?? (win?.resetDescription || '');
                                  return (
                                    <div
                                      key={`${wq.label}-${wIdx}`}
                                      data-overview-limit-window={wIdx}
                                      data-limit-warning={winWarning || undefined}
                                      className="space-y-1"
                                    >
                                      <div className="flex items-baseline justify-between gap-2 text-xs">
                                        <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                                          <span className="text-[11px] text-[var(--tm-text-secondary)] truncate">
                                            {wq.label}
                                          </span>
                                          {resetHint && (
                                            <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] truncate">
                                              · {resetHint}
                                            </span>
                                          )}
                                        </div>
                                        <span
                                          className={`text-xs font-mono-tabular font-semibold shrink-0 ${
                                            winWarning === 'exhausted'
                                              ? 'text-[var(--tm-danger-text)]'
                                              : winWarning === 'low'
                                                ? 'text-[var(--tm-warning-text)]'
                                                : 'text-[var(--tm-accent-text)]'
                                          }`}
                                        >
                                          {formatQuotaVal(wq)}
                                        </span>
                                      </div>
                                      {wq.percent !== null && (
                                        <ProgressMeter
                                          percent={wq.percent}
                                          tone={winWarning === 'exhausted' ? 'danger' : winWarning === 'low' ? 'amber' : 'sky'}
                                        />
                                      )}
                                      {wq.detail && (
                                        <div className="!mt-0.5 text-[11px] text-[var(--tm-text-muted)] tabular-nums truncate">
                                          {wq.detail}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <>
                                <div className="flex items-baseline justify-between gap-2 text-xs">
                                  <span className="text-[11px] text-[var(--tm-text-secondary)] truncate min-w-0">
                                    {q ? q.label : '额度详情'}
                                  </span>
                                  <span
                                    className={`text-xs font-mono-tabular font-semibold shrink-0 ${
                                      primaryWarn === 'exhausted'
                                        ? 'text-[var(--tm-danger-text)]'
                                        : primaryWarn === 'low'
                                          ? 'text-[var(--tm-warning-text)]'
                                          : 'text-[var(--tm-accent-text)]'
                                    }`}
                                  >
                                    {q ? formatQuotaVal(q) : '查看详情'}
                                  </span>
                                </div>
                                {q && q.percent !== null && (
                                  <ProgressMeter
                                    percent={q.percent}
                                    tone={primaryWarn === 'exhausted' ? 'danger' : primaryWarn === 'low' ? 'amber' : 'sky'}
                                  />
                                )}
                              </>
                            )}
                          </button>
                        );
                      }
                    )}
                  </div>

                  {limitsPulse.collectedCount > 4 && (
                    <button
                      type="button"
                      data-overview-limits-expand="true"
                      onClick={() => setShowAllLimits((prev) => !prev)}
                      className="tm-pressable w-full min-h-[42px] py-2 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-semibold text-[var(--tm-accent-text)] inline-flex items-center justify-center gap-1"
                    >
                      <span>
                        {showAllLimits
                          ? '收起至前 4 项已采集账户'
                          : `展开全部已采集账户 (${limitsPulse.collectedCount})`}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                          showAllLimits ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}
                </>
              )}
            </MotionSection>
          )}

          {/* 3C. 多设备贡献速览 */}
          {devicesPulse && (
            <MotionSection
              as="section"
              variant="up"
              stagger={5}
              data-overview-devices="true"
              className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
            >
              <SectionHeader
                icon={<Server className="w-4 h-4" />}
                title="设备用量贡献"
                subtitle="轻触卡片筛选单台设备"
                action={
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-overview-devices-jump="true"
                      onClick={() => {
                        onBreakdownChange('devices');
                        scrollElementIntoView(breakdownSectionRef.current, {
                          block: 'start',
                        });
                      }}
                      className="tm-pressable inline-flex items-center gap-0.5 min-h-[42px] px-2.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-[11px] font-semibold text-[var(--tm-accent-text)] whitespace-nowrap"
                    >
                      <span>完整分布</span>
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('devices')}
                        className="tm-pressable inline-flex items-center gap-0.5 min-h-[42px] px-2.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-[11px] font-semibold text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] whitespace-nowrap"
                      >
                        <span>设备页</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                }
              />

              <div className="grid grid-cols-2 gap-2.5">
                {devicesPulse.map(({ device: dev, tokens, cost, expired }, idx) => {
                  const pct =
                    tokens !== null && totalTokensCount > 0
                      ? Math.min(100, (tokens / totalTokensCount) * 100)
                      : 0;
                  const isOddLastCard =
                    devicesPulse.length % 2 === 1 && idx === devicesPulse.length - 1;
                  return (
                    <button
                      key={dev.deviceId}
                      type="button"
                      data-overview-device={dev.deviceId}
                      onClick={() => onSelectDevice?.(dev.deviceId)}
                      className={`tm-pressable text-left p-3 rounded-[12px] bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)] space-y-2 min-w-0 ${
                        isOddLastCard ? 'col-span-2' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <DeviceIcon
                            kind={dev.deviceKind}
                            className="w-3.5 h-3.5 text-[var(--tm-accent)] shrink-0"
                          />
                          <span className="text-xs font-medium text-[var(--tm-text-primary)] truncate">
                            {dev.hostname || dev.deviceId}
                          </span>
                        </div>
                        <StatusBeacon
                          tone={dev.stale ? 'warning' : 'success'}
                          pulse={!dev.stale}
                          size="sm"
                        />
                      </div>

                      <div className="flex items-baseline justify-between gap-1 tabular-nums">
                        <span className="text-xs font-bold font-mono-tabular text-[var(--tm-text-primary)] truncate">
                          {tokens === null ? '—' : MonitorModel.compact(tokens)}
                        </span>
                        <span className="text-[11px] text-[var(--tm-text-muted)] shrink-0">
                          {tokens === null
                            ? expired
                              ? '周期已结束'
                              : '暂无读数'
                            : cost !== null
                            ? MonitorModel.money(cost)
                            : `${pct.toFixed(0)}%`}
                        </span>
                      </div>

                      <ProgressMeter
                        percent={tokens !== null && tokens > 0 ? pct : 0}
                        tone="sky"
                        heightClass="h-1"
                      />
                    </button>
                  );
                })}
              </div>
            </MotionSection>
          )}
        </div>
      )}

      {/* 4. 统一「历史与每日趋势」面板 */}
      {!deviceId && (
        <MotionSection
          as="section"
          variant="up"
          stagger={6}
          className="trend-card glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
        >
          <SectionHeader
            icon={<TrendingUp className="w-4 h-4" />}
            title="每日趋势"
            subtitle="全部设备 · 最近 14 个有记录日"
            badge={
              activity ? (
                <Badge data-active-days="" tone="neutral" size="xs">
                  {activity.complete ? '累计活跃' : '所示日期内活跃'} {activity.count} 天
                </Badge>
              ) : undefined
            }
          />

          {uniqueTrend.length > 0 ? (
            <div className="space-y-3">
              {/* Crisp 2-row selected-day telemetry strip with smooth selection transition */}
              <div className="glass-inset rounded-[12px] px-3 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 text-[11.5px] tabular-nums">
                  <div
                    key={activeTrendDay?.date || 'none'}
                    className="trend-selection tm-enter-fade min-w-0 flex-1"
                    aria-live="polite"
                  >
                    {activeTrendDay ? (
                      <span className="inline-flex items-center gap-x-1.5 gap-y-0.5 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <StatusBeacon
                            tone={chartMode === 'cumulative' ? 'success' : 'info'}
                            size="sm"
                          />
                          <strong className="font-mono-tabular text-[var(--tm-text-primary)]">
                            {activeTrendDay.date}
                          </strong>
                        </span>
                        <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                          <span className="text-[var(--tm-text-muted)]" aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-[var(--tm-accent-text)] font-semibold">
                            {formatTrendTokens(activeTrendDay.tokens)}
                          </span>
                        </span>
                        {MonitorModel.numeric(activeTrendDay.cost) !== null && (
                          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                            <span className="text-[var(--tm-text-muted)]" aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-[var(--tm-success-text)] font-medium">
                              {MonitorModel.money(activeTrendDay.cost)}
                            </span>
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-[var(--tm-text-secondary)]">Token 用量</span>
                    )}
                  </div>
                  {activeDayShare && (
                    <Badge tone="neutral" size="xs" className="font-mono-tabular !px-1.5 text-[11px] shrink-0">
                      占比 {activeDayShare}%
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--tm-text-muted)] tabular-nums">
                  <span>{chartMode === 'cumulative' ? '当前图表按区间累计绘制' : '当前图表按单日用量绘制'}</span>
                  <span className="shrink-0">
                    区间合计{' '}
                    <span className="font-mono-tabular text-[var(--tm-text-secondary)] font-medium">
                      {formatTrendTokens(trendTotalTokens)}
                    </span>
                  </span>
                </div>
              </div>

              <HistoryChart
                trend={uniqueTrend}
                selectedDate={activeTrendDay?.date}
                onSelectDate={setSelectedDate}
                embedded={true}
                exactTrendTokens={exactTrendTokens}
                mode={chartMode}
                onModeChange={setChartMode}
                chartStyle={chartStyle}
                onChartStyleChange={setChartStyle}
              />

              <div className="daily-details pt-2 border-t border-[var(--tm-border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowDailyList((prev) => !prev)}
                  data-daily-toggle="true"
                  aria-expanded={showDailyList}
                  className="tm-pressable w-full min-h-[44px] flex items-center justify-between text-xs font-medium text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] rounded-[8px]"
                >
                  <span className="tabular-nums">查看每日数值明细 ({uniqueTrend.length} 天)</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`w-4 h-4 transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                      showDailyList
                        ? 'rotate-180 text-[var(--tm-accent)]'
                        : 'text-[var(--tm-text-muted)]'
                    }`}
                  />
                </button>
                <AnimatedCollapse open={showDailyList}>
                  <div
                    data-daily-values={showDailyList ? 'true' : undefined}
                    className="mt-2 space-y-1.5 pt-1 max-h-60 overflow-y-auto pr-1"
                  >
                    {uniqueTrend
                      .slice()
                      .reverse()
                      .map((row) => {
                        const isSelected = activeTrendDay?.date === row.date;
                        return (
                          <button
                            key={row.date}
                            type="button"
                            onClick={() => setSelectedDate(row.date)}
                            className={`tm-pressable w-full min-h-[42px] flex items-center justify-between gap-2 text-xs py-2 px-3 rounded-[10px] border font-mono-tabular ${
                              isSelected
                                ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-text-primary)] shadow-[var(--tm-shadow-panel)]'
                                : 'bg-[var(--tm-bg-row)] border-[var(--tm-border-subtle)] text-[var(--tm-text-secondary)] hover:bg-[var(--tm-bg-row-hover)]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              <StatusBeacon
                                tone={isSelected ? 'accent' : 'muted'}
                                size="sm"
                              />
                              <span>{row.date}</span>
                            </span>
                            <div className="flex items-center gap-2.5 min-w-0 justify-end">
                              <span className="text-[var(--tm-text-primary)] font-semibold truncate">
                                {formatTrendTokens(row.tokens)}
                              </span>
                              <span className="text-[var(--tm-text-muted)] min-w-[54px] text-right shrink-0">
                                {MonitorModel.money(row.cost)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </AnimatedCollapse>
              </div>
            </div>
          ) : (
            <EmptyState
              compact
              className="bg-transparent border-[var(--tm-border-subtle)] shadow-none"
              title="暂无历史趋势"
              description="请在采集设备开启历史记录并等待上传。"
            />
          )}
        </MotionSection>
      )}

      {/* 5. 多维用量分布面板 */}
      <section
        id="overview-breakdown"
        ref={breakdownSectionRef}
        className="tm-enter-up tm-stagger-7 glass-panel rounded-[18px] p-4 sm:p-5 space-y-3.5"
      >
        <SectionHeader
          icon={<Layers className="w-4 h-4" />}
          title="用量分布"
          action={
            <SegmentedControl<BreakdownSortBy>
              size="sm"
              tone="neutral"
              fullWidth={false}
              ariaLabel="用量分布排序方式"
              value={breakdownSort}
              onChange={setBreakdownSort}
              options={[
                { value: 'tokens', label: '按 Token', dataAttrs: { 'data-breakdown-sort': 'tokens' } },
                { value: 'cost', label: '按费用', dataAttrs: { 'data-breakdown-sort': 'cost' } },
              ]}
            />
          }
        />

        <SegmentedControl<BreakdownKind>
          ariaLabel="用量分布维度"
          value={effectiveBreakdownKind}
          onChange={onBreakdownChange}
          options={(
            (deviceId
              ? [
                  ['clients', '工具', allBreakdownCounts.clients],
                  ['models', '模型', allBreakdownCounts.models],
                  ['projects', '项目', allBreakdownCounts.projects],
                ]
              : [
                  ['clients', '工具', allBreakdownCounts.clients],
                  ['devices', '设备', allBreakdownCounts.devices],
                  ['models', '模型', allBreakdownCounts.models],
                  ['projects', '项目', allBreakdownCounts.projects],
                ]) as Array<[BreakdownKind, string, number]>
          ).map(([kind, label, count]) => ({
            value: kind,
            label,
            badge: count > 0 ? count : undefined,
            dataAttrs: { 'data-breakdown': kind },
          }))}
        />

        {((effectiveBreakdownKind === 'models' && totalRawBreakdownCount > 0) ||
          totalRawBreakdownCount > 5 ||
          breakdownSearch !== '') && (
          <SearchField
            value={breakdownSearch}
            onChange={(val) => {
              setBreakdownSearch(val);
              setShowAllBreakdown(false);
            }}
            placeholder={`${BREAKDOWN_SEARCH_LABELS[effectiveBreakdownKind]}…`}
            ariaLabel={BREAKDOWN_SEARCH_LABELS[effectiveBreakdownKind]}
            clearAriaLabel="清除分布筛选"
            inputProps={{ 'data-breakdown-search': 'true' }}
          />
        )}

        <div key={effectiveBreakdownKind} className="tm-enter-fade">
          {effectiveBreakdownKind === 'devices' ? (
            visibleDeviceRows.length > 0 ? (
              <div className="space-y-2.5">
                {visibleDeviceRows.map((row, idx) => (
                  <DeviceBreakdownRowCard
                    key={row.deviceId}
                    row={row}
                    rank={idx + 1}
                    staggerClass={idx < ROW_STAGGER_CLASSES.length ? ROW_STAGGER_CLASSES[idx] : ''}
                    breakdownSort={breakdownSort}
                    activeTokensTotal={activeDeviceTokensTotal}
                    activeCostTotal={activeDeviceCostTotal}
                    isExpanded={row.available && expandedBreakdownDevices.has(row.deviceId)}
                    compactDetailTokens={compactDetailTokens}
                    transientExactDetail={transientExactDetail}
                    onToggleTransientExact={onToggleTransientExact}
                    onToggle={() => {
                      if (!row.available) return;
                      setExpandedBreakdownDevices((prev) => {
                        const next = new Set(prev);
                        if (next.has(row.deviceId)) next.delete(row.deviceId);
                        else next.add(row.deviceId);
                        return next;
                      });
                    }}
                    onSelectDevice={onSelectDevice}
                  />
                ))}
              </div>
            ) : (
              <p className="text-center text-xs text-[var(--tm-text-muted)] py-6">
                {searchKeyword ? '无匹配的设备' : '当前周期暂无设备明细'}
              </p>
            )
          ) : visibleRows.length > 0 ? (
            <div className="tm-feathered-list">
              {visibleRows.map((row, idx) => {
                const tokenPct =
                  totalTokensCount > 0 ? Math.min(100, (row.tokens / totalTokensCount) * 100) : 0;
                const costPct =
                  totalCostNum !== null && totalCostNum > 0 && row.cost !== null
                    ? Math.min(100, (row.cost / totalCostNum) * 100)
                    : null;
                const pct =
                  breakdownSort === 'cost' && costPct !== null ? costPct : tokenPct;
                const displayLabel =
                  effectiveBreakdownKind === 'clients' ? clientName(row.label) : row.label;
                const tone =
                  effectiveBreakdownKind === 'clients' ? clientTone(row.id) : clientTone(undefined);
                const drillIds = row.ids && row.ids.length > 0 ? row.ids : [row.id];
                const matchingSessionTools = sessionPulse
                  ? drillIds.filter((id) => sessionPulse.toolHasSessions.has(id))
                  : [];
                const canDrillToolSessions =
                  effectiveBreakdownKind === 'clients' &&
                  period !== 'allTime' &&
                  Boolean(onSelectToolSessions) &&
                  matchingSessionTools.length > 0;
                const canDrillModelSessions =
                  effectiveBreakdownKind === 'models' &&
                  period !== 'allTime' &&
                  Boolean(onSelectSessionQuery) &&
                  Boolean(sessionPulse?.modelHasSessions.has(row.id));
                const canDrillProjectSessions =
                  effectiveBreakdownKind === 'projects' &&
                  period !== 'allTime' &&
                  Boolean(onSelectSessionQuery) &&
                  Boolean(sessionPulse?.projectHasSessions.has(row.label));
                const canDrillSessions =
                  canDrillToolSessions || canDrillModelSessions || canDrillProjectSessions;
                const staggerClass =
                  idx < ROW_STAGGER_CLASSES.length ? `tm-enter-up ${ROW_STAGGER_CLASSES[idx]} ` : '';

                return (
                  <div
                    key={row.id}
                    className={`${staggerClass}py-2.5 first:pt-0.5 last:pb-0.5 space-y-2`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0 text-xs">
                          <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] w-5 shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {effectiveBreakdownKind === 'clients' && (
                            <i
                              className={`w-2 h-2 rounded-[2.5px] shrink-0 ${tone.dot}`}
                              aria-hidden="true"
                            />
                          )}
                          <span className="font-semibold text-[var(--tm-text-primary)] truncate min-w-0">
                            {displayLabel}
                          </span>
                        </div>
                        <div className="pl-7 text-[11px] text-[var(--tm-text-muted)] tabular-nums">
                          占比 {formatSharePct(pct)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right tabular-nums space-y-0.5">
                          <div className="text-[13px] leading-tight">
                            {breakdownSort === 'cost' ? (
                              <span className="font-mono-tabular font-semibold text-[var(--tm-success-text)]">
                                {MonitorModel.money(row.cost)}
                              </span>
                            ) : compactDetailTokens ? (
                              <button
                                type="button"
                                data-detail-token-toggle="true"
                                onClick={() => onToggleTransientExact?.()}
                                className="font-mono-tabular font-semibold text-[var(--tm-number)] underline decoration-dotted underline-offset-2"
                              >
                                {formatDetail(row.tokens)}
                              </button>
                            ) : (
                              <span className="font-mono-tabular font-semibold text-[var(--tm-number)]">
                                {formatDetail(row.tokens)}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] leading-tight">
                            {breakdownSort === 'cost' ? (
                              compactDetailTokens ? (
                                <button
                                  type="button"
                                  data-detail-token-toggle="true"
                                  onClick={() => onToggleTransientExact?.()}
                                  className="font-mono-tabular text-[var(--tm-text-secondary)] underline decoration-dotted underline-offset-2"
                                >
                                  {formatDetail(row.tokens)}
                                </button>
                              ) : (
                                <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
                                  {formatDetail(row.tokens)}
                                </span>
                              )
                            ) : (
                              <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
                                {MonitorModel.money(row.cost)}
                              </span>
                            )}
                          </div>
                        </div>

                        {canDrillSessions && (
                          <button
                            type="button"
                            data-breakdown-tool-sessions={canDrillToolSessions ? row.id : undefined}
                            data-breakdown-model-sessions={canDrillModelSessions ? row.id : undefined}
                            data-breakdown-project-sessions={canDrillProjectSessions ? row.label : undefined}
                            onClick={() => {
                              if (canDrillToolSessions) {
                                onSelectToolSessions?.(
                                  matchingSessionTools.length === 1 ? matchingSessionTools[0] : row.id
                                );
                              } else if (canDrillModelSessions) {
                                onSelectSessionQuery?.(row.id);
                              } else if (canDrillProjectSessions) {
                                onSelectSessionQuery?.(row.label);
                              }
                            }}
                            aria-label={`查看 ${displayLabel} 的会话`}
                            className="tm-pressable inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-border-default)] hover:border-[var(--tm-accent-soft-border)] text-[11px] font-semibold text-[var(--tm-accent-text)] shrink-0"
                          >
                            <span>会话</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <ProgressMeter
                      percent={pct}
                      tone="custom"
                      barClassName={`bg-gradient-to-r ${tone.bar}`}
                    />
                  </div>
                );
              })}
            </div>
          ) : searchKeyword ? (
            <div className="py-6 flex flex-col items-center gap-2 text-center">
              <p className="text-xs text-[var(--tm-text-muted)]">
                {effectiveBreakdownKind === 'models' ? '没有匹配的模型' : '无匹配的分布项'}
              </p>
              <button
                type="button"
                data-breakdown-search-clear="true"
                onClick={() => {
                  setBreakdownSearch('');
                  setShowAllBreakdown(false);
                }}
                className="tm-pressable min-h-[42px] px-3 rounded-[9px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-accent-text)]"
              >
                清除筛选
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--tm-text-muted)] py-6">
              {effectiveBreakdownKind === 'projects' && period === 'allTime' && allTimeProjectsLoading
                ? '正在向 Hub 拉取完整项目明细…'
                : effectiveBreakdownKind === 'projects' && detailsAvailable === false
                  ? '当前范围包含历史记录汇总，暂不含项目分布明细'
                  : '此周期暂无明细'}
            </p>
          )}
        </div>

        {sortedBreakdownCount > 30 && (
          <InlineAlert
            tone="amber"
            action={
              <button
                type="button"
                data-breakdown-expand="true"
                onClick={() => setShowAllBreakdown((prev) => !prev)}
                className="tm-pressable min-h-[42px] px-3 rounded-[9px] bg-[var(--tm-warning-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-warning-soft-border)] text-xs font-semibold text-[var(--tm-warning-text)] whitespace-nowrap"
              >
                {showAllBreakdown ? '收起至前 30 项' : `展开全部 (${sortedBreakdownCount} 项)`}
              </button>
            }
          >
            <span>
              {showAllBreakdown
                ? `已展示全部 ${sortedBreakdownCount} 项明细；总量保持完整。`
                : `仅列出${breakdownSort === 'cost' ? '费用' : '用量'}最高的 ${visibleBreakdownCount} 项，共 ${sortedBreakdownCount} 项；总量保持完整。`}
            </span>
          </InlineAlert>
        )}

        {effectiveBreakdownKind === 'devices' && unavailableDevicesCount > 0 && (
          <InlineAlert tone="sky">
            <span>{unavailableDevicesCount} 台设备当前周期已结束或暂无读数，未计入有效占比。</span>
          </InlineAlert>
        )}

        {effectiveBreakdownKind === 'projects' &&
          (stats.projectsIncomplete || stats.periodProjectsOmitted?.[period]) && (
            <InlineAlert tone="amber">
              <span>部分设备未提供完整项目明细，项目合计可能小于总用量。</span>
            </InlineAlert>
          )}
      </section>

      {/* 6. 报告专区快捷卡片 */}
      {onOpenReports && (
        <MotionSection
          as="section"
          variant="up"
          stagger={8}
          id="overview-reports-card"
          className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3 border-[var(--tm-violet-soft-border)]"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1.5">
              <Badge tone="violet" size="xs">
                <Sparkles className="w-3 h-3 text-[var(--tm-violet)] shrink-0" aria-hidden="true" />
                <span>报告专区 · AI 智能分析</span>
              </Badge>
              <h3 className="text-[15px] font-bold text-[var(--tm-text-primary)] tracking-[-0.015em]">
                周期与项目分析报告
              </h3>
              <p className="text-[11.5px] text-[var(--tm-text-secondary)] leading-relaxed">
                查看主 Hub 生成的日报 / 周报 / 月报排版文档、项目归因与 AI 深度总结
              </p>
            </div>
            <button
              type="button"
              id="open-reports-button"
              onClick={() => onOpenReports('daily')}
              className="tm-pressable min-h-[42px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] inline-flex items-center gap-1 shrink-0"
            >
              <span>进入专区</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['daily', '日报', '今日'],
                ['weekly', '周报', '本周'],
                ['monthly', '月报', '本月'],
              ] as Array<[ReportGranularity, string, string]>
            ).map(([granularity, label, periodHint]) => (
              <button
                key={granularity}
                type="button"
                data-open-report={granularity}
                onClick={() => onOpenReports(granularity)}
                className="glass-panel-interactive min-h-[54px] px-3 py-2 rounded-[12px] text-left flex flex-col justify-between hover:border-[var(--tm-accent-soft-border)]"
              >
                <span className="text-xs font-bold text-[var(--tm-text-primary)]">{label}</span>
                <span className="text-[11px] text-[var(--tm-text-muted)]">{periodHint}</span>
              </button>
            ))}
          </div>

          {onOpenRecap && (
            <button
              type="button"
              id="overview-open-recap"
              onClick={() => onOpenRecap(false)}
              className="tm-pressable w-full min-h-[44px] px-3.5 py-2 rounded-[11px] bg-[var(--tm-accent-soft-bg)] hover:brightness-105 border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">年度回顾 · 粒子动画与分享卡片</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}

          {onOpenReportWindow && (
            <button
              type="button"
              id="overview-open-report-window"
              onClick={() => onOpenReportWindow('daily')}
              className="tm-pressable w-full min-h-[44px] px-3.5 py-2 rounded-[11px] bg-[var(--tm-violet-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-violet-soft-border)] text-xs font-semibold text-[var(--tm-violet-text)] flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-[var(--tm-violet)] shrink-0" aria-hidden="true" />
                <span className="truncate">打开 AI 报告窗口</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[var(--tm-violet-text)] shrink-0" aria-hidden="true" />
            </button>
          )}
        </MotionSection>
      )}

      <p className="text-[11px] text-[var(--tm-text-muted)] text-center leading-relaxed pt-2 pb-2">
        数据来自 Hub · 保留离线设备历史
        <br />
        今日与本月使用各采集设备的本地统计周期
      </p>
    </div>
  );
};
