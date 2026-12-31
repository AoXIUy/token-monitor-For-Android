import type {
  AllTimeProjectsState, BreakdownKind, DailyHistoryRow, DeviceData, LimitAccountPresentationMap, LimitProvider, LimitWarningLevel,
  ModelTokenComponents, MonitorStats, PeriodData, PeriodId, QuotaWindow, SessionDevice, SessionRow, SessionStatusResult,
  SessionToolSubtotal, SubscriptionRow,
} from '../types/monitor';

export interface Selection {
  period: PeriodData | null;
  providers: LimitProvider[];
  device: DeviceData | null;
  expired: boolean;
}
interface BreakdownRow { id: string; ids?: string[]; label: string; tokens: number; cost: number | null; components?: ModelTokenComponents }
export interface DeviceBreakdownRow {
  id: string;
  deviceId: string;
  label: string;
  hostname: string | null;
  deviceKind: string;
  platform: string | null;
  osName: string | null;
  osVersion: string | null;
  agentVersion: string | null;
  stale: boolean;
  updatedAt: string | null;
  status: 'active' | 'expired' | 'missing';
  available: boolean;
  expired: boolean;
  tokens: number | null;
  cost: number | null;
  clients: BreakdownRow[];
}
interface CacheEfficiency { hit: number; miss: number; percent: number }
interface SessionOptions {
  now?: number;
  stats?: MonitorStats;
  deviceId?: string;
  period?: PeriodId;
  connected?: boolean;
  foreground?: boolean;
  fetchedAt?: number;
}
interface SessionDetail {
  row: SessionRow;
  period: PeriodId;
  owners: Array<SessionDevice & { updatedAt?: string; receivedAt?: string; session: Omit<SessionRow, 'key'> }>;
  children: Array<{ key: string; label: string }>;
  parentKey: string;
  models: BreakdownRow[];
  providers: Array<{ label: string; tokens: number }>;
  context: { contextTokens: number; contextWindow: number; percentUsed: number } | null;
  promptCache: { minutes: number; expiresAt: number } | null;
  tokensPerSecond: number | null;
}
export interface FixedRangeResolution {
  status: 'native' | 'ready' | 'partial' | 'loading' | 'unavailable';
  period: PeriodId;
  range: { start: string; end: string } | null;
  detailsAvailable: boolean;
  deviceDetailsAvailable: Record<string, boolean>;
  projectedStats: MonitorStats | null;
  reason: string;
}
export interface AllTimeProjectsResolution {
  status: 'native' | 'loading' | 'ready' | 'partial';
  projectedStats: MonitorStats | null;
  pendingCount: number;
  recoveredCount: number;
}
export interface SessionListPresentation {
  heading: string;
  detailHeading: string;
  titled: boolean;
  usesProjectHeading: boolean;
  showInlineSessionId: boolean;
}
export interface SubscriptionPresentationPeriod {
  id: string;
  planName: string;
  amountMinor: number | null;
  currency: string;
  interval: string;
  intervalCount: number;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  nextRenewalOverride: string;
}
export interface SubscriptionPresentationTopUp {
  id: string;
  date: string;
  amountMinor: number | null;
  creditAmountMinor: number | null;
  creditCurrency: string;
}
export interface SubscriptionPresentation {
  isCustom: boolean;
  customName: string;
  customColor: string;
  customIcon: string;
  customIconMonochrome: boolean;
  bindingMode: 'none' | 'account';
  customAccountName: string;
  accountLabel: string;
  periods: SubscriptionPresentationPeriod[];
  planName: string;
  currency: string;
  interval: string;
  intervalCount: number;
  autoRenew: boolean;
  startDate: string;
  endDate: string;
  nextRenewalOverride: string;
  topUps: SubscriptionPresentationTopUp[];
}
export interface MonitorModelApi {
  numeric(value: unknown): number | null;
  count(value: unknown): number;
  clientLabel(id?: string): string;
  compact(value: unknown): string;
  money(value: unknown, currency?: string): string;
  isDerivedPeriod(value?: string): boolean;
  normalizePeriodTabOrder(value: unknown): PeriodId[];
  resolveFixedRange(stats: MonitorStats | null, period: PeriodId, payload?: unknown, now?: number): FixedRangeResolution;
  resolveAllTimeProjects(stats: MonitorStats | null, payload?: AllTimeProjectsState | null): AllTimeProjectsResolution;
  select(stats: MonitorStats | null, deviceId: string, period: PeriodId, now?: number): Selection;
  breakdown(period: PeriodData | null, kind: Exclude<BreakdownKind, 'devices'>, options?: { separateQoderClients?: boolean }): BreakdownRow[];
  deviceBreakdown(stats: MonitorStats | null, period: PeriodId, now?: number, options?: { separateQoderClients?: boolean }): DeviceBreakdownRow[];
  sessions(period: PeriodData | null, search?: string, options?: { sortBy?: 'recent' | 'tokens' | 'cost' }): SessionRow[];
  sessionUsageDisplay(row: Pick<SessionRow, 'totalTokens' | 'costUsd' | 'tokenDataUnavailable'>): {
    pending: boolean;
    tokensText: string;
    costText: string;
  };
  sessionListPresentation(row: SessionRow): SessionListPresentation;
  sessionAgeShort(value?: string | number | null, now?: number): string;
  sessionAgeText(value?: string | number | null, now?: number): string;
  filterSessionTools(rows: SessionRow[], tool?: string): { rows: SessionRow[]; tools: string[]; tool: string };
  sessionToolSubtotal(
    period: PeriodData | null | undefined,
    rows: SessionRow[],
    client: string,
    options?: { incomplete?: boolean },
  ): SessionToolSubtotal | null;
  filterSessionStatuses(statuses: SessionStatusResult[], filter?: 'all' | 'running' | 'waiting' | 'ended'): {
    counts: { running: number; waiting: number; ended: number }; indices: number[];
  };
  deviceKind(value?: string): string;
  sessionDevices(row: SessionRow, stats: MonitorStats, period: PeriodId, deviceId?: string): SessionDevice[];
  sessionDetail(stats: MonitorStats, key: string, options?: SessionOptions): SessionDetail | null;
  sessionStatus(row: SessionRow, options: SessionOptions): SessionStatusResult;
  sessionReasoningEffort(row: SessionRow): string | null;
  sessionLatestModel(row: SessionRow): string | null;
  sessionModelLabel(row: SessionRow): string;
  sessionMainModelLabel(row: SessionRow): string;
  sessionCacheEfficiency(row: SessionRow): CacheEfficiency | null;
  cacheEfficiency(period: PeriodData | null): CacheEfficiency | null;
  cacheSessions(period: PeriodData): Array<CacheEfficiency & { key: string; client?: string; title: string }>;
  daily(stats: MonitorStats): DailyHistoryRow[];
  activityDays(stats: MonitorStats): { count: number; complete: boolean } | null;
  widgetHistory(stats: MonitorStats | null | undefined, fetchedAt: number): {
    recentDays: number; sevenDayDays: number; sevenDayTokens: number | null; peakDayTokens: number | null;
  };
  widgetTrend(stats: MonitorStats | null | undefined, fetchedAt: number): {
    recentDays: number;
    sevenDayDays: number;
    sevenDayTokens: number | null;
    peakDayTokens: number | null;
    sevenDayPeakTokens: number | null;
    sevenDayAvgTokens: number | null;
    bars: Array<{ dayLabel: string; recorded: boolean; heightPct: number; tokens: number | null; isToday: boolean }>;
  };
  components(period: PeriodData): { cached: number; output: number; cachePercent: string } | null;
  limitSelectionKey(provider: LimitProvider): string;
  limitAccount(provider: LimitProvider, stats?: MonitorStats | null, deviceId?: string, presentation?: LimitAccountPresentationMap | null): { key: string; sourceLabel: string; displayName?: string; planLabel?: string; productLabel?: string; regionLabel?: string };
  soleAccountTitle(provider: LimitProvider, account?: { displayName?: string } | null): string;
  limitGroups(providers: LimitProvider[], stats?: MonitorStats | null, deviceId?: string, presentation?: LimitAccountPresentationMap | null): Array<{key: string; label: string; linked: boolean; providers: LimitProvider[]}>;
  limitSpend(provider: LimitProvider): Array<{key: string; label: string; value: string}>;
  limitBalanceDetails(provider: LimitProvider): Array<{key: string; label: string; value: string}>;
  quotaTrendBounds(provider: LimitProvider, window: QuotaWindow, now: number): { start: number; end: number; cycle: boolean };
  quota(provider: LimitProvider, window: QuotaWindow, options?: { showUsed?: boolean }): { label: string; value: string; percent: number | null; remaining?: boolean; detail?: string; description?: string };
  limitWarning(input: number | { percent: number | null; remaining?: boolean } | null | undefined): LimitWarningLevel;
  limitWindows(provider: LimitProvider): QuotaWindow[];
  limitHasHistory(provider: LimitProvider): boolean;
  subscriptionAmount(row: SubscriptionRow): number | null;
  subscriptionPresentation(row: SubscriptionRow): SubscriptionPresentation;
}

// The APK loads the tested model before React. Keep status, balance and detail
// calculations in that authoritative module instead of forking them in TS.
if (!window.MonitorModel) throw new Error('Packaged MonitorModel is missing');
export const MonitorModel = window.MonitorModel as MonitorModelApi;
