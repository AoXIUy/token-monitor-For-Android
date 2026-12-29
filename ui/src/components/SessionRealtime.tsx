import { useEffect, useId, useMemo, useState } from 'react';
import { Activity, ChevronDown, Gauge, Zap } from 'lucide-react';
import type { MonitorStats } from '../types/monitor';
import {
  Badge,
  ProgressMeter,
  StatusBeacon,
  StatusBeaconTone,
} from './ui/Primitives';

interface Point {
  start: number;
  end: number;
  tokens: number;
  rate: number;
}
interface Reading {
  state: 'live' | 'idle' | 'waiting' | 'stale' | 'unavailable';
  tokensPerSecond: number | null;
  tokensPerMinute: number | null;
  sampledAt: number | null;
  intervalMs: number | null;
  points: Point[];
}
interface Source {
  deviceId: string;
  hostname: string;
  identity: string;
  at: number;
  outputTokens: number;
  available: boolean;
}
interface RateApi {
  sessionSources(stats: MonitorStats, key: string, now: number): Source[];
  createTracker(): {
    observe(source: Source | null, now: number): Reading;
    read(now?: number): Reading;
    reset(): void;
  };
  chart(points: Point[], now: number): { segments: string[]; peak: number };
}

const rates = (window as typeof window & { TokenMonitorSessionRealtime: RateApi })
  .TokenMonitorSessionRealtime;

const STATE_META: Record<
  Reading['state'],
  {
    label: string;
    badgeTone: 'success' | 'info' | 'warning' | 'neutral';
    beaconTone: StatusBeaconTone;
    pulse: boolean;
    frameClass: string;
  }
> = {
  live: {
    label: '实时观测中',
    badgeTone: 'success',
    beaconTone: 'success',
    pulse: true,
    frameClass: 'border-[var(--tm-success-soft-border)] bg-[var(--tm-bg-row)]',
  },
  idle: {
    label: '本次采样无新增输出',
    badgeTone: 'info',
    beaconTone: 'info',
    pulse: false,
    frameClass: 'border-[var(--tm-info-soft-border)] bg-[var(--tm-bg-row)]',
  },
  waiting: {
    label: '等待下一次来源采样',
    badgeTone: 'warning',
    beaconTone: 'warning',
    pulse: true,
    frameClass: 'border-[var(--tm-warning-soft-border)] bg-[var(--tm-bg-row)]',
  },
  stale: {
    label: '来源尚未更新',
    badgeTone: 'warning',
    beaconTone: 'warning',
    pulse: false,
    frameClass: 'border-[var(--tm-border-default)] bg-[var(--tm-bg-row)]',
  },
  unavailable: {
    label: '来源数据不可用',
    badgeTone: 'neutral',
    beaconTone: 'muted',
    pulse: false,
    frameClass: 'border-[var(--tm-border-subtle)] bg-[var(--tm-bg-row)]',
  },
};

const format = (value: number | null) =>
  value === null
    ? '—'
    : new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value);

function segmentAreaPath(pointsStr: string): string {
  const coords = pointsStr.trim().split(/\s+/).filter(Boolean);
  if (coords.length < 2) return '';
  const firstX = coords[0].split(',')[0];
  const lastX = coords[coords.length - 1].split(',')[0];
  if (!firstX || !lastX) return '';
  return `M${coords[0]} ${coords
    .slice(1)
    .map((pt) => `L${pt}`)
    .join(' ')} L${lastX},72 L${firstX},72 Z`;
}

export function SessionRealtime({
  stats,
  detailKey,
  deviceId,
  available,
  foreground,
}: {
  stats: MonitorStats;
  detailKey: string;
  deviceId: string;
  available: boolean;
  foreground: boolean;
}) {
  const gradientId = useId().replace(/:/g, '');
  const [clock, setClock] = useState(Date.now);
  const [observedAt, setObservedAt] = useState(clock);
  const [selected, setSelected] = useState(deviceId || '');
  const nowMs = Math.max(clock, observedAt);
  const sources = useMemo(
    () => rates.sessionSources(stats, detailKey, nowMs),
    [stats, detailKey, nowMs],
  );
  const owner = selected
    ? sources.find((source) => source.deviceId === selected)
    : sources.find((source) => source.available) || sources[0];
  const target = owner?.deviceId || selected;
  const tracker = useMemo(() => rates.createTracker(), [detailKey, target]);
  const [snapshot, setSnapshot] = useState<{
    tracker: typeof tracker;
    reading: Reading;
  }>(() => ({
    tracker,
    reading: tracker.read(nowMs),
  }));
  const reading = snapshot.tracker === tracker ? snapshot.reading : tracker.read(nowMs);

  useEffect(() => {
    if (!foreground) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [foreground]);

  useEffect(() => {
    if (!foreground) tracker.reset();
    const observedNow = Date.now();
    const currentSources = rates.sessionSources(stats, detailKey, observedNow);
    const resolvedOwner = selected
      ? currentSources.find((source) => source.deviceId === selected)
      : currentSources.find((source) => source.available) || currentSources[0];
    if (resolvedOwner && !selected) {
      setSelected(resolvedOwner.deviceId);
    }
    const targetId = resolvedOwner?.deviceId || selected;
    const observedSource = currentSources.find((source) => source.deviceId === targetId);
    const next = tracker.observe(
      available && foreground ? observedSource || null : null,
      observedNow,
    );
    setObservedAt(observedNow);
    setSnapshot({ tracker, reading: next });
    // Source counters are observed from stats only; the one-second clock merely
    // expires readings and moves the chart. Duplicate source times add no point.
  }, [stats, detailKey, selected, available, foreground, clock, tracker]);

  const drawing = useMemo(() => rates.chart(reading.points, nowMs), [reading.points, nowMs]);
  const lastCoord = useMemo(() => {
    if (!drawing.segments.length) return null;
    const lastSeg = drawing.segments[drawing.segments.length - 1]?.trim();
    if (!lastSeg) return null;
    const lastPair = lastSeg.split(/\s+/).at(-1);
    if (!lastPair) return null;
    const [rawX, rawY] = lastPair.split(',');
    const cx = Number(rawX);
    const cy = Number(rawY);
    return Number.isFinite(cx) && Number.isFinite(cy) ? { cx, cy } : null;
  }, [drawing.segments]);
  const stateMeta = STATE_META[reading.state];
  const hasChartData = reading.points.length > 0 && drawing.segments.length > 0;
  const showSourceSelect = sources.length > 1 || (Boolean(selected) && !owner);
  const throughputPct =
    hasChartData && reading.tokensPerSecond !== null && drawing.peak > 0
      ? Math.max(0, Math.min(100, (reading.tokensPerSecond / drawing.peak) * 100))
      : null;

  return (
    <div
      className={`rounded-[15px] border p-3.5 space-y-3 transition-[border-color,background-color] duration-[240ms] ease-[var(--tm-ease-smooth)] ${stateMeta.frameClass}`}
      data-session-realtime="true"
      data-realtime-state={reading.state}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-2 min-w-0">
          <span className="tm-icon-badge w-6 h-6 shrink-0" aria-hidden="true">
            <Activity className="w-3.5 h-3.5" />
          </span>
          <h4 className="text-xs font-semibold tracking-tight text-[var(--tm-text-primary)]">
            实时观测速率
          </h4>
        </div>
        <p role="status" className="m-0">
          <Badge tone={stateMeta.badgeTone} size="xs">
            <StatusBeacon
              tone={stateMeta.beaconTone}
              pulse={stateMeta.pulse}
              size="sm"
            />
            <span>{stateMeta.label}</span>
          </Badge>
        </p>
      </div>

      {showSourceSelect && (
        <label className="block text-xs text-[var(--tm-text-secondary)] space-y-1.5">
          <span className="font-medium">速率来源设备</span>
          <div className="relative">
            <select
              aria-label="速率来源设备"
              value={target}
              onChange={(event) => setSelected(event.target.value)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 py-2 rounded-[11px] glass-inset border border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] text-xs font-medium text-[var(--tm-text-primary)] focus-visible:outline-none focus-visible:border-[var(--tm-border-accent)] focus-visible:shadow-[0_0_0_3px_var(--tm-focus-glow),var(--tm-shadow-inset)] transition-[border-color,box-shadow] duration-150"
            >
              {selected && !owner && (
                <option value={selected} className="bg-[var(--tm-bg-dialog)] text-[var(--tm-text-primary)]">
                  {selected}（不可用）
                </option>
              )}
              {sources.map((source) => (
                <option key={source.deviceId} value={source.deviceId} className="bg-[var(--tm-bg-dialog)] text-[var(--tm-text-primary)]">
                  {source.hostname} · {source.deviceId}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="w-4 h-4 text-[var(--tm-text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
            />
          </div>
        </label>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <div
          className={`glass-inset rounded-[12px] p-3 min-w-0 space-y-1.5 transition-opacity duration-200 ${
            reading.state === 'unavailable' ? 'opacity-65' : ''
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--tm-text-muted)]">
            <Zap className="w-3 h-3 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
            <span>实时输出</span>
          </span>
          <div className="text-xl font-bold text-[var(--tm-accent-text)] font-display-tabular break-words leading-tight">
            <span data-rate-output="second">{format(reading.tokensPerSecond)}</span>{' '}
            <span className="text-[11px] text-[var(--tm-text-muted)] font-mono-tabular font-normal">
              tok/s
            </span>
          </div>
          {throughputPct !== null && (
            <ProgressMeter
              percent={throughputPct}
              tone={reading.state === 'live' ? 'emerald' : 'sky'}
              heightClass="h-[3px]"
            />
          )}
        </div>

        <div
          className={`glass-inset rounded-[12px] p-3 min-w-0 space-y-1.5 transition-opacity duration-200 ${
            reading.state === 'unavailable' ? 'opacity-65' : ''
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--tm-text-muted)]">
            <Gauge className="w-3 h-3 text-[var(--tm-success)] shrink-0" aria-hidden="true" />
            <span>同一采样间隔折算</span>
          </span>
          <div className="text-xl font-bold text-[var(--tm-success-text)] font-display-tabular break-words leading-tight">
            <span data-rate-output="minute">{format(reading.tokensPerMinute)}</span>{' '}
            <span className="text-[11px] text-[var(--tm-text-muted)] font-mono-tabular font-normal">
              tok/min
            </span>
          </div>
        </div>
      </div>

      <div className="glass-inset rounded-[12px] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--tm-text-secondary)] flex-wrap">
          <span>最近五分钟 · 输出 tok/s</span>
          {hasChartData && (
            <Badge tone="accent" size="xs" className="font-mono-tabular">
              峰值 {format(drawing.peak)} tok/s
            </Badge>
          )}
        </div>

        {hasChartData ? (
          <div className="tm-enter-fade grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 items-stretch">
            {/* Dedicated Y-axis gutter outside SVG plot so scale labels never collide with curve */}
            <div
              aria-hidden="true"
              className="flex flex-col justify-between text-right text-[11px] font-mono-tabular text-[var(--tm-chart-axis)] min-w-[28px] py-0.5 select-none"
            >
              <span>{drawing.peak > 0 ? format(drawing.peak) : ''}</span>
              <span>{drawing.peak > 0 ? format(drawing.peak / 2) : ''}</span>
              <span>0</span>
            </div>
            <div className="min-w-0">
              <svg
                viewBox="0 0 280 76"
                role="img"
                aria-label="最近五分钟实时输出速率趋势"
                style={{ color: 'var(--tm-chart-primary)' }}
                className="w-full aspect-[280/76] block"
                data-realtime-chart="true"
              >
                <defs>
                  <linearGradient id={`rt-fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
                    <stop offset="65%" stopColor="currentColor" stopOpacity="0.08" />
                    <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                <line
                  x1="0"
                  y1="4"
                  x2="280"
                  y2="4"
                  stroke="var(--tm-chart-grid)"
                  strokeDasharray="3 4"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1="0"
                  y1="38"
                  x2="280"
                  y2="38"
                  stroke="var(--tm-chart-grid)"
                  strokeDasharray="3 4"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1="0"
                  y1="72"
                  x2="280"
                  y2="72"
                  stroke="var(--tm-border-default)"
                  vectorEffect="non-scaling-stroke"
                />
                {drawing.segments.map((points, index) => {
                  const area = segmentAreaPath(points);
                  return area ? (
                    <path key={`area-${index}`} d={area} fill={`url(#rt-fill-${gradientId})`} />
                  ) : null;
                })}
                {drawing.segments.map((points, index) => (
                  <polyline
                    key={index}
                    points={points}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {lastCoord && (
                  <>
                    {reading.state === 'live' && (
                      <>
                        <circle
                          cx={lastCoord.cx}
                          cy={lastCoord.cy}
                          r="8"
                          fill="currentColor"
                          fillOpacity="0.14"
                        />
                        <circle
                          cx={lastCoord.cx}
                          cy={lastCoord.cy}
                          r="5"
                          fill="currentColor"
                          fillOpacity="0.28"
                        />
                      </>
                    )}
                    <circle
                      cx={lastCoord.cx}
                      cy={lastCoord.cy}
                      r="3"
                      fill="currentColor"
                      stroke="var(--tm-bg-inset)"
                      strokeWidth="1.2"
                    />
                  </>
                )}
              </svg>
            </div>
            <div className="col-start-2 flex justify-between text-[11px] text-[var(--tm-text-muted)] tabular-nums">
              <span>−5 分钟</span>
              <span>现在</span>
            </div>
          </div>
        ) : (
          <div
            data-realtime-chart="true"
            role="img"
            aria-label="最近五分钟实时输出速率趋势"
            className="tm-enter-fade rounded-[10px] border border-dashed border-[var(--tm-border-default)] bg-[var(--tm-bg-row)] px-3 py-4 flex items-center justify-center gap-2 text-center"
          >
            <StatusBeacon
              tone={stateMeta.beaconTone}
              pulse={stateMeta.pulse}
              size="sm"
            />
            <p className="text-xs text-[var(--tm-text-muted)]">
              获得两个有效读数后开始绘制趋势。
            </p>
          </div>
        )}

        {reading.sampledAt !== null && (
          <p className="text-[11px] text-[var(--tm-text-muted)] tabular-nums pt-1.5 border-t border-[var(--tm-border-subtle)]">
            来源采样{' '}
            <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
              {new Date(reading.sampledAt).toLocaleTimeString('zh-CN', { hour12: false })}
            </span>
            {' · 间隔 '}
            <span className="font-mono-tabular text-[var(--tm-text-secondary)]">
              {(Number(reading.intervalMs) / 1000).toFixed(1)} 秒
            </span>
          </p>
        )}
      </div>

      <p className="text-[11px] text-[var(--tm-text-muted)] leading-relaxed">
        新增输出 ÷ 来源采样间隔；tok/min 为同一间隔折算。打开后开始监控。
        仅在回复结束时写入的日志会形成批量观测，不代表逐 Token 流速。离线或缺少新读数时不补造趋势。
      </p>
    </div>
  );
}
