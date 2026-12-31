import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Laptop, X } from 'lucide-react';
import { DeviceIcon, FleetIcon } from './DeviceIcon';
import { Badge, InlineAlert, SearchField, StatusBeacon } from './ui/Primitives';
import { MonitorModel } from '../model/monitorModel';
import type { MonitorStats, PageId, PeriodId } from '../types/monitor';
import { formatShortTime, PERIOD_LABELS } from '../utils/formatters';

interface DevicePickerDialogProps {
  open: boolean;
  stats: MonitorStats | null;
  selectedDeviceId: string;
  period: PeriodId;
  page: PageId;
  now: number;
  isSelectedDeviceRemoved: boolean;
  onSelectDevice: (deviceId: string) => void;
  onOpenDevicesPage: () => void;
  onClose: () => void;
}

const STAGGER_CLASSES = [
  'tm-stagger-1',
  'tm-stagger-2',
  'tm-stagger-3',
  'tm-stagger-4',
  'tm-stagger-5',
  'tm-stagger-6',
  'tm-stagger-7',
  'tm-stagger-8',
] as const;

export const DevicePickerDialog: React.FC<DevicePickerDialogProps> = ({
  open,
  stats,
  selectedDeviceId,
  period,
  page,
  now,
  isSelectedDeviceRemoved,
  onSelectDevice,
  onOpenDevicesPage,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open && el.isConnected) {
      el.showModal();
      // Move initial focus to sheet container so mobile showModal() does not highlight the X button.
      sheetRef.current?.focus({ preventScroll: true });
    }
    if (!open && el.open) el.close();
    if (!open) setSearch('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleBack = () => onClose();
    window.addEventListener('tm-close-device-picker', handleBack);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('tm-close-device-picker', handleBack);
    };
  }, [open, onClose]);

  const devices = stats?.devices || [];
  const activeCount = devices.filter((d) => !d.stale).length;

  const fleetSummary = useMemo(() => {
    if (!stats) return null;
    const sel = MonitorModel.select(stats, '', period, now);
    const providers = sel.providers || [];
    const collectedLimits = providers.filter((p) => MonitorModel.limitHasHistory(p)).length;
    return {
      periodData: sel.period,
      providersCount: providers.length,
      collectedLimits,
    };
  }, [stats, period, now]);

  const sortedDevices = useMemo(() => {
    if (!stats) return [];
    const kw = search.trim().toLocaleLowerCase();
    return devices
      .map((dev, index) => {
        const sel = MonitorModel.select(stats, dev.deviceId, period, now);
        const tokens = sel.period ? MonitorModel.count(sel.period.totalTokens) : null;
        const cost = sel.period ? MonitorModel.numeric(sel.period.costUsd) : null;
        const providers = sel.providers || [];
        const collectedLimits = providers.filter((p) => MonitorModel.limitHasHistory(p)).length;
        return {
          device: dev,
          tokens,
          cost,
          expired: sel.expired,
          providersCount: providers.length,
          collectedLimits,
          index,
        };
      })
      .filter(({ device }) => {
        if (!kw) return true;
        return [device.hostname, device.deviceId, device.osName, device.platform].some((field) =>
          String(field || '').toLocaleLowerCase().includes(kw),
        );
      })
      .sort((a, b) => {
        if (Boolean(a.device.stale) !== Boolean(b.device.stale)) {
          return Number(Boolean(a.device.stale)) - Number(Boolean(b.device.stale));
        }
        const tokDiff = (b.tokens ?? -1) - (a.tokens ?? -1);
        if (tokDiff !== 0) return tokDiff;
        return a.index - b.index;
      });
  }, [stats, devices, period, now, search]);

  const choose = (deviceId: string) => {
    onSelectDevice(deviceId);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      id="device-picker-dialog"
      aria-labelledby="device-picker-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="tm-dialog device-picker-sheet mt-auto mb-0 mx-auto w-full max-w-[460px] sm:my-auto sm:w-[calc(100%-2rem)] sm:max-w-[440px] max-h-[84dvh] rounded-t-[22px] sm:rounded-[18px] p-0 overflow-hidden overscroll-contain"
    >
      <div ref={sheetRef} tabIndex={-1} className="flex flex-col max-h-[84dvh] focus:outline-none">
        {/* Refined Sticky Bottom-Sheet Header */}
        <div className="shrink-0 border-b border-[var(--tm-border-default)] bg-[var(--tm-bg-dialog-header)]">
          {/* Mobile bottom-sheet grabber pill */}
          <div
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-[var(--tm-border-strong)] mx-auto mt-2.5 sm:hidden"
          />
          <div className="px-4 sm:px-5 pt-3 pb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span aria-hidden="true" className="tm-icon-badge w-9 h-9 rounded-[11px] shrink-0">
                <Laptop className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2
                  id="device-picker-title"
                  className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--tm-text-primary)] leading-snug"
                >
                  选择统计设备
                </h2>
                <p className="inline-flex items-center gap-1.5 text-xs text-[var(--tm-text-muted)] mt-0.5 tabular-nums">
                  <StatusBeacon
                    tone={activeCount > 0 ? 'success' : 'muted'}
                    pulse={activeCount > 0 && open}
                    size="sm"
                  />
                  <span>
                    共 {devices.length} 台设备 · {activeCount} 台近期上报
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="关闭设备选择"
              onClick={onClose}
              className="tm-pressable min-h-[44px] min-w-[44px] -mr-1.5 rounded-full flex items-center justify-center text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search when many devices */}
        {(devices.length > 4 || search !== '') && (
          <div className="px-4 pt-3 shrink-0">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="搜索设备名称、ID 或系统…"
              ariaLabel="搜索设备名称、ID 或系统"
              clearAriaLabel="清除设备搜索"
              inputProps={{ 'data-device-search': 'true' }}
            />
          </div>
        )}

        {/* Body */}
        <div
          key={open ? 'picker-open' : 'picker-closed'}
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-2.5"
        >
          {isSelectedDeviceRemoved && (
            <InlineAlert
              tone="amber"
              action={
                <button
                  type="button"
                  onClick={() => choose('')}
                  className="tm-pressable min-h-[40px] px-3 rounded-[9px] bg-[var(--tm-warning-soft-bg)] border border-[var(--tm-warning-soft-border)] text-xs font-semibold text-[var(--tm-warning-text)] shrink-0 whitespace-nowrap"
                >
                  切回全部
                </button>
              }
            >
              <span className="break-words">
                当前所选设备 <span className="font-mono-tabular">{selectedDeviceId}</span> 已从 Hub 移除
              </span>
            </InlineAlert>
          )}

          {/* All Devices summary option */}
          {!search.trim() && (
            <button
              type="button"
              data-device-option=""
              aria-pressed={selectedDeviceId === ''}
              onClick={() => choose('')}
              className={`tm-enter-up tm-stagger-1 tm-pressable w-full text-left rounded-[14px] p-3.5 border ${
                selectedDeviceId === ''
                  ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] ring-1 ring-[var(--tm-border-accent)] shadow-[var(--tm-shadow-panel)]'
                  : 'bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-[10px] border flex items-center justify-center shrink-0 transition-colors ${
                      selectedDeviceId === ''
                        ? 'bg-[var(--tm-bg-surface)]/80 border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] shadow-[var(--tm-shadow-panel)]'
                        : 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)]'
                    }`}
                  >
                    <FleetIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--tm-text-primary)] flex items-center gap-2 flex-wrap">
                      <span>全部设备</span>
                      <Badge tone={selectedDeviceId === '' ? 'accent' : 'neutral'} size="xs">
                        {devices.length} 台汇总
                      </Badge>
                    </div>
                    <p className="text-[11.5px] text-[var(--tm-text-muted)] mt-0.5 tabular-nums">
                      {page === 'limits'
                        ? fleetSummary
                          ? `共 ${fleetSummary.providersCount} 个账户 · ${fleetSummary.collectedLimits} 项有采集`
                          : '汇总所有来源设备额度'
                        : fleetSummary?.periodData
                          ? `${PERIOD_LABELS[period]} ${MonitorModel.compact(fleetSummary.periodData.totalTokens)} · ${MonitorModel.money(fleetSummary.periodData.costUsd)}`
                          : `${PERIOD_LABELS[period]}暂无汇总数据`}
                    </p>
                  </div>
                </div>
                {selectedDeviceId === '' && (
                  <span className="tm-pop-in w-5 h-5 rounded-full bg-[var(--tm-accent)] text-[var(--tm-text-inverse)] shadow-[var(--tm-shadow-panel)] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  </span>
                )}
              </div>
            </button>
          )}

          {/* Individual devices with staggered entrance */}
          {sortedDevices.length > 0 ? (
            <div className="space-y-2">
              {sortedDevices.map(
                (
                  {
                    device: dev,
                    tokens,
                    cost,
                    expired,
                    providersCount,
                    collectedLimits,
                  },
                  rowIdx,
                ) => {
                  const isSelected = selectedDeviceId === dev.deviceId;
                  const meta = [
                    dev.osName || dev.platform,
                    dev.agentVersion ? `v${dev.agentVersion}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const staggerClass = STAGGER_CLASSES[Math.min(rowIdx + 1, STAGGER_CLASSES.length - 1)];

                  return (
                    <button
                      key={dev.deviceId}
                      type="button"
                      data-device-option={dev.deviceId}
                      aria-pressed={isSelected}
                      onClick={() => choose(dev.deviceId)}
                      className={`tm-enter-up ${staggerClass} tm-pressable w-full text-left rounded-[14px] p-3.5 border ${
                        isSelected
                          ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] ring-1 ring-[var(--tm-border-accent)] shadow-[var(--tm-shadow-panel)]'
                          : 'bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className={`w-9 h-9 rounded-[10px] border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                              isSelected
                                ? 'bg-[var(--tm-bg-surface)]/80 border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] shadow-[var(--tm-shadow-panel)]'
                                : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-subtle)] text-[var(--tm-accent-text)]'
                            }`}
                          >
                            <DeviceIcon kind={dev.deviceKind} className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-sm font-semibold text-[var(--tm-text-primary)] truncate">
                                {dev.hostname || dev.deviceId}
                              </span>
                            </div>
                            <p className="text-[11.5px] text-[var(--tm-text-muted)] truncate mt-0.5">
                              <span className="font-mono-tabular">{dev.deviceId}</span>
                              {meta ? ` · ${meta}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge tone={dev.stale ? 'warning' : 'success'} size="xs">
                            <StatusBeacon
                              tone={dev.stale ? 'warning' : 'success'}
                              pulse={!dev.stale && open}
                              size="sm"
                            />
                            <span>{dev.stale ? '过期' : '在线'}</span>
                          </Badge>
                          {isSelected && (
                            <span className="tm-pop-in w-5 h-5 rounded-full bg-[var(--tm-accent)] text-[var(--tm-text-inverse)] shadow-[var(--tm-shadow-panel)] flex items-center justify-center">
                              <Check className="w-3 h-3" strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="tm-feathered-divider my-2.5" aria-hidden="true" />

                      <div className="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
                        <span className="text-[var(--tm-text-secondary)]">
                          {page === 'limits' ? (
                            providersCount > 0 ? (
                              <>
                                额度账户 {providersCount}
                                <span className="text-[var(--tm-text-muted)]"> · 已采集 {collectedLimits}</span>
                              </>
                            ) : (
                              <span className="text-[var(--tm-text-muted)]">暂无额度上报</span>
                            )
                          ) : tokens !== null ? (
                            <>
                              {PERIOD_LABELS[period]}{' '}
                              <strong className="font-mono-tabular text-[var(--tm-text-primary)]">
                                {MonitorModel.compact(tokens)}
                              </strong>
                              {cost !== null && (
                                <span className="font-mono-tabular text-[var(--tm-success-text)] ml-2">
                                  {MonitorModel.money(cost)}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-[var(--tm-text-muted)]">
                              {expired ? '周期已结束' : '暂无读数'}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] shrink-0">
                          {formatShortTime(dev.updatedAt)}
                        </span>
                      </div>
                    </button>
                  );
                },
              )}
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--tm-text-muted)] py-6">
              {search.trim() ? '没有匹配的设备' : '暂无已上报的采集设备'}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--tm-border-default)] bg-[var(--tm-bg-inset)] shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDevicesPage();
            }}
            className="tm-pressable w-full min-h-[44px] rounded-[11px] bg-[var(--tm-bg-surface)] hover:bg-[var(--tm-bg-surface-elevated)] border border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] shadow-[var(--tm-shadow-panel)] text-xs font-semibold text-[var(--tm-accent-text)] flex items-center justify-center gap-1.5"
          >
            <span>查看全部设备详细状态</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </dialog>
  );
};
