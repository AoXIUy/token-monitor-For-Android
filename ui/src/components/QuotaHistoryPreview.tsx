import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { MonitorModel } from '../model/monitorModel';
import type { LimitProvider, QuotaHistoryPayload, QuotaHistoryPoint } from '../types/monitor';
import { formatShortTime } from '../utils/formatters';
import { Badge, InlineAlert, StatusBeacon } from './ui/Primitives';

interface HistoryModel {
  segments(points: QuotaHistoryPoint[]): QuotaHistoryPoint[][];
}
const historyModel = (
  window as unknown as { TokenMonitorLimitsHistoryModel: HistoryModel }
).TokenMonitorLimitsHistoryModel;

const PLOT_LEFT = 6;
const PLOT_RIGHT = 314;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_TOP = 10;
const PLOT_BOTTOM = 122;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const PLOT_MID = PLOT_TOP + PLOT_HEIGHT / 2;

export function QuotaHistoryPreview({
  provider,
  history,
  fetchedAt,
  foreground,
  preferredWindow,
  onSelectWindow,
}: {
  provider: LimitProvider;
  history: QuotaHistoryPayload | null;
  fetchedAt: number;
  foreground: boolean;
  preferredWindow?: string;
  onSelectWindow?: (windowKey: string) => void;
}) {
  const [selected, setSelected] = useState('');
  const [day, setDay] = useState('');
  const [activePointKey, setActivePointKey] = useState<string>('');
  const gradientId = useId().replace(/:/g, '');
  const windowStripRef = useRef<HTMLDivElement>(null);
  const barStripRef = useRef<HTMLDivElement>(null);
  const [windowFadeRight, setWindowFadeRight] = useState(false);
  const [barFade, setBarFade] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const key = provider.androidHistoryKey;
  const data = history?.key === key ? history : null;
  const canLoadNative = typeof window !== 'undefined' && Boolean(window.HubNative?.quotaHistory);

  useEffect(() => {
    if (key && foreground) window.HubNative?.quotaHistory?.(key);
  }, [key, fetchedAt, foreground]);

  const entry =
    data?.windows.find((row) => row.key === selected) ||
    (preferredWindow ? data?.windows.find((row) => row.key === preferredWindow) : undefined) ||
    data?.windows[0];
  const now = data?.now || fetchedAt;
  const bounds = entry ? MonitorModel.quotaTrendBounds(provider, entry.window, now) : null;
  const points =
    entry && bounds
      ? entry.points.filter((point) => point.at >= bounds.start && point.at <= Math.min(bounds.end, now))
      : [];
  const percent = entry?.unit === 'pp';
  const unitCode = typeof entry?.unit === 'string' ? entry.unit : '';
  const value = (n: number) =>
    percent
      ? `${Number(n.toFixed(2))}%`
      : `${MonitorModel.money(n, unitCode || undefined)}${
          unitCode.toUpperCase() === 'CREDITS' ? ' 积分' : ''
        }`;
  const remaining = (point: QuotaHistoryPoint) => (percent ? 100 - point.value : point.value);
  const peak = points.length > 0 ? Math.max(0, ...points.map(remaining)) : 0;
  const scaleMax = percent ? 100 : peak > 0 ? peak : 1;
  const x = (at: number) =>
    bounds ? PLOT_LEFT + ((at - bounds.start) / Math.max(1, bounds.end - bounds.start)) * PLOT_WIDTH : PLOT_LEFT;
  const y = (n: number) => PLOT_BOTTOM - (Math.max(0, Math.min(scaleMax, n)) / scaleMax) * PLOT_HEIGHT;
  const segments = historyModel.segments(points);
  const buckets = entry?.distribution.buckets || [];
  const chosenDay = buckets.find((bucket) => bucket.key === day) || buckets.at(-1);
  const dayPeak = buckets.reduce(
    (acc, bucket) => (bucket.value !== null && bucket.value > acc ? bucket.value : acc),
    0,
  );
  const largestDay = dayPeak > 0 ? dayPeak : 1;

  const updateWindowFade = useCallback(() => {
    const el = windowStripRef.current;
    if (!el) {
      setWindowFadeRight(false);
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    setWindowFadeRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  const updateBarFade = useCallback(() => {
    const el = barStripRef.current;
    if (!el) {
      setBarFade({ left: false, right: false });
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    if (!overflow) {
      setBarFade({ left: false, right: false });
      return;
    }
    setBarFade({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    const strip = barStripRef.current;
    if (strip) {
      strip.scrollLeft = strip.scrollWidth;
    }
    updateWindowFade();
    updateBarFade();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      updateWindowFade();
      updateBarFade();
    });
    if (windowStripRef.current) observer.observe(windowStripRef.current);
    if (barStripRef.current) observer.observe(barStripRef.current);
    return () => observer.disconnect();
  }, [entry?.key, buckets.length, data?.windows.length, updateWindowFade, updateBarFade]);

  const flatPoints = segments.flatMap((segment, segIdx) =>
    segment.map((point, ptIdx) => ({
      id: `${segIdx}-${ptIdx}-${point.at}`,
      point,
      cx: x(point.at),
      cy: y(remaining(point)),
    })),
  );
  const sortedByX = flatPoints.slice().sort((a, b) => a.cx - b.cx);
  const hitStrips = new Map<string, { x: number; width: number }>();
  sortedByX.forEach((item, idx) => {
    const leftBound = idx === 0 ? 0 : (sortedByX[idx - 1].cx + item.cx) / 2;
    const rightBound = idx === sortedByX.length - 1 ? 320 : (item.cx + sortedByX[idx + 1].cx) / 2;
    const rawWidth = Math.max(0, rightBound - leftBound);
    const width = Math.max(14, rawWidth);
    const stripX =
      rawWidth >= 14
        ? leftBound
        : Math.max(0, Math.min(320 - width, item.cx - width / 2));
    hitStrips.set(item.id, { x: stripX, width });
  });

  const activePoint =
    flatPoints.find((item) => item.id === activePointKey) || flatPoints.at(-1) || null;

  return (
    <div
      data-quota-history={key || 'preview'}
      className="tm-enter-fade mt-3 pt-3 border-t border-[var(--tm-border-subtle)] space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--tm-accent-text)]">
          <StatusBeacon tone="accent" size="sm" pulse />
          <span>本机观测记录</span>
        </span>
        <Badge tone="neutral" size="xs" className="text-[var(--tm-text-muted)] font-medium">
          本机缓存历史 · 按需读取
        </Badge>
      </div>

      {!key && (
        <p className="text-xs text-[var(--tm-text-muted)] glass-inset rounded-[11px] p-3">
          历史从安卓客户端成功读取额度后开始记录。
        </p>
      )}
      {key && !data && canLoadNative && (
        <div className="glass-inset rounded-[12px] p-3.5 space-y-2.5 tm-enter-fade" aria-busy="true">
          <div className="flex items-center justify-between gap-2">
            <p role="status" className="text-xs text-[var(--tm-text-muted)]">
              正在读取额度历史…
            </p>
            <div className="tm-skeleton h-4 w-16 rounded-full" />
          </div>
          <div className="tm-skeleton h-24 w-full rounded-[10px]" />
        </div>
      )}
      {key && !data && !canLoadNative && (
        <p className="text-xs text-[var(--tm-text-muted)] glass-inset rounded-[11px] p-3">
          当前预览模式暂无此账户的本机历史记录；在 Android 客户端运行后会自动记录。
        </p>
      )}
      {data?.error && (
        <InlineAlert tone="amber" role="alert">
          {data.error}
        </InlineAlert>
      )}
      {data && !entry && (
        <p className="text-xs text-[var(--tm-text-muted)] glass-inset rounded-[11px] p-3">
          暂无可观测的额度窗口；失败或过期读数不会新增记录。
        </p>
      )}

      {entry && bounds && (
        <>
          <div
            ref={windowStripRef}
            onScroll={updateWindowFade}
            className={`flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 ${
              windowFadeRight ? 'pr-5 tm-scroll-fade-right' : ''
            }`}
            role="group"
            aria-label="历史额度窗口"
          >
            {data?.windows.map((row) => {
              const active = row.key === entry.key;
              return (
                <button
                  key={row.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelected(row.key);
                    setDay('');
                    setActivePointKey('');
                    onSelectWindow?.(row.key);
                  }}
                  className={`tm-pressable shrink-0 min-h-[40px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap ${
                    active
                      ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)]'
                      : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:border-[var(--tm-border-strong)]'
                  }`}
                >
                  {MonitorModel.quota(provider, row.window).label}
                </button>
              );
            })}
          </div>

          <div className="glass-inset rounded-[12px] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--tm-text-primary)] font-semibold">
                {percent ? '剩余额度趋势' : entry.balance ? '余额趋势' : '累计消费趋势'}
              </span>
              <Badge tone="neutral" size="xs">
                {bounds.cycle ? '当前额度周期' : '近 14 天'}
              </Badge>
            </div>

            {activePoint && (
              <div className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-[10px] bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] font-mono-tabular">
                <span className="inline-flex items-center gap-1.5 text-[var(--tm-text-secondary)]">
                  <StatusBeacon tone="accent" size="sm" />
                  <span>{formatShortTime(activePoint.point.at)}</span>
                </span>
                <span className="text-[var(--tm-accent-text)] font-bold">
                  {value(remaining(activePoint.point))}
                </span>
              </div>
            )}

            <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 items-stretch">
              <div
                aria-hidden="true"
                className="flex flex-col justify-between text-right text-[11px] leading-none font-mono-tabular text-[var(--tm-chart-axis)] py-[6%] select-none"
              >
                <span>{percent ? '100%' : points.length > 0 ? value(peak) : value(0)}</span>
                <span>{percent ? '0%' : value(0)}</span>
              </div>
              <div className="min-w-0">
                <svg
                  viewBox="0 0 320 132"
                  className="w-full aspect-[320/132] text-[var(--tm-chart-primary)] overflow-visible block"
                  role="img"
                  aria-label={`${percent ? '剩余额度' : '额度'}观测趋势${
                    percent && bounds.cycle ? '；虚线为均匀使用参考，不是预测' : ''
                  }`}
                >
                  <defs>
                    <linearGradient id={`qh-fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="currentColor" stopOpacity="0.26" />
                      <stop offset="100%" stopColor="currentColor" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>
                  <path
                    d={`M${PLOT_LEFT} ${PLOT_TOP}H${PLOT_RIGHT} M${PLOT_LEFT} ${PLOT_MID}H${PLOT_RIGHT} M${PLOT_LEFT} ${PLOT_BOTTOM}H${PLOT_RIGHT}`}
                    stroke="var(--tm-chart-grid)"
                    strokeDasharray="3 5"
                    fill="none"
                  />
                  {percent && bounds.cycle && (
                    <path
                      d={`M${PLOT_LEFT} ${PLOT_TOP}L${PLOT_RIGHT} ${PLOT_BOTTOM}`}
                      stroke="currentColor"
                      strokeOpacity="0.34"
                      strokeDasharray="4 4"
                      fill="none"
                    />
                  )}
                  {activePoint && (
                    <line
                      x1={activePoint.cx}
                      y1={activePoint.cy}
                      x2={activePoint.cx}
                      y2={PLOT_BOTTOM}
                      stroke="currentColor"
                      strokeOpacity="0.30"
                      strokeWidth="1.2"
                      strokeDasharray="2.5 3"
                    />
                  )}
                  {segments.map((segment, index) => {
                    const pts = segment.map(
                      (point) => `${x(point.at).toFixed(2)},${y(remaining(point)).toFixed(2)}`,
                    );
                    const areaPath =
                      segment.length >= 2
                        ? `M${pts[0]} ${pts
                            .slice(1)
                            .map((p) => `L${p}`)
                            .join(' ')} L${x(segment[segment.length - 1].at).toFixed(2)},${PLOT_BOTTOM} L${x(
                            segment[0].at,
                          ).toFixed(2)},${PLOT_BOTTOM} Z`
                        : '';
                    return (
                      <g key={index}>
                        {areaPath && <path d={areaPath} fill={`url(#qh-fill-${gradientId})`} />}
                        {segment.length >= 2 && (
                          <polyline
                            points={pts.join(' ')}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                        {segment.map((point, pIndex) => {
                          const ptId = `${index}-${pIndex}-${point.at}`;
                          const cx = x(point.at);
                          const cy = y(remaining(point));
                          const isActive = activePoint?.id === ptId;
                          const strip = hitStrips.get(ptId);
                          return (
                            <g
                              key={ptId}
                              role="button"
                              tabIndex={0}
                              aria-label={`${formatShortTime(point.at)}：${value(remaining(point))}`}
                              aria-pressed={isActive}
                              onClick={() => setActivePointKey(ptId)}
                              onFocus={() => setActivePointKey(ptId)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setActivePointKey(ptId);
                                }
                              }}
                              className="cursor-pointer focus:outline-none [&:focus-visible_.qh-focus-ring]:opacity-100"
                            >
                              {strip && (
                                <rect
                                  x={strip.x}
                                  y={PLOT_TOP - 8}
                                  width={strip.width}
                                  height={PLOT_HEIGHT + 16}
                                  fill="transparent"
                                />
                              )}
                              <circle
                                className="qh-focus-ring opacity-0 transition-opacity"
                                cx={cx}
                                cy={cy}
                                r="7.5"
                                fill="none"
                                stroke="var(--tm-focus-ring)"
                                strokeWidth="1.8"
                              />
                              {isActive && (
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r="6.2"
                                  fill="currentColor"
                                  fillOpacity="0.22"
                                />
                              )}
                              <circle
                                cx={cx}
                                cy={cy}
                                r={isActive ? '3.5' : '2.3'}
                                fill="currentColor"
                                stroke={isActive ? 'var(--tm-bg-inset)' : 'none'}
                                strokeWidth={isActive ? '1.2' : '0'}
                              >
                                <title>
                                  {formatShortTime(point.at)}：{value(remaining(point))}
                                </title>
                              </circle>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="col-start-2 flex justify-between text-[11px] text-[var(--tm-text-muted)] font-mono-tabular">
                <span>{formatShortTime(bounds.start)}</span>
                <span>{formatShortTime(bounds.end)}</span>
              </div>
            </div>

            {!points.length && (
              <p className="text-xs text-[var(--tm-text-muted)]">
                当前范围暂无观测，未读取的区间保持空白。
              </p>
            )}
          </div>

          <div className="glass-inset rounded-[12px] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--tm-text-primary)] font-semibold">近 14 天观测净变化</span>
              <span className="text-[11px] text-[var(--tm-text-muted)]">左右滑动 · 轻触日期</span>
            </div>

            <div
              ref={barStripRef}
              onScroll={updateBarFade}
              className={`flex gap-1.5 overflow-x-auto no-scrollbar pb-1 h-28 items-end ${
                barFade.left && barFade.right
                  ? '[mask-image:linear-gradient(to_right,transparent,black_20px,black_calc(100%-20px),transparent)]'
                  : barFade.left
                    ? '[mask-image:linear-gradient(to_right,transparent,black_20px)]'
                    : barFade.right
                      ? 'tm-scroll-fade-right'
                      : ''
              }`}
              role="group"
              aria-label="近14天额度净变化"
            >
              {buckets.map((bucket) => {
                const isSelected = chosenDay?.key === bucket.key;
                const isMissing = bucket.value === null;
                const isZeroOrNegative = !isMissing && bucket.value! <= 0;
                const positiveHeight =
                  !isMissing && !isZeroOrNegative
                    ? Math.max(6, (bucket.value! / largestDay) * 68)
                    : 0;
                return (
                  <button
                    type="button"
                    key={bucket.key}
                    onClick={() => setDay(bucket.key)}
                    onFocus={() => setDay(bucket.key)}
                    aria-label={`${bucket.key}：${
                      bucket.value === null ? '数据不足' : value(bucket.value)
                    }${bucket.uncertain ? '，观测不完整' : ''}`}
                    aria-pressed={isSelected}
                    className={`tm-pressable shrink-0 min-w-[36px] min-h-[44px] flex-1 h-full rounded-[10px] px-1 pb-1.5 flex flex-col justify-end items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-[var(--tm-focus-ring)] ${
                      isSelected
                        ? 'bg-[var(--tm-accent-soft-bg)] ring-1 ring-[var(--tm-accent-soft-border)] shadow-[var(--tm-shadow-panel)]'
                        : 'hover:bg-[var(--tm-bg-row-hover)] active:bg-[var(--tm-bg-control-hover)]'
                    }`}
                  >
                    {isMissing ? (
                      <span className="w-full max-w-[16px] h-[2px] border-t border-dashed border-[var(--tm-border-strong)] bg-transparent" />
                    ) : isZeroOrNegative ? (
                      <span className="w-full max-w-[14px] h-[3px] rounded-full bg-[var(--tm-border-strong)]" />
                    ) : (
                      <span
                        className={`w-full max-w-[16px] rounded-t-[4px] transition-[height,background-color] duration-[220ms] ease-[var(--tm-ease-spring)] ${
                          bucket.uncertain
                            ? 'bg-[var(--tm-accent-soft-bg)] border-t-2 border-dashed border-[var(--tm-chart-primary)]'
                            : isSelected
                              ? 'bg-[var(--tm-chart-primary)] shadow-[0_0_8px_-2px_var(--tm-meter-glow)]'
                              : 'bg-[var(--tm-chart-bar-idle-end)]'
                        }`}
                        style={{ height: positiveHeight }}
                      />
                    )}
                    <span
                      className={`text-[11px] font-mono-tabular leading-none ${
                        isSelected
                          ? 'text-[var(--tm-accent-text)] font-bold'
                          : 'text-[var(--tm-text-muted)]'
                      }`}
                    >
                      {bucket.key.slice(-2)}
                    </span>
                  </button>
                );
              })}
            </div>

            <p
              aria-live="polite"
              className="text-xs text-[var(--tm-accent-text)] font-medium min-h-[2rem] px-3 py-1.5 rounded-[9px] bg-[var(--tm-bg-surface)] border border-[var(--tm-border-subtle)] flex items-center gap-1.5 leading-relaxed tabular-nums"
            >
              {chosenDay ? (
                <>
                  <StatusBeacon
                    tone={chosenDay.value == null ? 'muted' : chosenDay.uncertain ? 'warning' : 'accent'}
                    size="sm"
                  />
                  <span>
                    <span className="font-mono-tabular font-semibold">{chosenDay.key}</span>
                    {' · '}
                    {chosenDay.value == null ? '数据不足' : value(chosenDay.value)}
                    {chosenDay.uncertain && ' · 观测不完整'}
                  </span>
                </>
              ) : (
                '暂无可展示的每日净变化'
              )}
            </p>

            <p className="text-[11px] text-[var(--tm-text-muted)] leading-relaxed">
              仅反映已观测的净变化，不代表完整消费；未观测日期留空，重置与跨日变化不分摊。
            </p>
          </div>
        </>
      )}
    </div>
  );
}
