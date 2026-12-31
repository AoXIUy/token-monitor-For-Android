import React, { useMemo } from 'react';
import {
  Activity,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Cpu,
  HardDrive,
  Layers,
  MemoryStick,
  MonitorCheck,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DeviceIcon, FleetIcon } from './DeviceIcon';
import {
  Badge,
  EmptyState,
  InlineAlert,
  MotionSection,
  ProgressMeter,
  SegmentedControl,
  StatusBeacon,
  type MotionStagger,
} from './ui/Primitives';
import {
  buildSparklineSegments,
  buildSystemFleetRows,
  computeMetricStats,
  formatSystemMetric,
  ramUsedPercent,
} from '../systemMonitorState.js';
import { MonitorModel } from '../model/monitorModel';
import type {
  MonitorStats,
  SystemDeviceReading,
  SystemMetricKey,
  SystemMonitorState,
  SystemSortField,
} from '../types/monitor';

interface SystemMonitorViewProps {
  stats: MonitorStats;
  systemMonitor: SystemMonitorState;
  connected: boolean;
  statusHealthy: boolean;
  foreground: boolean;
  fetchedAt: number;
  now: number;
  onRefresh: () => void;
  onSelectSort: (sortBy: SystemSortField) => void;
  onTogglePause: (orderedIds: string[]) => void;
  onSelectDevice: (deviceId: string) => void;
  onSelectMetric: (metric: SystemMetricKey) => void;
  onSelectWindow: (minutes: 1 | 5 | 15) => void;
}

const SORT_OPTIONS: ReadonlyArray<{ id: SystemSortField; label: string }> = [
  { id: 'default', label: '默认' },
  { id: 'cpu', label: 'CPU' },
  { id: 'ram', label: '内存' },
  { id: 'gpu', label: 'GPU' },
  { id: 'rx', label: '网络' },
  { id: 'read', label: '磁盘' },
  { id: 'sessions', label: '活跃会话' },
];

const METRIC_META: Record<
  SystemMetricKey,
  {
    label: string;
    primaryField: 'cpu' | 'ram' | 'gpu' | 'rx' | 'read';
    secondaryField?: 'tx' | 'write';
    primarySubLabel?: string;
    secondarySubLabel?: string;
    stroke: string;
    secondaryStroke?: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  cpu: {
    label: 'CPU',
    primaryField: 'cpu',
    stroke: '#10b981',
    icon: Cpu,
  },
  ram: {
    label: '内存',
    primaryField: 'ram',
    stroke: '#8b5cf6',
    icon: MemoryStick,
  },
  gpu: {
    label: 'GPU',
    primaryField: 'gpu',
    stroke: '#3b82f6',
    icon: MonitorCheck,
  },
  net: {
    label: '网络',
    primaryField: 'rx',
    secondaryField: 'tx',
    primarySubLabel: '下载',
    secondarySubLabel: '上传',
    stroke: '#06b6d4',
    secondaryStroke: '#67e8f9',
    icon: ArrowDownUp,
  },
  disk: {
    label: '磁盘',
    primaryField: 'read',
    secondaryField: 'write',
    primarySubLabel: '读取',
    secondarySubLabel: '写入',
    stroke: '#f59e0b',
    secondaryStroke: '#fcd34d',
    icon: HardDrive,
  },
};

const METRIC_ORDER: readonly SystemMetricKey[] = ['cpu', 'ram', 'gpu', 'net', 'disk'];

function clampStagger(index: number): MotionStagger {
  return Math.min(8, Math.max(1, index)) as MotionStagger;
}

function segmentsToPath(segments: Array<Array<[number, number]>>): string {
  return segments
    .filter((seg) => seg.length > 0)
    .map((seg) => {
      if (seg.length === 1) {
        const [x, y] = seg[0];
        return `M${x} ${y}h0.01`;
      }
      return `M${seg.map(([x, y]) => `${x} ${y}`).join('L')}`;
    })
    .join('');
}

function segmentsToAreaPath(segments: Array<Array<[number, number]>>, height: number): string {
  return segments
    .filter((seg) => seg.length > 1)
    .map((seg) => {
      const firstX = seg[0][0];
      const lastX = seg[seg.length - 1][0];
      return `M${seg.map(([x, y]) => `${x} ${y}`).join('L')}L${lastX} ${height}L${firstX} ${height}Z`;
    })
    .join('');
}

const MetricSparkline: React.FC<{
  points: SystemDeviceReading[];
  metricKey: SystemMetricKey;
  windowMinutes: number;
  width: number;
  height: number;
  mini?: boolean;
}> = ({ points, metricKey, windowMinutes, width, height, mini = false }) => {
  const meta = METRIC_META[metricKey];
  const anchorAt = points.length ? points[points.length - 1].at : undefined;
  const secondaryMax = useMemo(() => {
    if (!meta.secondaryField || !points.length) return undefined;
    const peak = Math.max(
      0,
      ...points.flatMap((p) => [
        typeof p[meta.primaryField] === 'number' && Number.isFinite(p[meta.primaryField])
          ? (p[meta.primaryField] as number)
          : 0,
        typeof p[meta.secondaryField!] === 'number' && Number.isFinite(p[meta.secondaryField!])
          ? (p[meta.secondaryField!] as number)
          : 0,
      ]),
    );
    return Math.max(1024, peak * 1.15);
  }, [points, meta.primaryField, meta.secondaryField]);

  const primary = useMemo(
    () =>
      buildSparklineSegments(points, meta.primaryField, {
        width,
        height,
        windowMinutes,
        maxVal: secondaryMax,
        anchorAt,
      }),
    [points, meta.primaryField, width, height, windowMinutes, secondaryMax, anchorAt],
  );

  const secondary = useMemo(
    () =>
      meta.secondaryField
        ? buildSparklineSegments(points, meta.secondaryField, {
            width,
            height,
            windowMinutes,
            maxVal: secondaryMax,
            anchorAt,
          })
        : null,
    [points, meta.secondaryField, width, height, windowMinutes, secondaryMax, anchorAt],
  );

  const primaryLine = segmentsToPath(primary.segments);
  const primaryArea = segmentsToAreaPath(primary.segments, height - 2);
  const secondaryLine = secondary ? segmentsToPath(secondary.segments) : '';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={mini ? 'w-full h-9 overflow-visible' : 'w-full h-36 overflow-visible'}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${meta.label} 趋势图`}
    >
      {!mini && (
        <g stroke="currentColor" strokeOpacity="0.12" strokeDasharray="3 3" strokeWidth="1">
          <line x1="4" y1={height * 0.25} x2={width - 4} y2={height * 0.25} />
          <line x1="4" y1={height * 0.5} x2={width - 4} y2={height * 0.5} />
          <line x1="4" y1={height * 0.75} x2={width - 4} y2={height * 0.75} />
        </g>
      )}
      {primaryArea && <path d={primaryArea} fill={meta.stroke} fillOpacity={mini ? 0.1 : 0.14} />}
      {secondaryLine && meta.secondaryStroke && (
        <path
          d={secondaryLine}
          fill="none"
          stroke={meta.secondaryStroke}
          strokeWidth={mini ? 1.3 : 1.8}
          strokeDasharray={mini ? undefined : '4 2'}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {primaryLine && (
        <path
          d={primaryLine}
          fill="none"
          stroke={meta.stroke}
          strokeWidth={mini ? 1.6 : 2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {primary.lastPoint && (
        <circle
          cx={primary.lastPoint[0]}
          cy={primary.lastPoint[1]}
          r={mini ? 2.4 : 3.5}
          fill={meta.stroke}
        />
      )}
      {secondary?.lastPoint && meta.secondaryStroke && (
        <circle
          cx={secondary.lastPoint[0]}
          cy={secondary.lastPoint[1]}
          r={mini ? 2 : 3}
          fill={meta.secondaryStroke}
        />
      )}
    </svg>
  );
};

export const SystemMonitorView: React.FC<SystemMonitorViewProps> = ({
  stats,
  systemMonitor,
  connected,
  statusHealthy,
  foreground,
  fetchedAt,
  now,
  onRefresh,
  onSelectSort,
  onTogglePause,
  onSelectDevice,
  onSelectMetric,
  onSelectWindow,
}) => {
  const devices = stats.devices || [];

  // Count running/waiting sessions per device from current today period for clean card separation (#2435).
  const activeSessionsByDevice = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const dev of devices) {
      const todayPeriod = MonitorModel.select(stats, dev.deviceId, 'today', now).period;
      if (!todayPeriod?.sessions) {
        counts[dev.deviceId] = 0;
        continue;
      }
      const rows = MonitorModel.sessions(todayPeriod);
      let active = 0;
      for (const row of rows) {
        const st = MonitorModel.sessionStatus(row, {
          now,
          stats,
          deviceId: dev.deviceId,
          period: 'today',
          connected: statusHealthy,
          foreground,
          fetchedAt,
        });
        if (st.state === 'running' || st.state === 'waiting') active += 1;
      }
      counts[dev.deviceId] = active;
    }
    return counts;
  }, [devices, stats, now, statusHealthy, foreground, fetchedAt]);

  const fleetRows = useMemo(
    () => buildSystemFleetRows(systemMonitor, devices, activeSessionsByDevice, now),
    [systemMonitor, devices, activeSessionsByDevice, now],
  );

  const reportingCount = fleetRows.filter((row) => row.reading !== null).length;
  const orderedIds = useMemo(() => fleetRows.map((row) => row.deviceId), [fleetRows]);

  const selectedRow = systemMonitor.selectedDeviceId
    ? fleetRows.find((row) => row.deviceId === systemMonitor.selectedDeviceId) || null
    : null;

  // Fatal Hub-level incompatibility or missing secret degrades cleanly without disturbing /api/stats.
  if (
    systemMonitor.errorCode === 'unsupported_hub' ||
    systemMonitor.errorCode === 'secret_required' ||
    systemMonitor.errorCode === 'service_unavailable' ||
    systemMonitor.errorCode === 'unauthorized'
  ) {
    return (
      <div className="space-y-3" data-system-monitor-view="error">
        <EmptyState
          icon={<Activity className="w-6 h-6" />}
          title={
            systemMonitor.errorCode === 'unsupported_hub'
              ? 'Hub 暂不支持系统监控'
              : systemMonitor.errorCode === 'secret_required' ||
                  systemMonitor.errorCode === 'service_unavailable'
                ? '系统监控需要配置 Hub 密钥'
                : 'Hub 认证失败'
          }
          description={systemMonitor.error}
          action={
            connected ? (
              <button
                type="button"
                onClick={onRefresh}
                className="tm-pressable min-h-[44px] px-4 rounded-[11px] bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>重新检测</span>
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  // In-place single-device drill-down view (#2438).
  if (selectedRow) {
    const row = selectedRow.reading;
    const activeMetric = systemMonitor.selectedMetric;
    const activeMeta = METRIC_META[activeMetric];
    const statItems = computeMetricStats(
      selectedRow.history,
      activeMetric,
      systemMonitor.windowMinutes,
      row,
    );
    const activeHistory = selectedRow.history;
    const windowMs = systemMonitor.windowMinutes * 60_000;
    const anchorAt = row?.at || (activeHistory.length ? activeHistory[activeHistory.length - 1].at : now);
    const startLabel = new Date(anchorAt - windowMs).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const endLabel =
      systemMonitor.paused || !row
        ? new Date(anchorAt).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          })
        : '现在';

    return (
      <div className="space-y-3" data-system-device-detail={selectedRow.deviceId}>
        <MotionSection stagger={1} className="glass-hero rounded-[16px] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-system-back="true"
              onClick={() => onSelectDevice('')}
              className="tm-pressable min-h-[42px] px-3 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-text-primary)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>全部设备</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-system-pause="true"
                aria-pressed={systemMonitor.paused}
                onClick={() => onTogglePause(orderedIds)}
                className={`tm-pressable min-h-[42px] px-3 rounded-[10px] border inline-flex items-center gap-1.5 text-xs font-semibold ${
                  systemMonitor.paused
                    ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
                    : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)]'
                }`}
              >
                {systemMonitor.paused ? (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>继续</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>暂停</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="tm-icon-badge w-10 h-10 rounded-[12px] shrink-0">
                <DeviceIcon kind={selectedRow.deviceKind} className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-[var(--tm-text-primary)] truncate">
                  {selectedRow.name}
                </h2>
                <p className="text-[11px] text-[var(--tm-text-muted)] truncate mt-0.5 tabular-nums">
                  <span className="font-mono-tabular">{selectedRow.deviceId}</span>
                  {selectedRow.osLabel ? ` · ${selectedRow.osLabel}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <Badge tone={row ? 'success' : 'neutral'} size="xs">
                <StatusBeacon
                  tone={row ? (systemMonitor.paused ? 'warning' : 'success') : 'muted'}
                  pulse={Boolean(row && !systemMonitor.paused)}
                  size="sm"
                />
                <span>{systemMonitor.paused ? '已暂停' : selectedRow.freshnessText}</span>
              </Badge>
              {selectedRow.activeSessions > 0 && (
                <Badge tone="accent" size="xs">
                  <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>活跃会话 {selectedRow.activeSessions}</span>
                </Badge>
              )}
            </div>
          </div>
        </MotionSection>

        {systemMonitor.error && (
          <InlineAlert tone="amber">{systemMonitor.error}</InlineAlert>
        )}

        {!row ? (
          <EmptyState
            icon={<Activity className="w-6 h-6" />}
            title="此设备暂未上报系统读数"
            description="在对应电脑的同步设置中开启「分享总读数到 Hub」（或在无界面 Agent 中设置 TOKEN_MONITOR_SYSTEM=1）后，即可在此查看实时指标。"
          />
        ) : (
          <>
            {/* 5 Selectable Metric Tiles with inline sparklines */}
            <div className="grid grid-cols-2 gap-2">
              {METRIC_ORDER.map((key, idx) => {
                const meta = METRIC_META[key];
                const Icon = meta.icon;
                const active = activeMetric === key;
                const primaryVal = formatSystemMetric(meta.primaryField, row[meta.primaryField]);
                const secondaryVal = meta.secondaryField
                  ? formatSystemMetric(meta.secondaryField, row[meta.secondaryField])
                  : key === 'ram'
                    ? `${Math.round(ramUsedPercent(row) ?? 0)}%`
                    : '';
                const ramTotalText = key === 'ram' ? `/ ${formatSystemMetric('total', row.total)}` : '';

                return (
                  <button
                    key={key}
                    type="button"
                    data-system-metric={key}
                    aria-pressed={active}
                    onClick={() => onSelectMetric(key)}
                    className={`tm-pressable text-left rounded-[14px] p-3 border space-y-2 transition-colors ${
                      idx === METRIC_ORDER.length - 1 ? 'col-span-2' : ''
                    } ${
                      active
                        ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] ring-1 ring-[var(--tm-border-accent)]'
                        : 'glass-panel hover:border-[var(--tm-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-text-primary)]">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{meta.label}</span>
                      </span>
                      {secondaryVal && (
                        <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] truncate">
                          {meta.secondarySubLabel ? `${meta.secondarySubLabel} ${secondaryVal}` : secondaryVal}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1 font-display-tabular">
                      {meta.primarySubLabel && (
                        <span className="text-[10.5px] text-[var(--tm-text-muted)]">
                          {meta.primarySubLabel}
                        </span>
                      )}
                      <span className="text-base font-bold text-[var(--tm-number)]">{primaryVal}</span>
                      {ramTotalText && (
                        <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)]">
                          {ramTotalText}
                        </span>
                      )}
                    </div>
                    <MetricSparkline
                      points={activeHistory}
                      metricKey={key}
                      windowMinutes={systemMonitor.windowMinutes}
                      width={160}
                      height={36}
                      mini
                    />
                  </button>
                );
              })}
            </div>

            {/* Focused Metric Chart & Window Controls */}
            <MotionSection stagger={2} className="glass-panel rounded-[18px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[var(--tm-text-primary)]">
                    {activeMeta.label} 实时曲线
                  </span>
                  {activeMeta.primarySubLabel && activeMeta.secondarySubLabel && (
                    <span className="text-[11px] text-[var(--tm-text-muted)]">
                      实线 {activeMeta.primarySubLabel} · 虚线 {activeMeta.secondarySubLabel}
                    </span>
                  )}
                </div>
                <SegmentedControl<'1' | '5' | '15'>
                  size="sm"
                  tone="neutral"
                  fullWidth={false}
                  ariaLabel="曲线时间范围"
                  value={String(systemMonitor.windowMinutes) as '1' | '5' | '15'}
                  onChange={(v) => onSelectWindow(Number(v) as 1 | 5 | 15)}
                  options={[
                    { value: '1', label: '1分', dataAttrs: { 'data-system-window': '1' } },
                    { value: '5', label: '5分', dataAttrs: { 'data-system-window': '5' } },
                    { value: '15', label: '15分', dataAttrs: { 'data-system-window': '15' } },
                  ]}
                />
              </div>

              <div className="rounded-[12px] glass-inset p-3 space-y-2">
                <MetricSparkline
                  points={activeHistory}
                  metricKey={activeMetric}
                  windowMinutes={systemMonitor.windowMinutes}
                  width={360}
                  height={140}
                />
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--tm-text-muted)]">
                  <span>{startLabel}</span>
                  <span>{endLabel}</span>
                </div>
              </div>

              <div
                className={`grid gap-2 tabular-nums ${
                  statItems.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {statItems.map((item) => (
                  <div key={item.label} className="rounded-[10px] glass-inset px-2.5 py-2 min-w-0">
                    <div className="text-[11px] text-[var(--tm-text-muted)] truncate">
                      {item.label}
                    </div>
                    <div className="text-xs font-bold font-mono-tabular text-[var(--tm-text-primary)] mt-0.5 truncate">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </MotionSection>
          </>
        )}

        <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--tm-text-muted)]">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--tm-accent-text)]" aria-hidden="true" />
          <span>仅读取通过 Hub 共享的汇总系统指标；进程名称与 PID 仅保留在各电脑本机。</span>
        </div>
      </div>
    );
  }

  // Fleet System Monitor Overview (#2118, #2435, #2438).
  return (
    <div className="space-y-3" data-system-monitor-view="fleet">
      <MotionSection stagger={1} className="glass-hero rounded-[16px] p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="tm-icon-badge w-8 h-8 rounded-[10px] shrink-0" aria-hidden="true">
              <FleetIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[var(--tm-text-muted)] leading-none">
                跨设备系统监控
              </p>
              <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-bold font-display-tabular text-[var(--tm-number)] leading-none">
                  {reportingCount}
                </span>
                <span className="text-xs text-[var(--tm-text-secondary)]">
                  / {fleetRows.length} 台正在上报
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-system-pause="true"
              aria-pressed={systemMonitor.paused}
              onClick={() => onTogglePause(orderedIds)}
              className={`tm-pressable min-h-[40px] px-3 rounded-[10px] border inline-flex items-center gap-1.5 text-xs font-semibold ${
                systemMonitor.paused
                  ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
                  : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)]'
              }`}
            >
              {systemMonitor.paused ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>继续</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>暂停</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Stable default order vs live metric ranking (#2435) */}
        <div
          role="group"
          aria-label="系统监控排序方式"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5"
        >
          {SORT_OPTIONS.map((opt) => {
            const active = systemMonitor.sortBy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-system-sort={opt.id}
                aria-pressed={active}
                disabled={systemMonitor.paused}
                onClick={() => onSelectSort(opt.id)}
                className={`tm-pressable min-h-[36px] shrink-0 px-2.5 rounded-full text-xs font-semibold border whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none ${
                  active
                    ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)]'
                    : 'glass-inset text-[var(--tm-text-secondary)] hover:border-[var(--tm-border-strong)] hover:text-[var(--tm-text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </MotionSection>

      {systemMonitor.error && (
        <InlineAlert tone="amber">{systemMonitor.error}</InlineAlert>
      )}

      {fleetRows.length === 0 ? (
        <EmptyState
          icon={<FleetIcon className="w-6 h-6" />}
          title="还没有上报系统读数的设备"
          description="系统监控默认关闭（Opt-in）。在桌面端「同步设置」开启「分享总读数到 Hub」，或在无界面 Agent 中设置 TOKEN_MONITOR_SYSTEM=1 后即可在此查看。进程名仅保留在电脑本机。"
        />
      ) : (
        <>
          {reportingCount === 0 && !systemMonitor.loading && (
            <InlineAlert tone="sky">
              当前暂无设备开启系统读数共享。请在电脑端「同步设置」启用「分享总读数到 Hub」（需要已配置密钥的 Hub；进程名与 PID 仅保留在本机）。
            </InlineAlert>
          )}

          {fleetRows.map((item, idx) => {
            const row = item.reading;
            const memPct = ramUsedPercent(row);

            return (
              <MotionSection
                key={item.deviceId}
                stagger={clampStagger(idx + 2)}
                data-system-device-card={item.deviceId}
                className="glass-panel rounded-[18px] p-4 space-y-3"
              >
                {/* Clean separation between device metadata and AI session count / freshness (#2435, #2438) */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className={`size-10 rounded-[12px] border flex items-center justify-center shrink-0 ${
                        row
                          ? 'tm-icon-badge'
                          : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-subtle)] text-[var(--tm-text-muted)]'
                      }`}
                    >
                      <DeviceIcon kind={item.deviceKind} className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14.5px] font-bold text-[var(--tm-text-primary)] truncate">
                        {item.name}
                      </h3>
                      <p className="text-[11px] text-[var(--tm-text-muted)] truncate mt-0.5 tabular-nums">
                        <span className="font-mono-tabular">{item.deviceId}</span>
                        {item.osLabel ? ` · ${item.osLabel}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge tone={row ? 'success' : 'neutral'} size="xs">
                      <StatusBeacon
                        tone={row ? (systemMonitor.paused ? 'warning' : 'success') : 'muted'}
                        pulse={Boolean(row && !systemMonitor.paused)}
                        size="sm"
                      />
                      <span>{row && systemMonitor.paused ? '已暂停' : item.freshnessText}</span>
                    </Badge>
                    {item.activeSessions > 0 && (
                      <Badge tone="accent" size="xs">
                        <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>活跃会话 {item.activeSessions}</span>
                      </Badge>
                    )}
                  </div>
                </div>

                {row ? (
                  <>
                    {/* CPU + RAM primary bars */}
                    <div className="rounded-[13px] glass-inset p-3 space-y-2.5 tabular-nums">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-baseline justify-between gap-1 text-[11px]">
                            <span className="text-[var(--tm-text-muted)]">CPU</span>
                            <span className="font-mono-tabular font-bold text-[var(--tm-number)]">
                              {formatSystemMetric('cpu', row.cpu)}
                            </span>
                          </div>
                          <ProgressMeter
                            percent={row.cpu ?? 0}
                            tone={row.cpu !== null && row.cpu >= 85 ? 'amber' : 'emerald'}
                            heightClass="h-[5px]"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-baseline justify-between gap-1 text-[11px]">
                            <span className="text-[var(--tm-text-muted)]">内存</span>
                            <span className="font-mono-tabular font-bold text-[var(--tm-number)] truncate">
                              {formatSystemMetric('ram', row.ram, true)} / {formatSystemMetric('total', row.total, true)}
                            </span>
                          </div>
                          <ProgressMeter
                            percent={memPct ?? 0}
                            tone={memPct !== null && memPct >= 85 ? 'amber' : 'sky'}
                            heightClass="h-[5px]"
                          />
                        </div>
                      </div>

                      {/* Compact secondary strip: GPU, Net, Disk */}
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--tm-border-subtle)] text-[11px]">
                        <div className="min-w-0">
                          <div className="text-[var(--tm-text-muted)]">GPU</div>
                          <div className="font-mono-tabular font-semibold text-[var(--tm-text-primary)] mt-0.5 truncate">
                            {formatSystemMetric('gpu', row.gpu)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[var(--tm-text-muted)]">网络 ↓/↑</div>
                          <div className="font-mono-tabular font-semibold text-[var(--tm-text-primary)] mt-0.5 truncate">
                            {formatSystemMetric('rx', row.rx, true)} / {formatSystemMetric('tx', row.tx, true)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[var(--tm-text-muted)]">磁盘 读/写</div>
                          <div className="font-mono-tabular font-semibold text-[var(--tm-text-primary)] mt-0.5 truncate">
                            {formatSystemMetric('read', row.read, true)} / {formatSystemMetric('write', row.write, true)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-system-open-device={item.deviceId}
                      onClick={() => onSelectDevice(item.deviceId)}
                      className="group tm-pressable w-full min-h-[42px] px-3.5 rounded-[12px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] flex items-center justify-between text-xs font-semibold text-[var(--tm-accent-text)]"
                    >
                      <span>查看实时曲线与统计</span>
                      <ArrowRight
                        className="w-4 h-4 text-[var(--tm-accent)] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </button>
                  </>
                ) : (
                  <div className="rounded-[12px] glass-inset px-3 py-2.5 text-xs text-[var(--tm-text-muted)] flex items-center justify-between gap-2">
                    <span>此设备未开启系统读数共享或超过 45 秒未更新</span>
                  </div>
                )}
              </MotionSection>
            );
          })}
        </>
      )}

      <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--tm-text-muted)]">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--tm-accent-text)]" aria-hidden="true" />
        <span>仅读取通过 Hub 共享的汇总系统指标；进程名称与 PID 仅保留在各电脑本机。</span>
      </div>
    </div>
  );
};
