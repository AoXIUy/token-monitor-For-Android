import React, { useMemo } from 'react';
import { ArrowRight, Clock, HardDrive, Layers } from 'lucide-react';
import { DeviceIcon } from './DeviceIcon';
import {
  Badge,
  CopyButton,
  EmptyState,
  MotionSection,
  ProgressMeter,
  StatusBeacon,
  type MotionStagger,
} from './ui/Primitives';
import { MonitorModel } from '../model/monitorModel';
import { MonitorStats } from '../types/monitor';
import { formatDetailTokens, formatShortTime } from '../utils/formatters';

interface DevicesViewProps {
  stats: MonitorStats;
  onSelectDevice: (deviceId: string) => void;
  compactDetailTokens?: boolean;
  transientExactDetail?: boolean;
  onToggleTransientExact?: () => void;
}

function clampStagger(index: number): MotionStagger {
  return Math.min(8, Math.max(1, index)) as MotionStagger;
}

export const DevicesView: React.FC<DevicesViewProps> = ({
  stats,
  onSelectDevice,
  compactDetailTokens = false,
  transientExactDetail = false,
  onToggleTransientExact,
}) => {
  const devices = stats.devices || [];

  const enrichedDevices = useMemo(() => {
    const now = Date.now();
    const mapped = devices.map((device, index) => {
      const todaySel = MonitorModel.select(stats, device.deviceId, 'today', now);
      const monthPeriod = MonitorModel.select(stats, device.deviceId, 'month', now).period;
      const todayTokens = todaySel.period ? MonitorModel.count(todaySel.period.totalTokens) : null;
      const todaySessionsCount = todaySel.period?.sessions
        ? Object.keys(todaySel.period.sessions).length
        : 0;
      return {
        device,
        todayPeriod: todaySel.period,
        todayExpired: todaySel.expired,
        monthPeriod,
        todayTokens,
        todaySessionsCount,
        index,
      };
    });

    return mapped.sort((a, b) => {
      // Active (not stale) devices first
      if (Boolean(a.device.stale) !== Boolean(b.device.stale)) {
        return Number(Boolean(a.device.stale)) - Number(Boolean(b.device.stale));
      }
      // Devices with active today readings before expired/missing
      const aHasToday = a.todayTokens !== null;
      const bHasToday = b.todayTokens !== null;
      if (aHasToday !== bHasToday) return aHasToday ? -1 : 1;
      // Higher today tokens first
      if ((b.todayTokens ?? -1) !== (a.todayTokens ?? -1)) {
        return (b.todayTokens ?? -1) - (a.todayTokens ?? -1);
      }
      return a.index - b.index;
    });
  }, [devices, stats]);

  if (!devices.length) {
    return (
      <EmptyState
        icon={<HardDrive className="w-6 h-6" />}
        title="还没有采集设备"
        description="在电脑上启动 Token Monitor 并连接到同一个 Hub。"
      />
    );
  }

  const activeCount = enrichedDevices.filter((item) => !item.device.stale).length;
  const staleCount = enrichedDevices.length - activeCount;
  const fleetTodayTokens = enrichedDevices.reduce(
    (sum, item) => sum + (item.todayTokens ?? 0),
    0,
  );
  const fleetTodayCost = enrichedDevices.reduce((sum, item) => {
    const cost = item.todayPeriod?.costUsd;
    return typeof cost === 'number' && Number.isFinite(cost) ? sum + cost : sum;
  }, 0);
  const hasFleetCost = enrichedDevices.some(
    (item) => typeof item.todayPeriod?.costUsd === 'number' && Number.isFinite(item.todayPeriod.costUsd),
  );
  const fleetTodaySessions = enrichedDevices.reduce(
    (sum, item) => sum + item.todaySessionsCount,
    0,
  );

  return (
    <div className="space-y-3">
      {/* Compact Fleet Telemetry Overview */}
      <MotionSection
        stagger={1}
        className="glass-hero rounded-[16px] p-3.5 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="tm-icon-badge w-8 h-8 rounded-[10px] shrink-0" aria-hidden="true">
              <HardDrive className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[var(--tm-text-muted)] leading-none">
                采集设备节点
              </p>
              <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-bold font-display-tabular text-[var(--tm-number)] leading-none">
                  {devices.length}
                </span>
                <span className="text-xs text-[var(--tm-text-secondary)]">台设备</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <Badge tone="success" size="xs">
              <StatusBeacon tone="success" size="sm" pulse={activeCount > 0} />
              <span>在线 {activeCount}</span>
            </Badge>
            {staleCount > 0 && (
              <Badge tone="warning" size="xs">
                <StatusBeacon tone="warning" size="sm" />
                <span>过期 {staleCount}</span>
              </Badge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-[12px] glass-inset tabular-nums">
          <div className="rounded-[9px] px-2.5 py-1.5 min-w-0">
            <div className="text-[11px] text-[var(--tm-text-muted)] truncate">今日合计</div>
            <div className="text-sm font-bold font-display-tabular text-[var(--tm-number)] mt-0.5 truncate">
              {fleetTodayTokens > 0
                ? formatDetailTokens(fleetTodayTokens, true, false)
                : '0'}
            </div>
          </div>
          <div className="rounded-[9px] px-2.5 py-1.5 min-w-0">
            <div className="text-[11px] text-[var(--tm-text-muted)] truncate">今日费用</div>
            <div className="text-sm font-bold font-display-tabular text-[var(--tm-success-text)] mt-0.5 truncate">
              {hasFleetCost ? MonitorModel.money(fleetTodayCost) : '—'}
            </div>
          </div>
          <div className="rounded-[9px] px-2.5 py-1.5 min-w-0">
            <div className="text-[11px] text-[var(--tm-text-muted)] truncate">今日会话</div>
            <div className="text-sm font-bold font-display-tabular text-[var(--tm-accent-text)] mt-0.5 truncate">
              {fleetTodaySessions > 0 ? `${fleetTodaySessions} 条` : '—'}
            </div>
          </div>
        </div>
      </MotionSection>

      {enrichedDevices.map(
        (
          {
            device,
            todayPeriod,
            todayExpired,
            monthPeriod,
            todayTokens,
            todaySessionsCount,
          },
          idx,
        ) => {
          const sharePct =
            todayPeriod && devices.length > 1 && fleetTodayTokens > 0
              ? Math.min(100, ((todayTokens ?? 0) / fleetTodayTokens) * 100)
              : null;
          const osLabel = device.osName
            ? device.osVersion
              ? `${device.osName} ${device.osVersion}`
              : device.osName
            : device.platform || '';
          const metaParts = [
            osLabel,
            device.agentVersion ? `Agent v${device.agentVersion}` : '',
          ].filter(Boolean);

          return (
            <MotionSection
              key={device.deviceId}
              stagger={clampStagger(idx + 2)}
              className={`glass-panel rounded-[18px] p-4 sm:p-5 space-y-3 ${
                device.stale ? 'border-[var(--tm-warning-soft-border)]' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`size-11 rounded-[13px] border flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] ${
                    device.stale
                      ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
                      : 'tm-icon-badge'
                  }`}
                >
                  <DeviceIcon kind={device.deviceKind} className="size-[22px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-[15px] font-bold tracking-[-0.01em] text-[var(--tm-text-primary)] break-words min-w-0">
                      {device.hostname || device.deviceId}
                    </h3>
                  </div>
                  <span
                    data-selectable="true"
                    className="block text-xs font-mono-tabular text-[var(--tm-text-muted)] truncate mt-0.5"
                  >
                    {device.deviceId}
                  </span>
                </div>
                <CopyButton
                  text={device.deviceId}
                  ariaLabel={`复制设备 ID ${device.deviceId}`}
                  className="min-h-[40px]"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge tone={device.stale ? 'warning' : 'success'} size="xs">
                  <StatusBeacon
                    tone={device.stale ? 'warning' : 'success'}
                    size="sm"
                    pulse={!device.stale}
                  />
                  <span>{device.stale ? '上报过期' : '近期上报'}</span>
                </Badge>
                {todaySessionsCount > 0 && (
                  <Badge tone="accent" size="xs">
                    <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{todaySessionsCount} 条会话</span>
                  </Badge>
                )}
                {metaParts.length > 0 && (
                  <span className="text-xs text-[var(--tm-text-secondary)] break-words tabular-nums">
                    {metaParts.join(' · ')}
                  </span>
                )}
              </div>

              <div className="rounded-[13px] glass-inset p-3.5 space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--tm-text-muted)]">
                      今日 Tokens
                    </div>
                    <div className="text-xl font-bold text-[var(--tm-number)] font-display-tabular break-all mt-0.5 leading-tight">
                      {todayPeriod ? (
                        compactDetailTokens ? (
                          <button
                            type="button"
                            data-detail-token-toggle="true"
                            onClick={() => onToggleTransientExact?.()}
                            className="font-display-tabular underline decoration-dotted underline-offset-2"
                          >
                            {formatDetailTokens(
                              todayPeriod.totalTokens,
                              compactDetailTokens,
                              transientExactDetail,
                            )}
                          </button>
                        ) : (
                          formatDetailTokens(todayPeriod.totalTokens, false, false)
                        )
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--tm-text-muted)]">
                      今日费用 · USD
                    </div>
                    <div className="text-xl font-bold text-[var(--tm-success-text)] font-display-tabular break-all mt-0.5 leading-tight">
                      {todayPeriod ? MonitorModel.money(todayPeriod.costUsd) : '—'}
                    </div>
                  </div>
                </div>

                {!todayPeriod ? (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--tm-border-subtle)]">
                    <Badge tone="neutral" size="xs">
                      {todayExpired ? '周期已结束' : '暂无读数'}
                    </Badge>
                    <span className="text-[11px] text-[var(--tm-text-muted)]">未计入今日占比</span>
                  </div>
                ) : sharePct !== null ? (
                  <div className="space-y-1.5 pt-2 border-t border-[var(--tm-border-subtle)]">
                    <div className="flex items-center justify-between text-[11px] text-[var(--tm-text-muted)] tabular-nums">
                      <span>今日设备占比</span>
                      <span className="font-mono-tabular text-[var(--tm-text-primary)] font-semibold">
                        {sharePct >= 0.1 || sharePct === 0 ? `${sharePct.toFixed(1)}%` : '<0.1%'}
                      </span>
                    </div>
                    <ProgressMeter percent={sharePct} tone="sky" heightClass="h-[5px]" />
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between text-[11px] text-[var(--tm-text-muted)] tabular-nums flex-wrap gap-2">
                <span className="inline-flex items-center gap-1 min-w-0">
                  <Clock className="w-3 h-3 text-[var(--tm-text-subtle)] shrink-0" aria-hidden="true" />
                  <span>
                    采集 <span className="font-mono-tabular">{formatShortTime(device.updatedAt)}</span>
                    <span className="mx-1.5">·</span>
                    接收 <span className="font-mono-tabular">{formatShortTime(device.receivedAt)}</span>
                  </span>
                </span>
                {monthPeriod && (
                  <span className="text-[var(--tm-text-secondary)]">
                    本月{' '}
                    {compactDetailTokens ? (
                      <button
                        type="button"
                        data-detail-token-toggle="true"
                        onClick={() => onToggleTransientExact?.()}
                        className="font-mono-tabular font-semibold underline decoration-dotted underline-offset-2"
                      >
                        {formatDetailTokens(
                          monthPeriod.totalTokens,
                          compactDetailTokens,
                          transientExactDetail,
                        )}
                      </button>
                    ) : (
                      <span className="font-mono-tabular font-semibold text-[var(--tm-text-primary)]">
                        {formatDetailTokens(monthPeriod.totalTokens, false, false)}
                      </span>
                    )}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectDevice(device.deviceId)}
                data-device={device.deviceId}
                className="group tm-pressable w-full min-h-[44px] px-3.5 rounded-[12px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] flex items-center justify-between text-xs font-semibold text-[var(--tm-accent-text)]"
              >
                <span>查看此设备用量明细</span>
                <ArrowRight
                  className="w-4 h-4 text-[var(--tm-accent)] shrink-0 transition-transform duration-150 ease-[var(--tm-ease-spring)] group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </button>
            </MotionSection>
          );
        },
      )}
    </div>
  );
};
