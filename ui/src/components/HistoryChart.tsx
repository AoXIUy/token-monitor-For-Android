import React, { useId, useMemo, useRef, useState } from 'react';
import { Activity, BarChart3, TrendingUp } from 'lucide-react';
import type { DailyHistoryRow } from '../types/monitor';
import { MonitorModel } from '../model/monitorModel';
import { formatExact } from '../utils/formatters';
import { usePrefersReducedMotion } from '../hooks/useReducedMotion';
import { SegmentedControl } from './ui/Primitives';

export interface HistoryChartProps {
  trend: DailyHistoryRow[];
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  embedded?: boolean;
  exactTrendTokens?: boolean;
  mode?: 'daily' | 'cumulative';
  onModeChange?: (mode: 'daily' | 'cumulative') => void;
  chartStyle?: 'line' | 'bar';
  onChartStyleChange?: (style: 'line' | 'bar') => void;
}

const VIEW_WIDTH = 320;
const VIEW_HEIGHT = 126;
const PLOT_TOP = 14;
const PLOT_BOTTOM = 112;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const PLOT_LEFT = 44;
const PLOT_RIGHT = 312;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const EDGE_HIT_EXTEND = 14;

export function HistoryChart({
  trend,
  selectedDate,
  onSelectDate,
  embedded = false,
  exactTrendTokens = false,
  mode: controlledMode,
  onModeChange,
  chartStyle: controlledStyle,
  onChartStyleChange,
}: HistoryChartProps) {
  const formatTrendTokens = (tokens: unknown) =>
    exactTrendTokens ? formatExact(tokens) : MonitorModel.compact(tokens);
  const [internalMode, setInternalMode] = useState<'daily' | 'cumulative'>('daily');
  const [internalStyle, setInternalStyle] = useState<'line' | 'bar'>('line');
  const [scrubbing, setScrubbing] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const gradientId = useId().replace(/:/g, '');
  const frameRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastDate: string;
  }>({
    active: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastDate: '',
  });

  const mode = controlledMode ?? internalMode;
  const setMode = (next: 'daily' | 'cumulative') => {
    if (onModeChange) onModeChange(next);
    else setInternalMode(next);
  };

  const chartStyle = controlledStyle ?? internalStyle;
  const setChartStyle = (next: 'line' | 'bar') => {
    if (onChartStyleChange) onChartStyleChange(next);
    else setInternalStyle(next);
  };

  // Safely dedupe duplicate date keys while preserving chronological order.
  const dedupedTrend = useMemo(() => {
    const byDate = new Map<string, DailyHistoryRow>();
    for (const row of trend) {
      if (!row?.date) continue;
      byDate.set(row.date, row);
    }
    return Array.from(byDate.values());
  }, [trend]);

  if (!dedupedTrend.length) return null;

  let cumulative = 0;
  const values = dedupedTrend.map((row) => {
    const dailyCount = MonitorModel.count(row.tokens);
    cumulative += dailyCount;
    return mode === 'cumulative' ? cumulative : dailyCount;
  });

  const peak = values.length ? Math.max(0, ...values) : 0;
  const scaleMax = peak > 0 ? peak : 1;
  const avg = Math.round(cumulative / Math.max(1, dedupedTrend.length));
  const firstDay = Date.parse(dedupedTrend[0].date);
  const span = Date.parse(dedupedTrend[dedupedTrend.length - 1].date) - firstDay;

  const points = values.map((value, index) => {
    const rawTime = Date.parse(dedupedTrend[index].date);
    const xPos =
      dedupedTrend.length === 1 || !Number.isFinite(span) || span <= 0 || !Number.isFinite(rawTime)
        ? PLOT_LEFT + PLOT_WIDTH / 2
        : PLOT_LEFT + ((rawTime - firstDay) / span) * PLOT_WIDTH;
    return {
      x: xPos,
      y: PLOT_BOTTOM - (value / scaleMax) * PLOT_HEIGHT,
      value,
    };
  });

  const isSinglePoint = points.length === 1;
  const line = points
    .map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(' ');
  const area = isSinglePoint
    ? ''
    : `${line} L${points[points.length - 1].x.toFixed(2)},${PLOT_BOTTOM} L${points[0].x.toFixed(2)},${PLOT_BOTTOM} Z`;

  const label = mode === 'cumulative' ? '区间累计' : '每日用量';
  const activeIndex = selectedDate
    ? dedupedTrend.findIndex((row) => row.date === selectedDate)
    : dedupedTrend.length - 1;
  const resolvedIndex = activeIndex >= 0 ? activeIndex : dedupedTrend.length - 1;
  const activePoint = points[resolvedIndex];
  const activeRow = dedupedTrend[resolvedIndex];
  const selectedValue = values[resolvedIndex] ?? 0;

  const avgY = PLOT_BOTTOM - (avg / scaleMax) * PLOT_HEIGHT;
  const midY = PLOT_TOP + PLOT_HEIGHT / 2;
  const showAvg = mode === 'daily' && !isSinglePoint && avg > 0 && peak > 0;

  const seriesColor = mode === 'cumulative' ? 'var(--tm-chart-secondary)' : 'var(--tm-chart-primary)';
  const isBarMode = chartStyle === 'bar';

  // Compute generous Voronoi hit zones (with wider edge wings) so first/last days tap cleanly.
  const minLeftEdge = Math.max(0, PLOT_LEFT - EDGE_HIT_EXTEND);
  const hitZones = points.map((point, index) => {
    const leftEdge = index === 0 ? minLeftEdge : (points[index - 1].x + point.x) / 2;
    const rightEdge = index === points.length - 1 ? VIEW_WIDTH : (point.x + points[index + 1].x) / 2;
    const spanWidth = Math.max(0, rightEdge - leftEdge);
    const rawWidth = Math.max(18, spanWidth);
    const xStart =
      spanWidth >= 18
        ? leftEdge
        : Math.max(minLeftEdge, Math.min(VIEW_WIDTH - rawWidth, point.x - rawWidth / 2));
    return {
      leftPct: (xStart / VIEW_WIDTH) * 100,
      widthPct: (rawWidth / VIEW_WIDTH) * 100,
    };
  });

  const pickDateAtClientX = (clientX: number) => {
    if (!onSelectDate || !frameRef.current || points.length <= 1) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * VIEW_WIDTH;

    let nearestIdx = 0;
    if (isBarMode) {
      const ratio = Math.max(0, Math.min(0.9999, (svgX - PLOT_LEFT) / PLOT_WIDTH));
      nearestIdx = Math.floor(ratio * dedupedTrend.length);
    } else {
      let bestDist = Infinity;
      for (let i = 0; i < points.length; i += 1) {
        const dist = Math.abs(points[i].x - svgX);
        if (dist < bestDist) {
          bestDist = dist;
          nearestIdx = i;
        }
      }
    }

    const nextDate = dedupedTrend[nearestIdx]?.date;
    if (nextDate && nextDate !== scrubRef.current.lastDate) {
      scrubRef.current.lastDate = nextDate;
      onSelectDate(nextDate);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onSelectDate || points.length <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    scrubRef.current = {
      active: true,
      dragging: false,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastDate: activeRow?.date || '',
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = scrubRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;
    const dx = Math.abs(event.clientX - state.startX);
    const dy = Math.abs(event.clientY - state.startY);
    if (!state.dragging) {
      if (dy > 10 && dy > dx) {
        state.active = false;
        return;
      }
      if (dx > 6 && dx >= dy) {
        state.dragging = true;
        setScrubbing(true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic pointers that cannot be captured
        }
      } else {
        return;
      }
    }
    pickDateAtClientX(event.clientX);
  };

  const endScrub = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = scrubRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;
    if (state.dragging) {
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }
      setScrubbing(false);
    }
    state.active = false;
    state.dragging = false;
  };

  return (
    <div
      className={
        embedded
          ? 'space-y-2.5'
          : 'mt-4 pt-3.5 border-t border-[var(--tm-border-default)] space-y-2.5'
      }
    >
      <div className="flex items-center justify-between flex-wrap gap-2">
        {!embedded && (
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-accent-text)] shrink-0">
              <Activity className="w-3.5 h-3.5 text-[var(--tm-accent)]" aria-hidden="true" />
              <span>历史用量 · 全部设备</span>
            </span>
            <span className="text-[11px] font-mono-tabular text-[var(--tm-text-secondary)] truncate">
              · {activeRow ? activeRow.date.slice(5) : ''} {formatTrendTokens(selectedValue)}
            </span>
          </div>
        )}

        {/* Unified neutral sliding-pill segmented controls across all 6 dark/light themes */}
        <div className={`flex items-center gap-2 flex-wrap ${embedded ? 'w-full justify-between' : ''}`}>
          {embedded && (
            <SegmentedControl<'line' | 'bar'>
              size="sm"
              tone="neutral"
              fullWidth={false}
              ariaLabel="图表展示样式"
              value={chartStyle}
              onChange={setChartStyle}
              options={[
                {
                  value: 'line',
                  ariaLabel: '折线图',
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <TrendingUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>折线</span>
                    </span>
                  ),
                  dataAttrs: { 'data-chart-style': 'line' },
                },
                {
                  value: 'bar',
                  ariaLabel: '柱状图',
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <BarChart3 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>柱状</span>
                    </span>
                  ),
                  dataAttrs: { 'data-chart-style': 'bar' },
                },
              ]}
            />
          )}

          <SegmentedControl<'daily' | 'cumulative'>
            size="sm"
            tone="neutral"
            fullWidth={false}
            ariaLabel="历史趋势显示方式"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'daily', label: '每日', dataAttrs: { 'data-chart-mode': 'daily' } },
              { value: 'cumulative', label: '累计', dataAttrs: { 'data-chart-mode': 'cumulative' } },
            ]}
          />
        </div>
      </div>

      {/* Aspect-locked interactive chart frame with tactile horizontal scrubbing */}
      <div
        ref={frameRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        className={`relative w-full aspect-[320/126] select-none touch-pan-y rounded-[12px] ${
          scrubbing ? 'cursor-ew-resize' : ''
        }`}
      >
        <svg
          key={`${chartStyle}-${mode}`}
          className="history-chart tm-enter-fade w-full h-full overflow-visible block"
          style={{ color: seriesColor }}
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          role="img"
          aria-label={`${label}：${dedupedTrend
            .map((row, index) => `${row.date} ${formatTrendTokens(values[index])} tokens`)
            .join('；')}`}
        >
          <defs>
            <linearGradient id={`history-fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
              <stop offset="58%" stopColor="currentColor" stopOpacity="0.08" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal domain gridlines: 100%, 50%, 0% */}
          <path
            d={`M${PLOT_LEFT} ${PLOT_TOP}H${PLOT_RIGHT} M${PLOT_LEFT} ${midY}H${PLOT_RIGHT} M${PLOT_LEFT} ${PLOT_BOTTOM}H${PLOT_RIGHT}`}
            fill="none"
            stroke="var(--tm-chart-grid)"
            strokeWidth="1"
            strokeDasharray="3 4"
            vectorEffect="non-scaling-stroke"
          />

          {/* Dedicated left-gutter Y-axis labels (zero overlap with lines or bars) */}
          {peak > 0 && (
            <>
              <text
                x={PLOT_LEFT - 6}
                y={PLOT_TOP + 3.5}
                textAnchor="end"
                fill="var(--tm-chart-axis)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {MonitorModel.compact(peak)}
              </text>
              <text
                x={PLOT_LEFT - 6}
                y={midY + 3.5}
                textAnchor="end"
                fill="var(--tm-chart-axis)"
                fillOpacity="0.88"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {MonitorModel.compact(Math.round(peak / 2))}
              </text>
            </>
          )}
          <text
            x={PLOT_LEFT - 6}
            y={PLOT_BOTTOM + 3.5}
            textAnchor="end"
            fill="var(--tm-chart-axis)"
            fillOpacity="0.88"
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            0
          </text>

          {/* Subtle daily average reference line in line mode (bar mode draws above bars below) */}
          {showAvg && !isBarMode && (
            <line
              x1={PLOT_LEFT}
              y1={avgY}
              x2={PLOT_RIGHT}
              y2={avgY}
              stroke="currentColor"
              strokeOpacity="0.34"
              strokeWidth="1"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* Line + area mode */}
          {!isBarMode && (
            <>
              {area && <path d={area} fill={`url(#history-fill-${gradientId})`} />}

              {activePoint && (
                <line
                  x1={0}
                  y1={PLOT_TOP}
                  x2={0}
                  y2={PLOT_BOTTOM}
                  style={{
                    transform: `translateX(${activePoint.x}px)`,
                    transition: scrubbing || reducedMotion ? 'none' : 'transform 220ms var(--tm-ease-spring)',
                  }}
                  stroke="currentColor"
                  strokeOpacity="0.42"
                  strokeWidth="1.25"
                  strokeDasharray="2 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {isSinglePoint ? (
                <line
                  x1={PLOT_LEFT}
                  y1={points[0].y}
                  x2={PLOT_RIGHT}
                  y2={points[0].y}
                  stroke="currentColor"
                  strokeOpacity="0.4"
                  strokeWidth="1.5"
                  strokeDasharray="3 4"
                  vectorEffect="non-scaling-stroke"
                />
              ) : (
                <path
                  d={line}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {points.map((point, index) => {
                const isSelected = index === resolvedIndex;
                const row = dedupedTrend[index];
                if (isSelected) return null;
                return (
                  <circle
                    key={row.date}
                    cx={point.x}
                    cy={point.y}
                    r={isSinglePoint ? '4' : '2.3'}
                    fill="currentColor"
                    fillOpacity="0.88"
                  />
                );
              })}

              {/* Smoothly gliding active focus ring */}
              {activePoint && (
                <g
                  style={{
                    transform: `translate(${activePoint.x}px, ${activePoint.y}px)`,
                    transition: scrubbing || reducedMotion ? 'none' : 'transform 220ms var(--tm-ease-spring)',
                  }}
                >
                  <circle cx={0} cy={0} r={scrubbing ? '9' : '7.5'} fill="currentColor" fillOpacity="0.18" />
                  <circle
                    cx={0}
                    cy={0}
                    r="4.25"
                    fill="var(--tm-bg-surface)"
                    stroke="currentColor"
                    strokeWidth="2.25"
                  />
                  <circle cx={0} cy={0} r="1.5" fill="currentColor" />
                </g>
              )}
            </>
          )}
        </svg>

        {/* Interactive HTML button overlay: ensures native .click(), keyboard focus, and .trend-bar parity */}
        {onSelectDate && !isBarMode && (
          <div
            className="absolute inset-0 pointer-events-none"
            role="group"
            aria-label="每日 Token 用量，轻触或滑动查看单日详情"
          >
            {dedupedTrend.map((row, index) => {
              const isSelected = index === resolvedIndex;
              const zone = hitZones[index];
              return (
                <button
                  key={row.date}
                  type="button"
                  onClick={() => onSelectDate(row.date)}
                  data-trend={row.date}
                  aria-pressed={isSelected}
                  aria-label={`${row.date} · ${formatTrendTokens(values[index])} tokens · ${MonitorModel.money(row.cost)}`}
                  title={`${row.date} · ${formatTrendTokens(values[index])}`}
                  style={{
                    left: `${zone.leftPct}%`,
                    width: `${zone.widthPct}%`,
                  }}
                  className="trend-col pointer-events-auto absolute inset-y-0 flex flex-col justify-end items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-focus-ring)]"
                >
                  <span
                    aria-hidden="true"
                    className="trend-bar w-0 h-0 opacity-0 pointer-events-none"
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* Bar mode interactive columns aligned precisely inside the SVG plot area */}
        {isBarMode && (
          <>
            <div
              key={`bars-${mode}`}
              className="tm-enter-fade absolute flex items-end gap-1.5"
              style={{
                left: `${(PLOT_LEFT / VIEW_WIDTH) * 100}%`,
                right: `${((VIEW_WIDTH - PLOT_RIGHT) / VIEW_WIDTH) * 100}%`,
                top: `${(PLOT_TOP / VIEW_HEIGHT) * 100}%`,
                bottom: `${((VIEW_HEIGHT - PLOT_BOTTOM) / VIEW_HEIGHT) * 100}%`,
              }}
              role="group"
              aria-label="每日 Token 用量柱状图，轻触或滑动柱体查看单日详情"
            >
              {dedupedTrend.map((row, index) => {
                const val = values[index];
                const pct = val > 0 ? Math.max(5, (val / scaleMax) * 100) : 0;
                const isSelected = index === resolvedIndex;
                return (
                  <button
                    key={row.date}
                    type="button"
                    onClick={() => onSelectDate?.(row.date)}
                    data-trend={row.date}
                    aria-pressed={isSelected}
                    aria-label={`${row.date} · ${formatTrendTokens(val)} tokens · ${MonitorModel.money(row.cost)}`}
                    title={`${row.date} · ${formatTrendTokens(val)}`}
                    className={`trend-col relative flex-1 h-full flex flex-col justify-end items-center group rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-focus-ring)] min-h-0 transition-colors duration-150 ${
                      isSelected ? 'bg-[var(--tm-bg-control)]' : 'hover:bg-[var(--tm-bg-row)]'
                    }`}
                  >
                    <div
                      style={{
                        height: `${pct}%`,
                        backgroundImage: isSelected
                          ? 'linear-gradient(to top, var(--tm-chart-bar-active-start), var(--tm-chart-bar-active-end))'
                          : 'linear-gradient(to top, var(--tm-chart-bar-idle-start), var(--tm-chart-bar-idle-end))',
                      }}
                      className={`trend-bar w-full max-w-[22px] rounded-t-[4px] transition-[height,opacity,box-shadow,transform] duration-[300ms] ease-[var(--tm-ease-spring)] ${
                        isSelected
                          ? 'ring-1 ring-[var(--tm-border-accent)] shadow-[0_-2px_12px_-3px_var(--tm-focus-glow)]'
                          : 'opacity-85 group-hover:opacity-100'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            {showAvg && (
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full overflow-visible block"
                style={{ color: seriesColor }}
                viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
              >
                <line
                  x1={PLOT_LEFT}
                  y1={avgY}
                  x2={PLOT_RIGHT}
                  y2={avgY}
                  stroke="var(--tm-bg-surface)"
                  strokeOpacity="0.7"
                  strokeWidth="2.5"
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1={PLOT_LEFT}
                  y1={avgY}
                  x2={PLOT_RIGHT}
                  y2={avgY}
                  stroke="currentColor"
                  strokeOpacity="0.72"
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
          </>
        )}
      </div>

      {/* Axis date range + summary footer */}
      <div className="flex justify-between items-center gap-2 text-[11px] text-[var(--tm-text-muted)] tabular-nums pt-0.5">
        <span className="font-mono-tabular px-1.5 py-0.5 rounded-[6px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] shrink-0">
          {dedupedTrend[0].date.slice(5)}
        </span>
        <span className="truncate text-center">
          {mode === 'cumulative' ? '累计' : '峰值'}{' '}
          <strong className="font-mono-tabular text-[var(--tm-text-primary)] font-semibold">
            {formatTrendTokens(mode === 'cumulative' ? cumulative : peak)}
          </strong>
          <span className="mx-1.5 opacity-55">·</span>
          日均{' '}
          <strong className="font-mono-tabular text-[var(--tm-text-primary)] font-semibold">
            {formatTrendTokens(avg)}
          </strong>
        </span>
        <span className="font-mono-tabular px-1.5 py-0.5 rounded-[6px] bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] shrink-0">
          {dedupedTrend[dedupedTrend.length - 1].date.slice(5)}
        </span>
      </div>

      <p className="chart-scope text-[11px] text-[var(--tm-text-muted)] leading-snug">
        {mode === 'cumulative'
          ? '仅累加图中有记录日，不代表全部历史总量；轻触或左右滑动查看单日详情。'
          : '最近有记录日的真实读数，缺失日期不补零；轻触或左右滑动查看单日详情。'}
      </p>
    </div>
  );
}
