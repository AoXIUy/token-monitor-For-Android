import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  LayoutGrid,
  Maximize2,
  Smartphone,
} from 'lucide-react';
import { MonitorModel } from '../model/monitorModel';
import { MonitorStats } from '../types/monitor';
import { formatShortTime, clientName, providerName } from '../utils/formatters';
import {
  AnimatedCollapse,
  Badge,
  MotionSection,
  SectionHeader,
  SegmentedControl,
} from './ui/Primitives';

type WidgetKindId = 'compact' | 'today' | 'periods' | 'quota' | 'trend' | 'tools';
type WidgetSizeId = '2x1' | '2x2' | '4x2' | '4x3';

function widgetWindowLabel(providerId?: string, kind?: string, label?: string): string {
  const provider = (providerId || '').trim().toLowerCase();
  if (provider === 'minimax' && label === 'Video') return '视频';
  if (provider === 'notion') {
    if (label === 'Standard') return 'Standard';
    if (label === 'Select') return 'Select';
  }
  if (provider === 'hermes') {
    if (label === 'Monthly') return '月度';
    if (label === 'Large models') return '大模型';
    if (label === 'Monthly credits') return '月度额度';
  }
  return (
    (
      {
        session: '会话',
        weekly: '周度',
        daily: '每日',
        monthly: '月度',
        billing: '账期',
        credits: '额度',
      } as Record<string, string>
    )[(kind || '').trim()] || '配额'
  );
}

interface WidgetGalleryCardProps {
  stats: MonitorStats | null;
  connected: boolean;
  fetchedAt: number;
  separateQoderClients?: boolean;
}

/* Native Android launcher RemoteViews always render with the Obsidian dark widget palette. */
const WIDGET_INSET_CLASS =
  'rounded-[10px] bg-gradient-to-b from-[#0A0D12] to-[#0F131A] border border-[#252D3A]';
const WIDGET_INSET_ACCENT_CLASS =
  'rounded-[10px] bg-gradient-to-b from-[#0E1718] to-[#0F141B] border border-[#2E4A43]';
const WIDGET_STATUS_PILL_CLASS =
  'px-2 py-0.5 rounded-full bg-[#161E29] border border-[#283344] text-[10px] font-medium tabular-nums shrink-0 whitespace-nowrap';

const WidgetFrame: React.FC<{
  compactBar?: boolean;
  narrow?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ compactBar = false, narrow = false, className = '', children }) => (
  <div
    className={`w-full ${narrow ? 'max-w-[228px]' : ''} ${
      compactBar ? 'max-w-[244px] rounded-[18px] px-3 py-2' : 'rounded-[22px] p-3.5'
    } bg-gradient-to-br from-[#171D26] via-[#11161D] to-[#0C0F14] border border-[#2A3341] shadow-[inset_0_1px_0_rgba(232,238,244,0.12),0_14px_30px_-14px_rgba(0,0,0,0.72)] ${className}`}
  >
    {children}
  </div>
);

const WidgetProgressBar: React.FC<{
  percent: number;
  tone?: 'sky' | 'mint' | 'violet' | 'warn' | 'danger';
  heightClass?: string;
}> = ({ percent, tone = 'sky', heightClass = 'h-[5px]' }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillClass =
    tone === 'danger'
      ? 'bg-gradient-to-r from-[#E45C73] via-[#F27C8F] to-[#F9A4B0]'
      : tone === 'warn'
        ? 'bg-gradient-to-r from-[#F1D973] via-[#F5A668] to-[#F47788]'
        : tone === 'mint'
          ? 'bg-gradient-to-r from-[#49C39D] via-[#7FDAC0] to-[#B7EAD4]'
          : tone === 'violet'
            ? 'bg-gradient-to-r from-[#8265E3] via-[#9E80EE] to-[#C4B0FA]'
            : 'bg-gradient-to-r from-[#5BAEF0] via-[#7FD0E9] to-[#B7EAD4]';
  return (
    <div className={`${heightClass} w-full rounded-full bg-[#1F2632] overflow-hidden`} aria-hidden="true">
      <div
        style={{ width: `${clamped}%` }}
        className={`h-full rounded-full transition-[width] duration-[360ms] ease-[var(--tm-ease-spring)] ${fillClass}`}
      />
    </div>
  );
};

const KIND_META: Array<{
  id: WidgetKindId;
  title: string;
  badge: string;
  desc: string;
  sizes: Array<{ id: WidgetSizeId; label: string }>;
  defaultSize: WidgetSizeId;
}> = [
  {
    id: 'compact',
    title: '紧凑速览',
    badge: '2×1 起',
    desc: '纯数据展示单行横条，展示今日 Token、费用与缓存占比；拉高切为今日+本月方卡，拉宽展开完整主卡。',
    sizes: [
      { id: '2x1', label: '2×1 横条' },
      { id: '2x2', label: '2×2 方卡' },
      { id: '4x2', label: '4×2 展开' },
    ],
    defaultSize: '2x1',
  },
  {
    id: 'today',
    title: '今日用量',
    badge: '4×2 主卡',
    desc: '展示今日 Token、缓存占比进度条、费用与设备数；拉大展开输入输出与主要工具摘要。',
    sizes: [
      { id: '2x2', label: '2×2 紧凑' },
      { id: '4x2', label: '4×2 标准' },
      { id: '4x3', label: '4×3 展开' },
    ],
    defaultSize: '4x2',
  },
  {
    id: 'periods',
    title: '多周期总览',
    badge: '2×2 ~ 4×3',
    desc: '对比今日、本月与累计用量；展开查看近 7 日总量、14 日峰值、缓存占比与主要工具。',
    sizes: [
      { id: '2x2', label: '2×2 紧凑' },
      { id: '4x2', label: '4×2 三周期' },
      { id: '4x3', label: '4×3 全景' },
    ],
    defaultSize: '4x2',
  },
  {
    id: 'quota',
    title: '额度监控',
    badge: '2×2 ~ 4×3',
    desc: '按占用率高低展示 AI 账户配额进度条，超 80% 黄色关注、达 100% 玫瑰红耗尽提示。',
    sizes: [
      { id: '2x2', label: '2×2 摘要' },
      { id: '4x2', label: '4×2 双窗口' },
      { id: '4x3', label: '4×3 三窗口' },
    ],
    defaultSize: '4x2',
  },
  {
    id: 'trend',
    title: '7日趋势',
    badge: '2×2 ~ 4×3',
    desc: '以近 7 个本地日历日竖向柱状图直观呈现每日 Token 波动，高亮今日并展示周总量、峰值与日均。',
    sizes: [
      { id: '2x2', label: '2×2 迷你图' },
      { id: '4x2', label: '4×2 趋势图' },
      { id: '4x3', label: '4×3 详图' },
    ],
    defaultSize: '4x2',
  },
  {
    id: 'tools',
    title: '工具分布',
    badge: '2×2 ~ 4×3',
    desc: '展示今日前 2–4 个内置 AI 工具的占比进度条；拉大展开输入、输出与缓存占比组成。',
    sizes: [
      { id: '2x2', label: '2×2 双工具' },
      { id: '4x2', label: '4×2 三工具' },
      { id: '4x3', label: '4×3 四工具' },
    ],
    defaultSize: '4x2',
  },
];

const TOOL_TONES: Array<'mint' | 'sky' | 'violet' | 'sky'> = ['mint', 'sky', 'violet', 'sky'];
const TOOL_VALUE_COLORS = ['text-[#B7EAD4]', 'text-[#73BDF5]', 'text-[#B394F4]', 'text-[#9AA5B4]'];

export const WidgetGalleryCard: React.FC<WidgetGalleryCardProps> = ({
  stats,
  connected,
  fetchedAt,
  separateQoderClients = false,
}) => {
  const [kind, setKind] = useState<WidgetKindId>('today');
  const [size, setSize] = useState<WidgetSizeId>('4x2');
  const [showGuide, setShowGuide] = useState(false);

  const activeMeta = KIND_META.find((item) => item.id === kind) || KIND_META[1];

  useEffect(() => {
    if (!activeMeta.sizes.some((s) => s.id === size)) {
      setSize(activeMeta.defaultSize);
    }
  }, [activeMeta, size]);

  const preview = useMemo(() => {
    const today = stats?.periods?.today || null;
    const month = stats?.periods?.month || null;
    const allTime = stats?.periods?.allTime || null;
    const providers = stats?.limits?.providers || [];
    const hasData =
      fetchedAt > 0 &&
      Boolean(today || month || allTime || providers.length > 0);
    const devices = stats?.devices || [];
    const activeDevices = devices.filter((d) => !d.stale).length;

    const components = today ? MonitorModel.components(today) : null;
    const todayTotalNum = today ? MonitorModel.numeric(today.totalTokens) : null;
    const todayTokens = hasData && todayTotalNum !== null ? MonitorModel.compact(todayTotalNum) : '—';
    const todayCost = hasData && today ? MonitorModel.money(today.costUsd) : '—';
    const partialCost = Boolean(today && MonitorModel.count(today.unpricedTokens) > 0);
    const cacheStr = hasData && components ? `${components.cachePercent}%` : '—';
    const cachePct =
      hasData && components ? Math.min(100, Math.max(0, Number(components.cachePercent))) : null;
    const inStr =
      hasData && components && today ? MonitorModel.compact(today.inputTokens) : '—';
    const outStr = hasData && components ? MonitorModel.compact(components.output) : '—';
    const devicesStr = hasData ? `${activeDevices} / ${devices.length}` : '—';

    const monthTokens =
      hasData && month && MonitorModel.numeric(month.totalTokens) !== null
        ? MonitorModel.compact(month.totalTokens)
        : '—';
    const monthCost = hasData && month ? MonitorModel.money(month.costUsd) : '—';

    const allTokens =
      hasData && allTime && MonitorModel.numeric(allTime.totalTokens) !== null
        ? MonitorModel.compact(allTime.totalTokens)
        : '—';
    const allCost = hasData && allTime ? MonitorModel.money(allTime.costUsd) : '—';

    const trend = MonitorModel.widgetTrend(stats, fetchedAt);
    const sevenDayStr =
      hasData && trend.sevenDayTokens !== null
        ? MonitorModel.compact(trend.sevenDayTokens)
        : '—';
    const peakDayStr =
      hasData && trend.peakDayTokens !== null
        ? MonitorModel.compact(trend.peakDayTokens)
        : '—';
    const sevenDayPeakStr =
      hasData && trend.sevenDayPeakTokens !== null
        ? MonitorModel.compact(trend.sevenDayPeakTokens)
        : '—';
    const sevenDayAvgStr =
      hasData && trend.sevenDayAvgTokens !== null
        ? MonitorModel.compact(trend.sevenDayAvgTokens)
        : '—';

    const allClientRows =
      hasData && today
        ? MonitorModel.breakdown(today, 'clients', { separateQoderClients })
        : [];
    const topClientRows = allClientRows.slice(0, 4).map((row) => ({
      label: clientName(row.id),
      tokens: MonitorModel.compact(row.tokens),
      pct:
        todayTotalNum && todayTotalNum > 0
          ? Math.min(100, Math.round((row.tokens / todayTotalNum) * 100))
          : 0,
    }));
    const topToolsStr =
      topClientRows.length > 0
        ? topClientRows
            .slice(0, 3)
            .map((r) => `${r.label} ${r.tokens}`)
            .join(' · ')
        : '—';

    let healthyAccounts = 0;
    let alertAccounts = 0;
    const quotaRows: Array<{ label: string; pct: number; warn: boolean }> = [];

    if (hasData) {
      for (const prov of providers) {
        const ok = prov.status === 'ok' && !prov.stale;
        if (ok) healthyAccounts++;
        let high = false;
        const pLabel =
          MonitorModel.limitAccount(prov, stats, '').productLabel || providerName(prov.provider);
        for (const win of MonitorModel.limitWindows(prov)) {
          const q = MonitorModel.quota(prov, win);
          if (q.percent === null) continue;
          const usedPct = Math.max(0, Math.min(100, Math.round(q.remaining ? 100 - q.percent : q.percent)));
          if (usedPct > 80) high = true;
          const wLabel = widgetWindowLabel(prov.provider, win.kind, win.label);
          quotaRows.push({
            label: `${pLabel} · ${wLabel}`,
            pct: usedPct,
            warn: usedPct > 80 || !ok,
          });
        }
        if (!ok || high) alertAccounts++;
      }
      quotaRows.sort((a, b) => b.pct - a.pct);
    }

    const dateTag = hasData
      ? new Date(fetchedAt)
          .toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
          .replace('/', '-')
      : '';
    const footer = !connected
      ? '打开应用连接 Hub'
      : hasData
        ? `上次读取 · ${formatShortTime(fetchedAt)}`
        : '等待首次读取';

    return {
      hasData,
      dateTag,
      footer,
      todayTokens,
      todayCost,
      partialCost,
      cacheStr,
      cachePct,
      inStr,
      outStr,
      devicesStr,
      monthTokens,
      monthCost,
      allTokens,
      allCost,
      sevenDayStr,
      sevenDayDays: trend.sevenDayDays,
      peakDayStr,
      sevenDayPeakStr,
      sevenDayAvgStr,
      trendBars: trend.bars,
      activeToolsCount: allClientRows.length,
      topClientRows,
      topToolsStr,
      totalAccounts: providers.length,
      healthyAccounts,
      alertAccounts,
      quotaRows: quotaRows.slice(0, 3),
    };
  }, [stats, connected, fetchedAt, separateQoderClients]);

  const compact2x1CostText = !connected
    ? '未连接'
    : !preview.hasData
      ? '等待数据'
      : preview.todayCost;
  const compact2x1CostClass =
    !connected || !preview.hasData || preview.todayCost === '—'
      ? 'text-[#9AA5B4]'
      : 'text-[#B7EAD4]';

  return (
    <MotionSection
      id="widget-gallery"
      stagger={6}
      className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-4"
    >
      <SectionHeader
        headingLevel="h2"
        icon={
          <span className="tm-icon-badge w-9 h-9">
            <LayoutGrid className="w-4 h-4" />
          </span>
        }
        title="桌面微件卡片"
        subtitle="6 种纯展示卡片 · 无按钮 · 支持 2×1 至 4×3 缩放"
        action={
          <Badge tone="accent" className="shrink-0">
            <Maximize2 className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>纯展示</span>
          </Badge>
        }
      />

      {/* Responsive 2x3 / 3x2 grid avoids horizontal clipping on narrow mobile screens */}
      <div
        className="grid grid-cols-2 sm:grid-cols-3 gap-2"
        role="group"
        aria-label="选择桌面微件种类预览"
      >
        {KIND_META.map((item) => {
          const active = item.id === kind;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setKind(item.id);
                setSize(item.defaultSize);
              }}
              className={`tm-pressable min-h-[54px] px-3 py-2 rounded-[12px] border text-left flex flex-col justify-center gap-0.5 ${
                active
                  ? 'bg-[var(--tm-bg-surface-elevated)] border-[var(--tm-accent)] ring-1 ring-[var(--tm-accent-soft-border)] text-[var(--tm-text-primary)] shadow-[var(--tm-shadow-panel)]'
                  : 'glass-inset text-[var(--tm-text-secondary)] hover:border-[var(--tm-border-strong)]'
              }`}
            >
              <span className="text-xs font-semibold truncate w-full flex items-center justify-between gap-1.5">
                <span className="truncate">{item.title}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="tm-pop-in w-1.5 h-1.5 rounded-full bg-[var(--tm-accent)] shrink-0"
                  />
                )}
              </span>
              <span className="text-[11px] font-mono-tabular text-[var(--tm-accent-text)] truncate w-full">
                {item.badge}
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5">
        <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed">{activeMeta.desc}</p>
        <SegmentedControl<WidgetSizeId>
          ariaLabel="切换微件尺寸"
          size="md"
          tone="neutral"
          fullWidth
          value={size}
          onChange={setSize}
          options={activeMeta.sizes.map((s) => ({
            value: s.id,
            label: s.label,
          }))}
        />
      </div>

      {/* Simulated Launcher Canvas — 100% synced with display-only Android RemoteViews */}
      <div className="rounded-[15px] bg-[#090C10] [background-image:radial-gradient(ellipse_75%_60%_at_50%_0%,rgba(183,234,212,0.08),transparent_70%)] border border-[var(--tm-border-default)] p-3.5 space-y-2.5 shadow-[var(--tm-shadow-inset)]">
        <div key={`${kind}-${size}`} className="tm-enter-scale flex justify-center">
          {kind === 'compact' && size === '2x1' && (
            <WidgetFrame compactBar className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="text-[#9AA5B4] truncate">
                  {preview.hasData ? `${preview.dateTag} · 今日` : '今日用量'}
                </span>
                <span className={`font-medium shrink-0 ${compact2x1CostClass}`}>
                  {compact2x1CostText}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-bold font-mono-tabular text-[#F3FBF7] leading-none">
                  {preview.todayTokens}
                </span>
                {preview.hasData && preview.cacheStr !== '—' && (
                  <span className="text-[10px] font-mono-tabular text-[#73BDF5] shrink-0">
                    缓存 {preview.cacheStr}
                  </span>
                )}
              </div>
            </WidgetFrame>
          )}

          {(kind === 'compact' || kind === 'today' || kind === 'periods') && size === '2x2' && (
            <WidgetFrame narrow className="space-y-2">
              <div className="text-[11px] font-bold tracking-[0.02em] text-[#B7EAD4] truncate tabular-nums">
                {preview.hasData ? `${preview.dateTag} · 今日` : '今日用量'}
              </div>
              <div className="flex items-baseline justify-between gap-1.5 py-0.5">
                <span className="text-2xl font-bold font-mono-tabular text-[#F3FBF7] leading-none">
                  {preview.todayTokens}
                </span>
                <span className="text-[10px] text-[#9AA5B4]">tokens</span>
              </div>
              <div className={`grid grid-cols-2 px-2 py-1.5 text-[11px] ${WIDGET_INSET_CLASS}`}>
                <div className="min-w-0 pr-1.5">
                  <div className="text-[10px] text-[#9AA5B4] truncate">
                    {preview.partialCost ? '费用小计' : '今日费用'}
                  </div>
                  <div className="text-[#B7EAD4] font-semibold font-mono-tabular mt-0.5 truncate">
                    {preview.todayCost}
                  </div>
                </div>
                <div className="min-w-0 relative pl-2">
                  <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                  <div className="text-[10px] text-[#9AA5B4] truncate">本月</div>
                  <div className="text-[#73BDF5] font-semibold font-mono-tabular mt-0.5 truncate">
                    {preview.monthTokens}
                  </div>
                </div>
              </div>
              <div className="text-[10px] text-[#9AA5B4] truncate tabular-nums">
                {preview.footer}
              </div>
            </WidgetFrame>
          )}

          {(kind === 'today' || kind === 'compact') && (size === '4x2' || size === '4x3') && (
            <WidgetFrame className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-widest text-[#B7EAD4] truncate">
                  TOKEN MONITOR
                </span>
                <span className={`${WIDGET_STATUS_PILL_CLASS} text-[#C7D1DC]`}>
                  {preview.hasData ? `${preview.dateTag} · 今日用量` : '今日用量'}
                </span>
              </div>
              {size === '4x3' && preview.inStr !== '—' && (
                <div className="text-[11px] text-[#9AA5B4] tabular-nums truncate">
                  输入 {preview.inStr} · 输出 {preview.outStr}
                </div>
              )}
              <div className="flex items-baseline gap-2 py-0.5">
                <span className="text-3xl font-bold font-mono-tabular text-[#F3FBF7] leading-none">
                  {preview.todayTokens}
                </span>
                <span className="text-[11px] text-[#9AA5B4]">tokens</span>
              </div>
              {preview.cachePct !== null && (
                <WidgetProgressBar
                  percent={preview.cachePct}
                  tone="mint"
                  heightClass={size === '4x3' ? 'h-[5px]' : 'h-[4px]'}
                />
              )}
              <div className={`grid grid-cols-3 px-2.5 py-2 ${WIDGET_INSET_CLASS}`}>
                <div className="min-w-0 pr-2">
                  <div className="text-[11px] text-[#9AA5B4] truncate">
                    {preview.partialCost ? '费用小计' : '费用 · USD'}
                  </div>
                  <div className="text-xs font-semibold font-mono-tabular text-[#EEF5FB] mt-0.5 truncate">
                    {preview.todayCost}
                  </div>
                </div>
                <div className="min-w-0 relative px-2">
                  <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                  <div className="text-[11px] text-[#9AA5B4] truncate">缓存占比</div>
                  <div className="text-xs font-semibold font-mono-tabular text-[#B7EAD4] mt-0.5 truncate">
                    {preview.cacheStr}
                  </div>
                </div>
                <div className="min-w-0 relative pl-2">
                  <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                  <div className="text-[11px] text-[#9AA5B4] truncate">近期设备</div>
                  <div className="text-xs font-semibold font-mono-tabular text-[#73BDF5] mt-0.5 truncate">
                    {preview.devicesStr}
                  </div>
                </div>
              </div>
              {size === '4x3' && (
                <div className={`flex items-center gap-2 px-2.5 py-1.5 text-[11px] ${WIDGET_INSET_CLASS}`}>
                  <span className="text-[#9AA5B4] shrink-0">主要工具</span>
                  <span className="text-[#C7D1DC] tabular-nums truncate">
                    {preview.topToolsStr}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4] tabular-nums">
                <span className="truncate">{preview.footer}</span>
                {size === '4x3' && preview.hasData && preview.monthTokens !== '—' && (
                  <span className="text-[#73BDF5] shrink-0">本月 {preview.monthTokens}</span>
                )}
              </div>
            </WidgetFrame>
          )}

          {kind === 'periods' && (size === '4x2' || size === '4x3') && (
            <WidgetFrame className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider text-[#B7EAD4] min-w-0 truncate">
                  TOKEN MONITOR · 多周期
                </span>
                {preview.hasData && (
                  <span
                    className={`${WIDGET_STATUS_PILL_CLASS} ${
                      size === '4x2' ? 'text-[#73BDF5]' : 'text-[#C7D1DC]'
                    }`}
                  >
                    {size === '4x2' ? `设备 ${preview.devicesStr}` : preview.dateTag}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className={`${WIDGET_INSET_ACCENT_CLASS} p-2.5 min-w-0`}>
                  <div className="text-[11px] text-[#B7EAD4] truncate tabular-nums">
                    {preview.hasData ? `${preview.dateTag} · 今日` : '今日'}
                  </div>
                  <div className="text-base font-bold font-mono-tabular text-[#F3FBF7] mt-1 truncate">
                    {preview.todayTokens}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#B7EAD4] mt-0.5 truncate">
                    {preview.todayCost}
                  </div>
                </div>
                <div className={`${WIDGET_INSET_CLASS} p-2.5 min-w-0`}>
                  <div className="text-[11px] text-[#9AA5B4] truncate">本月</div>
                  <div className="text-base font-bold font-mono-tabular text-[#73BDF5] mt-1 truncate">
                    {preview.monthTokens}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#C7D1DC] mt-0.5 truncate">
                    {preview.monthCost}
                  </div>
                </div>
                <div className={`${WIDGET_INSET_CLASS} p-2.5 min-w-0`}>
                  <div className="text-[11px] text-[#9AA5B4] truncate">累计</div>
                  <div className="text-base font-bold font-mono-tabular text-[#B394F4] mt-1 truncate">
                    {preview.allTokens}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#C7D1DC] mt-0.5 truncate">
                    {preview.allCost}
                  </div>
                </div>
              </div>

              {size === '4x3' && (
                <>
                  <div className={`grid grid-cols-2 sm:grid-cols-4 gap-y-2 px-2.5 py-2 text-xs ${WIDGET_INSET_CLASS}`}>
                    <div className="min-w-0 pr-2">
                      <div className="text-[11px] text-[#9AA5B4] truncate">
                        {preview.sevenDayDays > 0 && preview.sevenDayDays < 7
                          ? '7日小计'
                          : '近 7 日总量'}
                      </div>
                      <div
                        className="text-[#EEF5FB] font-semibold font-mono-tabular mt-0.5 truncate"
                        aria-label={`近7日有${preview.sevenDayDays}天读数，缺失日期不补零：${preview.sevenDayStr}`}
                      >
                        {preview.sevenDayStr}
                      </div>
                    </div>
                    <div className="min-w-0 relative pl-2 sm:px-2">
                      <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                      <div className="text-[11px] text-[#9AA5B4] truncate">14日峰值</div>
                      <div className="text-[#73BDF5] font-semibold font-mono-tabular mt-0.5 truncate">
                        {preview.peakDayStr}
                      </div>
                    </div>
                    <div className="min-w-0 relative pr-2 sm:px-2">
                      <span aria-hidden="true" className="hidden sm:block absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                      <div className="text-[11px] text-[#9AA5B4] truncate">缓存占比</div>
                      <div className="text-[#B7EAD4] font-semibold font-mono-tabular mt-0.5 truncate">
                        {preview.cacheStr}
                      </div>
                    </div>
                    <div className="min-w-0 relative pl-2">
                      <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                      <div className="text-[11px] text-[#9AA5B4] truncate">近期设备</div>
                      <div className="text-[#B7EAD4] font-semibold font-mono-tabular mt-0.5 truncate">
                        {preview.devicesStr}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-[#9AA5B4] shrink-0">主要工具</span>
                    <span className="text-[#C7D1DC] tabular-nums truncate">
                      {preview.topToolsStr}
                    </span>
                  </div>
                </>
              )}

              <div className="text-[11px] text-[#9AA5B4] truncate tabular-nums">{preview.footer}</div>
            </WidgetFrame>
          )}

          {kind === 'quota' && (
            <WidgetFrame narrow={size === '2x2'} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider text-[#B7EAD4] shrink-0 truncate">
                  {size === '4x3' ? 'TOKEN MONITOR · 额度' : '额度监控'}
                </span>
                {size === '2x2' && preview.hasData && preview.totalAccounts > 0 && (
                  <span className="text-[10px] font-mono-tabular text-[#73BDF5] shrink-0">
                    {preview.healthyAccounts}/{preview.totalAccounts}
                  </span>
                )}
                {size !== '2x2' && preview.hasData && preview.totalAccounts > 0 && (
                  <span
                    className={`text-[10px] tabular-nums truncate ${
                      preview.alertAccounts > 0 ? 'text-[#F1D973]' : 'text-[#B7EAD4]'
                    }`}
                  >
                    正常 {preview.healthyAccounts}/{preview.totalAccounts}
                    {preview.alertAccounts > 0 ? ` · 关注 ${preview.alertAccounts}` : ''}
                  </span>
                )}
              </div>

              {size === '2x2' && (
                <div
                  className={`text-lg font-bold tabular-nums ${
                    preview.hasData && preview.alertAccounts > 0 ? 'text-[#F1D973]' : 'text-[#F3FBF7]'
                  }`}
                >
                  {!preview.hasData
                    ? '—'
                    : preview.totalAccounts === 0
                      ? '未配置账户'
                      : preview.alertAccounts > 0
                        ? `${preview.alertAccounts} 项需关注`
                        : `${preview.healthyAccounts} 账户正常`}
                </div>
              )}

              {!preview.hasData || preview.quotaRows.length === 0 ? (
                <div className="text-xs text-[#9AA5B4] py-2">暂无可量化的配额窗口读数</div>
              ) : (
                <div className="space-y-1.5">
                  {preview.quotaRows
                    .slice(0, size === '2x2' ? 1 : size === '4x2' ? 2 : 3)
                    .map((qRow, idx) => (
                      <div
                        key={`${qRow.label}-${idx}`}
                        className={`${WIDGET_INSET_CLASS} px-2.5 py-2 space-y-1.5`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={`truncate ${
                              size === '2x2' ? 'text-[#C7D1DC]' : 'text-[#EEF5FB]'
                            }`}
                          >
                            {qRow.label}
                          </span>
                          <span
                            className={`tabular-nums font-semibold shrink-0 ${
                              qRow.pct >= 100
                                ? 'text-[#F9A4B0]'
                                : qRow.warn
                                  ? 'text-[#F1D973]'
                                  : 'text-[#73BDF5]'
                            }`}
                          >
                            {qRow.pct}% 已用
                          </span>
                        </div>
                        <WidgetProgressBar
                          percent={qRow.pct}
                          tone={qRow.pct >= 100 ? 'danger' : qRow.warn ? 'warn' : 'sky'}
                          heightClass={size === '4x3' ? 'h-[6px]' : 'h-[5px]'}
                        />
                      </div>
                    ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4]">
                <span className="truncate tabular-nums">{preview.footer}</span>
                {size === '4x3' && (
                  <span className="tabular-nums text-[#73BDF5] shrink-0">
                    设备 {preview.devicesStr}
                  </span>
                )}
              </div>
            </WidgetFrame>
          )}

          {kind === 'trend' && (
            <WidgetFrame narrow={size === '2x2'} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider text-[#B7EAD4] truncate">
                  {size === '2x2' ? '7日趋势' : 'TOKEN MONITOR · 7日趋势'}
                </span>
                {size === '2x2' ? (
                  <span className="text-[11px] font-bold font-mono-tabular text-[#EEF5FB] shrink-0">
                    {preview.sevenDayStr}
                  </span>
                ) : size === '4x2' ? (
                  preview.hasData &&
                  preview.sevenDayDays > 0 && (
                    <span className={`${WIDGET_STATUS_PILL_CLASS} text-[#C7D1DC]`}>
                      {preview.sevenDayDays < 7 ? `${preview.sevenDayDays}天小计` : '近 7 日'}
                    </span>
                  )
                ) : (
                  preview.hasData && (
                    <span className={`${WIDGET_STATUS_PILL_CLASS} text-[#B7EAD4]`}>
                      今日 {preview.todayTokens}
                    </span>
                  )
                )}
              </div>

              {size === '4x2' ? (
                <div className="grid grid-cols-[minmax(0,0.39fr)_minmax(0,0.61fr)] gap-2 items-stretch">
                  <div className="flex flex-col justify-between py-0.5 min-w-0">
                    <span className="text-[10px] text-[#9AA5B4] truncate">
                      {preview.sevenDayDays > 0 && preview.sevenDayDays < 7 ? '7日小计' : '近 7 日总量'}
                    </span>
                    <span className="text-xl font-bold font-mono-tabular text-[#F3FBF7] leading-tight truncate">
                      {preview.sevenDayStr}
                    </span>
                    <span className="text-[10px] font-mono-tabular text-[#73BDF5] truncate">
                      日均 {preview.sevenDayAvgStr}
                    </span>
                    <span className="text-[10px] font-mono-tabular text-[#B7EAD4] truncate">
                      今日 {preview.todayTokens}
                    </span>
                  </div>
                  <div className={`${WIDGET_INSET_CLASS} px-2 py-2 flex items-end justify-between gap-1 h-[92px]`}>
                    {preview.trendBars.map((bar, idx) => (
                      <div key={idx} className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-0">
                        <div className="w-[10px] flex-1 rounded-[4px] bg-[#1B222E] flex items-end overflow-hidden">
                          <div
                            style={{ height: `${bar.recorded ? bar.heightPct : 0}%` }}
                            className={`w-full rounded-[4px] ${
                              bar.isToday
                                ? 'bg-gradient-to-t from-[#4CC9A3] to-[#B7EAD4]'
                                : 'bg-gradient-to-t from-[#3B82C4] to-[#73BDF5]'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[9px] leading-none ${
                            bar.isToday
                              ? 'text-[#B7EAD4] font-bold'
                              : bar.recorded
                                ? 'text-[#9AA5B4]'
                                : 'text-[#5C6776]'
                          }`}
                        >
                          {bar.dayLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className={`${WIDGET_INSET_CLASS} px-2 py-2 flex items-end justify-between gap-1 ${
                      size === '2x2' ? 'h-[82px]' : 'h-[116px]'
                    }`}
                  >
                    {preview.trendBars.map((bar, idx) => (
                      <div key={idx} className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-0">
                        {size === '4x3' && (
                          <span
                            className={`text-[9px] font-mono-tabular leading-none truncate max-w-full ${
                              bar.isToday ? 'text-[#B7EAD4]' : 'text-[#9AA5B4]'
                            }`}
                          >
                            {bar.recorded && bar.tokens !== null ? MonitorModel.compact(bar.tokens) : ''}
                          </span>
                        )}
                        <div
                          className={`${
                            size === '2x2' ? 'w-[8px]' : 'w-[14px]'
                          } flex-1 rounded-[4px] bg-[#1B222E] flex items-end overflow-hidden`}
                        >
                          <div
                            style={{ height: `${bar.recorded ? bar.heightPct : 0}%` }}
                            className={`w-full rounded-[4px] ${
                              bar.isToday
                                ? 'bg-gradient-to-t from-[#4CC9A3] to-[#B7EAD4]'
                                : 'bg-gradient-to-t from-[#3B82C4] to-[#73BDF5]'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[9px] leading-none ${
                            bar.isToday
                              ? 'text-[#B7EAD4] font-bold'
                              : bar.recorded
                                ? 'text-[#9AA5B4]'
                                : 'text-[#5C6776]'
                          }`}
                        >
                          {bar.dayLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                  {size === '4x3' && (
                    <div className={`grid grid-cols-3 px-2.5 py-2 ${WIDGET_INSET_CLASS}`}>
                      <div className="min-w-0 pr-2">
                        <div className="text-[11px] text-[#9AA5B4] truncate">
                          {preview.sevenDayDays > 0 && preview.sevenDayDays < 7 ? '7日小计' : '近 7 日总量'}
                        </div>
                        <div className="text-xs font-semibold font-mono-tabular text-[#EEF5FB] mt-0.5 truncate">
                          {preview.sevenDayStr}
                        </div>
                      </div>
                      <div className="min-w-0 relative px-2">
                        <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                        <div className="text-[11px] text-[#9AA5B4] truncate">7日峰值</div>
                        <div className="text-xs font-semibold font-mono-tabular text-[#B7EAD4] mt-0.5 truncate">
                          {preview.sevenDayPeakStr}
                        </div>
                      </div>
                      <div className="min-w-0 relative pl-2">
                        <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                        <div className="text-[11px] text-[#9AA5B4] truncate">日均用量</div>
                        <div className="text-xs font-semibold font-mono-tabular text-[#73BDF5] mt-0.5 truncate">
                          {preview.sevenDayAvgStr}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4] tabular-nums">
                <span className="truncate">{preview.footer}</span>
                {size === '4x3' && preview.hasData && preview.peakDayStr !== '—' && (
                  <span className="text-[#73BDF5] shrink-0">14日峰值 {preview.peakDayStr}</span>
                )}
              </div>
            </WidgetFrame>
          )}

          {kind === 'tools' && (
            <WidgetFrame narrow={size === '2x2'} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider text-[#B7EAD4] truncate">
                  {size === '2x2'
                    ? '工具分布'
                    : size === '4x3'
                      ? 'TOKEN MONITOR · 工具分布'
                      : 'TOKEN MONITOR · 工具'}
                </span>
                {size === '2x2' ? (
                  preview.hasData && (
                    <span className="text-[10px] font-mono-tabular text-[#EEF5FB] shrink-0">
                      {preview.todayTokens}
                    </span>
                  )
                ) : (
                  preview.hasData && (
                    <span className={`${WIDGET_STATUS_PILL_CLASS} text-[#C7D1DC]`}>
                      {size === '4x3'
                        ? `${preview.dateTag} · ${preview.activeToolsCount} 个工具`
                        : `${preview.dateTag} · ${preview.todayTokens}`}
                    </span>
                  )
                )}
              </div>

              <div className={`${WIDGET_INSET_CLASS} px-2.5 py-2 space-y-2`}>
                {!preview.hasData || preview.topClientRows.length === 0 ? (
                  <div className="text-xs text-[#9AA5B4] py-2">今日暂无工具用量读数</div>
                ) : (
                  preview.topClientRows
                    .slice(0, size === '2x2' ? 2 : size === '4x2' ? 3 : 4)
                    .map((row, idx) => (
                      <div key={`${row.label}-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#EEF5FB] truncate">{row.label}</span>
                          <span
                            className={`tabular-nums font-semibold shrink-0 ${
                              TOOL_VALUE_COLORS[idx] || 'text-[#9AA5B4]'
                            }`}
                          >
                            {row.tokens} · {row.pct}%
                          </span>
                        </div>
                        <WidgetProgressBar
                          percent={row.pct}
                          tone={TOOL_TONES[idx] || 'sky'}
                          heightClass="h-[4px]"
                        />
                      </div>
                    ))
                )}
              </div>

              {size === '4x3' && (
                <div className={`grid grid-cols-3 px-2.5 py-2 ${WIDGET_INSET_CLASS}`}>
                  <div className="min-w-0 pr-2">
                    <div className="text-[11px] text-[#9AA5B4] truncate">输入</div>
                    <div className="text-xs font-semibold font-mono-tabular text-[#EEF5FB] mt-0.5 truncate">
                      {preview.inStr}
                    </div>
                  </div>
                  <div className="min-w-0 relative px-2">
                    <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                    <div className="text-[11px] text-[#9AA5B4] truncate">输出</div>
                    <div className="text-xs font-semibold font-mono-tabular text-[#73BDF5] mt-0.5 truncate">
                      {preview.outStr}
                    </div>
                  </div>
                  <div className="min-w-0 relative pl-2">
                    <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-px bg-[#242C38]" />
                    <div className="text-[11px] text-[#9AA5B4] truncate">缓存占比</div>
                    <div className="text-xs font-semibold font-mono-tabular text-[#B7EAD4] mt-0.5 truncate">
                      {preview.cacheStr}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4] tabular-nums">
                <span className="truncate">{preview.footer}</span>
                {size === '4x2' && preview.hasData && preview.cacheStr !== '—' && (
                  <span className="text-[#B7EAD4] shrink-0">缓存 {preview.cacheStr}</span>
                )}
                {size === '4x3' && preview.hasData && (
                  <span className="text-[#EEF5FB] shrink-0">今日 {preview.todayTokens}</span>
                )}
              </div>
            </WidgetFrame>
          )}
        </div>
        <p className="text-[11px] text-[#9AA5B4] text-center">
          预览样式对应安卓桌面纯展示暗色微件（无操作按钮）
        </p>
      </div>

      <div className="pt-1 border-t border-[var(--tm-border-subtle)]">
        <button
          type="button"
          onClick={() => setShowGuide((prev) => !prev)}
          aria-expanded={showGuide}
          className="w-full min-h-[44px] flex items-center justify-between text-xs font-medium text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
            <span>如何在手机桌面添加并调整尺寸？</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] shrink-0 ${
              showGuide ? 'rotate-180 text-[var(--tm-accent-text)]' : ''
            }`}
          />
        </button>
        <AnimatedCollapse open={showGuide}>
          <div className="text-xs text-[var(--tm-text-muted)] leading-relaxed pt-1 pb-1 space-y-1.5">
            <p>
              1. 长按 Android 手机主屏幕空白处，轻触「微件 / 小组件」，搜索{' '}
              <strong className="text-[var(--tm-text-primary)]">Token Monitor</strong>。
            </p>
            <p>
              2. 选择「紧凑速览」「今日用量」「多周期总览」「额度监控」「7日趋势」或「工具分布」拖到桌面，长按卡片拖动边框即可切换小、中、大布局。
            </p>
            <p className="text-[11.5px] text-[var(--tm-text-muted)]">
              微件专注纯数据展示，不含操作按钮；系统约每 30 分钟后台调度更新，打开应用时也会同步最新数据，仅缓存在本机的有界日期摘要，不保存会话标题、设备名或账户邮箱。
            </p>
          </div>
        </AnimatedCollapse>
      </div>
    </MotionSection>
  );
};
