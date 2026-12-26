import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  Laptop,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildAgQuotaCells,
  buildAgQuotaGroups,
  formatAgCompactTimestamp,
  formatAgDeviceLabels,
  formatAgSlotLabel,
  inferAgCapabilityPills,
  isAgAccountAbnormal,
  scoreAgAccountBySort,
  selectVisibleAgManagerAccounts,
  summarizeAgDevice,
} from '../agManagerState.js';
import type {
  AgManagerAccountSummary,
  AgManagerCapabilityPill,
  AgManagerDeviceSnapshot,
  AgManagerQuotaCell,
  AgManagerState,
} from '../types/monitor';
import { copyTextToClipboard, formatShortTime } from '../utils/formatters';
import {
  AnimatedCollapse,
  Badge,
  EmptyState,
  InlineAlert,
  MotionSection,
  ProgressMeter,
  SearchField,
  StatusBeacon,
  type BadgeTone,
  type MotionStagger,
} from './ui/Primitives';

interface AntigravityManagerViewProps {
  state: AgManagerState;
  connected: boolean;
  now?: number;
  onRefreshSnapshot: () => void;
  onFilterChange: (patch: {
    deviceId?: string;
    tierFilter?: 'all' | 'ULTRA' | 'PRO' | 'PLUS' | 'ENTERPRISE' | 'FREE';
    statusFilter?: 'all' | 'available' | 'abnormal';
    searchQuery?: string;
  }) => void;
}

type AgAccountSortId = 'default' | 'quota' | 'gemini5h' | 'geminiWeekly' | 'claude5h' | 'claudeWeekly';

const CAPABILITY_BADGE_TONES: Record<AgManagerCapabilityPill['tone'], BadgeTone> = {
  violet: 'violet',
  amber: 'warning',
  emerald: 'success',
};

function clampStagger(index: number): MotionStagger {
  return Math.min(8, Math.max(1, index)) as MotionStagger;
}

function quotaPercentTextClass(pct: number): string {
  if (pct <= 15) return 'text-[var(--tm-danger-text)]';
  if (pct <= 50) return 'text-[var(--tm-warning-text)]';
  return 'text-[var(--tm-success-text)]';
}

function quotaMeterTone(pct: number): 'danger' | 'amber' | 'emerald' {
  if (pct <= 15) return 'danger';
  if (pct <= 50) return 'amber';
  return 'emerald';
}

function quotaResetToneClass(tone: AgManagerQuotaCell['resetTone']): string {
  if (tone === '5h') return 'text-[var(--tm-warning-text)]';
  if (tone === 'weekly') return 'text-[var(--tm-accent-text)]';
  return 'text-[var(--tm-text-muted)]';
}

function quotaCellLabel(cell: AgManagerQuotaCell): string {
  if (cell.title) return cell.title;
  if (cell.id === 'gemini-5h' || (cell.family === 'gemini' && cell.resetTone === '5h')) {
    return 'Gemini · 5h';
  }
  if (cell.id === 'claude-5h' || (cell.family === 'claude' && cell.resetTone === '5h')) {
    return 'Claude · 5h';
  }
  if (cell.id === 'gemini-weekly' || (cell.family === 'gemini' && cell.resetTone === 'weekly')) {
    return 'Gemini · 周';
  }
  if (cell.id === 'claude-weekly' || (cell.family === 'claude' && cell.resetTone === 'weekly')) {
    return 'Claude · 周';
  }
  return '配额';
}

function formatCompactModelCountdown(resetIso: string, nowMs: number): string {
  if (!resetIso) return '';
  const targetMs = Date.parse(resetIso);
  if (!Number.isFinite(targetMs)) return '';
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec === 0) return '已就绪';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function QuotaFamilyIcon({ family }: { family: AgManagerQuotaCell['family'] }) {
  if (family === 'gemini') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="w-3 h-3 text-[var(--tm-accent)] shrink-0"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4Z" />
      </svg>
    );
  }
  if (family === 'claude') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="w-3 h-3 text-[var(--tm-warning)] shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M12 3v18" />
        <path d="M4.5 7.5l15 9" />
        <path d="M19.5 7.5l-15 9" />
      </svg>
    );
  }
  return <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[var(--tm-text-muted)] shrink-0" />;
}

function AgDevicePickerDialog({
  open,
  devices,
  deviceLabels,
  activeDeviceId,
  onSelectDevice,
  onClose,
}: {
  open: boolean;
  devices: AgManagerDeviceSnapshot[];
  deviceLabels: Record<string, string>;
  activeDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [search, setSearch] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open && el.isConnected) {
      el.showModal();
      sheetRef.current?.focus({ preventScroll: true });
    }
    if (!open && el.open) el.close();
    if (!open) setSearch('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleBack = () => onCloseRef.current();
    window.addEventListener('tm-close-ag-device-picker', handleBack);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('tm-close-ag-device-picker', handleBack);
    };
  }, [open]);

  const filteredDevices = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return devices
      .map((dev) => ({
        dev,
        label: deviceLabels[dev.deviceId] || dev.hostname || dev.deviceId,
        summary: summarizeAgDevice(dev),
      }))
      .filter(({ dev, label }) => {
        if (!kw) return true;
        return [label, dev.hostname, dev.deviceId].some((field) =>
          String(field || '').toLowerCase().includes(kw),
        );
      });
  }, [devices, deviceLabels, search]);

  const choose = (deviceId: string) => {
    onSelectDevice(deviceId);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      id="ag-device-picker-dialog"
      aria-labelledby="ag-device-picker-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="tm-dialog device-picker-sheet mt-auto mb-0 mx-auto w-full max-w-[460px] sm:my-auto sm:w-[calc(100%-2rem)] sm:max-w-[440px] max-h-[84dvh] rounded-t-[18px] sm:rounded-[16px] p-0 overflow-hidden overscroll-contain"
    >
      <div ref={sheetRef} tabIndex={-1} className="flex flex-col max-h-[84dvh] focus:outline-none">
        <div className="shrink-0 border-b border-[var(--tm-border-default)] bg-[var(--tm-bg-dialog-header)]">
          <div
            aria-hidden="true"
            className="w-9 h-1 rounded-full bg-[var(--tm-border-strong)] mx-auto mt-2.5 sm:hidden"
          />
          <div className="px-5 pt-3 pb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
                <h2 id="ag-device-picker-title" className="text-base font-bold text-[var(--tm-text-primary)]">
                  选择 AG 同步主机
                </h2>
              </div>
              <p className="text-xs text-[var(--tm-text-muted)] mt-0.5 tabular-nums">
                共 {devices.length} 台主机上报账号池快照
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭主机选择"
              onClick={onClose}
              className="tm-pressable min-h-[44px] min-w-[44px] -mr-2 -mt-1.5 rounded-full flex items-center justify-center text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {(devices.length > 4 || search !== '') && (
          <div className="px-4 pt-3 shrink-0">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="搜索主机名称或设备 ID…"
              ariaLabel="搜索 AG 同步主机"
              clearAriaLabel="清除主机搜索"
            />
          </div>
        )}

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-2.5">
          {filteredDevices.length > 0 ? (
            filteredDevices.map(({ dev, label, summary }) => {
              const isSelected = dev.deviceId === activeDeviceId;
              const updatedText = dev.updatedAt ? formatShortTime(Date.parse(dev.updatedAt)) : '';
              return (
                <button
                  key={dev.deviceId}
                  type="button"
                  data-agm-picker-device={dev.deviceId}
                  aria-pressed={isSelected}
                  onClick={() => choose(dev.deviceId)}
                  className={`tm-pressable w-full text-left rounded-[12px] p-3.5 border ${
                    isSelected
                      ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-border-accent)] shadow-[var(--tm-shadow-panel)]'
                      : 'bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border-[var(--tm-border-default)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="tm-icon-badge w-9 h-9 rounded-[10px] shrink-0 mt-0.5">
                        <Server className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-semibold text-[var(--tm-text-primary)] truncate">
                            {label}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--tm-text-muted)] truncate mt-0.5">
                          <span className="font-mono-tabular">{dev.deviceId}</span>
                          {' · '}
                          {dev.settings.autoRefresh
                            ? `自动 ${dev.settings.refreshIntervalMinutes}m`
                            : '手动'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge tone="neutral" size="xs">
                        可用 {summary.available}/{summary.total}
                      </Badge>
                      {isSelected && (
                        <span className="tm-pop-in w-5 h-5 rounded-full bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] flex items-center justify-center text-[var(--tm-accent-text)]">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-[var(--tm-border-subtle)] flex items-center justify-between gap-2 text-[11px] tabular-nums flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {summary.ultra > 0 && (
                        <Badge tone="violet" size="xs">
                          Ultra {summary.ultra}
                        </Badge>
                      )}
                      {summary.pro > 0 && (
                        <Badge tone="info" size="xs">
                          Pro {summary.pro}
                        </Badge>
                      )}
                      {summary.free > 0 && (
                        <Badge tone="neutral" size="xs">
                          Free {summary.free}
                        </Badge>
                      )}
                      {summary.abnormal > 0 && (
                        <Badge tone="warning" size="xs">
                          异常 {summary.abnormal}
                        </Badge>
                      )}
                    </div>
                    {updatedText && (
                      <span className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] shrink-0">
                        {updatedText}
                      </span>
                    )}
                  </div>

                  {summary.activeSlots.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 flex-wrap text-[11px]">
                      {summary.activeSlots.map((item) => (
                        <span
                          key={item.slot}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] max-w-full"
                        >
                          <span className="font-semibold shrink-0">{item.label}</span>
                          <span className="text-[var(--tm-text-secondary)] truncate max-w-[160px]">
                            {item.email}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })
          ) : (
            <p className="text-center text-xs text-[var(--tm-text-muted)] py-5">没有匹配的同步主机</p>
          )}
        </div>
      </div>
    </dialog>
  );
}

function AccountCard({
  account,
  activeClients,
  nowMs,
  hideClaudeGpt,
  stagger,
}: {
  account: AgManagerAccountSummary;
  activeClients: string[];
  nowMs: number;
  hideClaudeGpt: boolean;
  stagger: MotionStagger;
}) {
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyEmail = useCallback(async () => {
    const target = account.email || account.id;
    let ok = false;
    try {
      ok = await copyTextToClipboard(target);
    } catch {
      ok = false;
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    setCopyState(ok ? 'copied' : 'failed');
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      copyTimerRef.current = null;
    }, 1600);
  }, [account.email, account.id]);

  const isActive = activeClients.length > 0;
  const abnormal = isAgAccountAbnormal(account);
  const models = useMemo(
    () =>
      (account.quota?.models || []).filter((m) => {
        const nl = String(m?.name || '').trim().toLowerCase();
        if (!nl || nl === 'gpt' || nl.startsWith('gpt-') || nl.startsWith('gpt_') || nl.startsWith('openai/')) {
          return false;
        }
        return !hideClaudeGpt || !nl.startsWith('claude');
      }),
    [account.quota?.models, hideClaudeGpt],
  );
  const quotaGroups = useMemo(
    () => buildAgQuotaGroups(account, nowMs, { hideClaudeGpt }),
    [account, hideClaudeGpt, nowMs],
  );
  const quotaCells = useMemo(
    () => (quotaGroups.length > 0 ? [] : buildAgQuotaCells(account, nowMs, { hideClaudeGpt })),
    [account, hideClaudeGpt, quotaGroups.length, nowMs],
  );
  const capabilityPills = useMemo(() => inferAgCapabilityPills(account), [account]);
  const slotLabels = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const slot of activeClients) {
      const label = formatAgSlotLabel(slot);
      if (label && !seen.has(label)) {
        seen.add(label);
        list.push(label);
      }
    }
    return list;
  }, [activeClients]);

  const timestampText = formatAgCompactTimestamp(account.quota?.lastUpdated || account.lastUsedAt);

  const abnormalPill: { label: string; tone: BadgeTone } | null = account.banned
    ? { label: '已封禁', tone: 'danger' }
    : account.validationBlocked
      ? { label: '待验证', tone: 'warning' }
      : account.disabled
        ? { label: '已停用', tone: 'warning' }
        : account.quota?.isForbidden
          ? { label: '403', tone: 'warning' }
          : null;

  const tier = (account.subscriptionTier || 'FREE').toUpperCase();
  const tierBadge: { label: string; tone: BadgeTone } =
    tier === 'ULTRA'
      ? { label: '◆ ULTRA', tone: 'violet' }
      : tier === 'PRO'
        ? { label: '◆ PRO', tone: 'info' }
        : tier === 'PLUS'
          ? { label: '◆ PLUS', tone: 'success' }
          : tier === 'ENTERPRISE'
            ? { label: '◆ ENT', tone: 'warning' }
            : { label: tier || 'FREE', tone: 'neutral' };

  const errorNote =
    account.validationBlocked && account.validationMessage
      ? account.validationMessage
      : account.disabled && account.disabledReason
        ? account.disabledReason
        : account.quota?.isForbidden && account.quota.forbiddenReason
          ? account.quota.forbiddenReason
          : '';

  const cardSurfaceClass = isActive
    ? 'glass-panel border-[var(--tm-border-accent)] ring-1 ring-[var(--tm-accent-soft-border)] shadow-[var(--tm-shadow-panel-hover)]'
    : `glass-panel${abnormal ? ' border-[var(--tm-danger-soft-border)]' : ''}`;

  const beaconTone = abnormal ? 'danger' : isActive ? 'accent' : 'success';

  return (
    <MotionSection
      as="article"
      stagger={stagger}
      data-agm-account={account.id}
      data-agm-active={isActive ? 'true' : undefined}
      className={`relative rounded-[16px] border p-3.5 flex flex-col gap-2.5 transition-colors ${cardSurfaceClass}`}
    >
      {/* Header: live health beacon + truncated email + touch-friendly copy button */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <StatusBeacon tone={beaconTone} size="sm" pulse={isActive && !abnormal} />
          <div className="min-w-0 flex-1">
            <span
              data-selectable="true"
              title={
                account.name && account.name !== account.email
                  ? `${account.name} (${account.email})`
                  : account.email
              }
              className={`block text-[13.5px] font-bold leading-tight truncate ${
                isActive ? 'text-[var(--tm-accent-text)]' : 'text-[var(--tm-text-primary)]'
              }`}
            >
              {account.email}
            </span>
            {account.name && account.name !== account.email && (
              <span className="block text-[11px] text-[var(--tm-text-muted)] truncate mt-0.5">
                {account.name}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyEmail}
          aria-label={copyState === 'copied' ? `已复制 ${account.email}` : `复制邮箱 ${account.email}`}
          className={`tm-pressable shrink-0 inline-flex items-center justify-center gap-1 min-w-[40px] min-h-[40px] px-2.5 rounded-[10px] border text-[11px] font-semibold ${
            copyState === 'copied'
              ? 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)]'
              : copyState === 'failed'
                ? 'bg-[var(--tm-danger-soft-bg)] border-[var(--tm-danger-soft-border)] text-[var(--tm-danger-text)]'
                : 'border-[var(--tm-border-default)] bg-[var(--tm-bg-control)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)]'
          }`}
        >
          {copyState === 'copied' ? (
            <span className="tm-pop-in inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>已复制</span>
            </span>
          ) : copyState === 'failed' ? (
            <span>复制失败</span>
          ) : (
            <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Primary status/slot badges + timestamp */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
          {slotLabels.map((label) => (
            <Badge key={label} tone="accent" size="xs">
              {label}
            </Badge>
          ))}
          {abnormalPill && (
            <Badge tone={abnormalPill.tone} size="xs">
              {abnormalPill.label}
            </Badge>
          )}
          <Badge tone={tierBadge.tone} size="xs">
            {tierBadge.label}
          </Badge>
          {account.hasDeviceProfile && (
            <Badge tone="neutral" size="xs" className="text-[var(--tm-text-muted)] font-medium">
              独立指纹
            </Badge>
          )}
        </div>
        {timestampText && (
          <span className="shrink-0 text-[11px] text-[var(--tm-text-muted)] font-mono-tabular whitespace-nowrap">
            {timestampText}
          </span>
        )}
      </div>

      {/* Quiet secondary capability tags */}
      {capabilityPills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {capabilityPills.map((pill) => (
            <Badge
              key={pill.label}
              tone={CAPABILITY_BADGE_TONES[pill.tone]}
              size="xs"
              className="font-medium"
            >
              {pill.label}
            </Badge>
          ))}
        </div>
      )}

      {/* Compact inline error explanation when needed */}
      {errorNote && (
        <div
          role="status"
          className="text-[11px] leading-snug text-[var(--tm-danger-text)] bg-[var(--tm-danger-soft-bg)] border border-[var(--tm-danger-soft-border)] rounded-[10px] px-2.5 py-1.5 break-words"
        >
          {errorNote}
        </div>
      )}

      {/* Grouped quota pools or compact models-only fallback grid */}
      {quotaGroups.length > 0 ? (
        <div className="flex flex-col gap-2.5 pt-2 border-t border-[var(--tm-border-subtle)]">
          {quotaGroups.map((group, gIdx) => (
            <React.Fragment key={group.id}>
              {gIdx > 0 && <div className="tm-feathered-divider" aria-hidden="true" />}
              <section
                data-agm-quota-group={group.id}
                className="flex flex-col gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="inline-flex items-center gap-1.5 min-w-0 shrink-0">
                    <QuotaFamilyIcon family={group.family} />
                    <span className="text-[11.5px] font-semibold text-[var(--tm-text-primary)] whitespace-nowrap">
                      {group.title}
                    </span>
                  </div>
                  {group.modelsHint && (
                    <span
                      title={group.modelsHint}
                      className="text-[10px] text-[var(--tm-text-muted)] truncate min-w-0 text-right"
                    >
                      {group.modelsHint}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.cells.map((cell) => {
                    const pct = Math.max(0, Math.min(100, Math.round(cell.pct)));
                    const label = cell.periodLabel || quotaCellLabel(cell);
                    const isDisabled = cell.disabled === true;
                    const isSuperseded = cell.supersededBy5h === true;
                    const resetMuted = isDisabled || pct >= 100 || cell.resetText === '—';
                    const resetClass = resetMuted
                      ? 'text-[var(--tm-text-subtle)]'
                      : cell.resetText === '已就绪'
                        ? 'text-[var(--tm-success-text)]'
                        : pct <= 15
                          ? 'text-[var(--tm-danger-text)]'
                          : quotaResetToneClass(cell.resetTone);
                    return (
                      <div
                        key={cell.id}
                        aria-label={cell.ariaLabel}
                        data-agm-disabled={isDisabled ? 'true' : undefined}
                        data-agm-superseded={isSuperseded ? 'true' : undefined}
                        className={`rounded-[11px] px-2.5 py-2 flex flex-col gap-1.5 min-w-0 ${
                          isDisabled
                            ? 'border border-dashed border-[var(--tm-border-default)] bg-[var(--tm-bg-inset)]'
                            : 'glass-inset'
                        } ${cell.isFull ? 'col-span-2' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="text-[11px] font-medium text-[var(--tm-text-secondary)] truncate min-w-0">
                            {label}
                          </span>
                          {isDisabled ? (
                            <span className="text-[11px] font-medium text-[var(--tm-text-subtle)] whitespace-nowrap shrink-0">
                              已停用
                            </span>
                          ) : (
                            <span
                              className={`text-xs font-bold font-mono-tabular whitespace-nowrap shrink-0 ${quotaPercentTextClass(pct)}`}
                            >
                              {pct}%
                            </span>
                          )}
                        </div>
                        {!isDisabled && (
                          <ProgressMeter
                            percent={pct}
                            tone={quotaMeterTone(pct)}
                            heightClass="h-[5px]"
                            ariaLabel={cell.ariaLabel || label}
                          />
                        )}
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums whitespace-nowrap shrink-0 ${resetClass}`}
                          >
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{cell.resetText}</span>
                          </span>
                          {isSuperseded && (
                            <Badge tone="warning" size="xs" className="text-[10px] px-1.5 py-0 truncate min-w-0">
                              受5h限制
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </React.Fragment>
          ))}
        </div>
      ) : quotaCells.length > 0 ? (
        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[var(--tm-border-subtle)]">
          {quotaCells.map((cell) => {
            const pct = Math.max(0, Math.min(100, Math.round(cell.pct)));
            const label = quotaCellLabel(cell);
            const resetMuted = pct >= 100 || cell.resetText === '—';
            return (
              <div
                key={cell.id}
                aria-label={cell.ariaLabel}
                className={`rounded-[11px] glass-inset px-2.5 py-2 flex flex-col gap-1.5 min-w-0 ${
                  cell.isFull ? 'col-span-2' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1 min-w-0 flex-1">
                    <QuotaFamilyIcon family={cell.family} />
                    <span className="text-[11px] font-medium text-[var(--tm-text-secondary)] truncate">
                      {label}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold font-mono-tabular whitespace-nowrap shrink-0 ${quotaPercentTextClass(pct)}`}
                  >
                    {pct}%
                  </span>
                </div>
                <ProgressMeter
                  percent={pct}
                  tone={quotaMeterTone(pct)}
                  heightClass="h-[5px]"
                  ariaLabel={cell.ariaLabel || label}
                />
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums whitespace-nowrap ${
                      resetMuted
                        ? 'text-[var(--tm-text-subtle)]'
                        : cell.resetText === '已就绪'
                          ? 'text-[var(--tm-success-text)]'
                          : pct <= 15
                            ? 'text-[var(--tm-danger-text)]'
                            : quotaResetToneClass(cell.resetTone)
                    }`}
                  >
                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{cell.resetText}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-[var(--tm-text-muted)] py-0.5">暂无模型额度快照</p>
      )}

      {/* Smoothly animated full per-model quota list */}
      {models.length > 0 && (
        <AnimatedCollapse open={expanded}>
          <div className="rounded-[11px] glass-inset px-2.5 py-2 space-y-2 max-h-52 overflow-y-auto">
            {models.map((model) => {
              const pct = Math.max(0, Math.min(100, Math.round(model.percentage)));
              const reset = formatCompactModelCountdown(model.resetTime, nowMs);
              return (
                <div key={model.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] leading-snug">
                    <span className="text-[var(--tm-text-primary)] truncate min-w-0 flex-1">
                      {model.displayName || model.name}
                    </span>
                    <span className="inline-flex items-center gap-1.5 shrink-0 tabular-nums whitespace-nowrap">
                      {reset && <span className="text-[var(--tm-text-muted)]">{reset}</span>}
                      <span className={`font-semibold font-mono-tabular ${quotaPercentTextClass(pct)}`}>
                        {pct}%
                      </span>
                    </span>
                  </div>
                  <ProgressMeter percent={pct} tone={quotaMeterTone(pct)} heightClass="h-1" />
                </div>
              );
            })}
          </div>
        </AnimatedCollapse>
      )}

      {/* Read-only footer action bar */}
      {models.length > 0 && (
        <div className="mt-auto pt-0.5">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="tm-pressable w-full min-h-[42px] px-3 rounded-[10px] border border-[var(--tm-border-default)] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] text-xs font-semibold text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] inline-flex items-center justify-center gap-1.5"
          >
            <span>{expanded ? `收起模型 (${models.length})` : `展开模型 (${models.length})`}</span>
            <ChevronDown
              aria-hidden="true"
              className={`w-3.5 h-3.5 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                expanded ? 'rotate-180 text-[var(--tm-accent-text)]' : ''
              }`}
            />
          </button>
        </div>
      )}
    </MotionSection>
  );
}

export const AntigravityManagerView: React.FC<AntigravityManagerViewProps> = ({
  state,
  connected,
  now,
  onRefreshSnapshot,
  onFilterChange,
}) => {
  const [sortBy, setSortBy] = useState<AgAccountSortId>('default');
  const [hideClaudeGpt, setHideClaudeGpt] = useState<boolean>(() => {
    try {
      return window.localStorage?.getItem('tm_agm_hide_claude_gpt') === '1';
    } catch {
      return false;
    }
  });
  const toggleHideClaudeGpt = useCallback(() => {
    setHideClaudeGpt((prev) => {
      const next = !prev;
      try {
        window.localStorage?.setItem('tm_agm_hide_claude_gpt', next ? '1' : '0');
      } catch {}
      return next;
    });
  }, []);
  const [devicePickerOpen, setDevicePickerOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [filterCanFadeRight, setFilterCanFadeRight] = useState(false);
  const [slotCanFadeRight, setSlotCanFadeRight] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const railRef = useRef<HTMLDivElement>(null);
  const filterStripRef = useRef<HTMLDivElement>(null);
  const slotStripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (now !== undefined) return;
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [now]);

  const effectiveNow = now ?? clock;

  const { activeDevice, visibleAccounts, counts, activeByAccountKey } = useMemo(
    () => selectVisibleAgManagerAccounts(state),
    [state],
  );

  const deviceLabels = useMemo(
    () => formatAgDeviceLabels(state.devices),
    [state.devices],
  );

  const deviceSummaries = useMemo(() => {
    const map: Record<string, ReturnType<typeof summarizeAgDevice>> = {};
    for (const dev of state.devices) {
      map[dev.deviceId] = summarizeAgDevice(dev);
    }
    return map;
  }, [state.devices]);

  const activeDeviceSummary = useMemo(
    () =>
      activeDevice
        ? deviceSummaries[activeDevice.deviceId] || summarizeAgDevice(activeDevice)
        : null,
    [activeDevice, deviceSummaries],
  );

  const sortedAccounts = useMemo(() => {
    if (sortBy === 'default') return visibleAccounts;
    const scoreMap = new Map<string, number>();
    for (const account of visibleAccounts) {
      scoreMap.set(account.id, scoreAgAccountBySort(account, sortBy));
    }
    return [...visibleAccounts].sort(
      (a, b) => (scoreMap.get(b.id) ?? -1) - (scoreMap.get(a.id) ?? -1),
    );
  }, [visibleAccounts, sortBy]);

  const updateRailScrollState = useCallback(() => {
    const rail = railRef.current;
    if (!rail) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
    setCanScrollLeft(rail.scrollLeft > 4);
    setCanScrollRight(maxScroll - rail.scrollLeft > 4);
  }, []);

  const updateFilterStripFade = useCallback(() => {
    const el = filterStripRef.current;
    if (!el) {
      setFilterCanFadeRight(false);
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    setFilterCanFadeRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  const updateSlotStripFade = useCallback(() => {
    const el = slotStripRef.current;
    if (!el) {
      setSlotCanFadeRight(false);
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    setSlotCanFadeRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    updateRailScrollState();
    updateFilterStripFade();
    updateSlotStripFade();

    const activeId = activeDevice?.deviceId;
    if (rail && activeId) {
      const btn = Array.from(rail.querySelectorAll<HTMLButtonElement>('button[data-agm-device]')).find(
        (el) => el.dataset.agmDevice === activeId,
      );
      if (btn) {
        const btnRect = btn.getBoundingClientRect();
        const railRect = rail.getBoundingClientRect();
        if (railRect.width > 0) {
          const targetLeft = Math.max(
            0,
            rail.scrollLeft + (btnRect.left - railRect.left) - (railRect.width - btnRect.width) / 2,
          );
          const reducedMotion =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
          if (typeof rail.scrollTo === 'function') {
            rail.scrollTo({ left: targetLeft, behavior: reducedMotion ? 'auto' : 'smooth' });
          } else {
            rail.scrollLeft = targetLeft;
          }
        }
      }
    }

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            updateRailScrollState();
            updateFilterStripFade();
            updateSlotStripFade();
          })
        : null;
    if (rail) observer?.observe(rail);
    if (filterStripRef.current) observer?.observe(filterStripRef.current);
    if (slotStripRef.current) observer?.observe(slotStripRef.current);
    window.addEventListener('resize', updateRailScrollState);
    window.addEventListener('resize', updateFilterStripFade);
    window.addEventListener('resize', updateSlotStripFade);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateRailScrollState);
      window.removeEventListener('resize', updateFilterStripFade);
      window.removeEventListener('resize', updateSlotStripFade);
    };
  }, [activeDevice?.deviceId, state.devices.length, activeDeviceSummary?.plus, activeDeviceSummary?.enterprise, activeDeviceSummary?.activeSlots.length, updateRailScrollState, updateFilterStripFade, updateSlotStripFade]);

  if (!connected) {
    return (
      <EmptyState
        icon={<Smartphone className="w-6 h-6" />}
        title="未连接 Hub"
        description="连接电脑端 Hub 后，可在此只读查看桌面端 Antigravity 账号池与各客户端当前切换状态。"
        compact
      />
    );
  }

  const updatedLabel = activeDevice?.updatedAt
    ? formatShortTime(Date.parse(activeDevice.updatedAt))
    : '';
  const hasActiveFilter = Boolean(
    state.searchQuery.trim() || state.statusFilter !== 'all' || state.tierFilter !== 'all',
  );
  const resetFilters = () =>
    onFilterChange({ searchQuery: '', statusFilter: 'all', tierFilter: 'all' });

  return (
    <div id="ag-manager-view" className="space-y-3">
      {/* Hero Summary & Bounded Multi-Host Switcher */}
      <MotionSection
        stagger={1}
        className="glass-hero rounded-[16px] p-3.5 space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="tm-icon-badge w-8 h-8 rounded-[10px] shrink-0 mt-0.5" aria-hidden="true">
              <Server className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-[15px] font-bold tracking-[-0.01em] text-[var(--tm-text-primary)] leading-tight">
                  Antigravity 账号池
                </h2>
                <Badge tone="neutral" size="xs" className="font-medium">
                  <Eye className="w-3 h-3 text-[var(--tm-accent-text)]" aria-hidden="true" />
                  <span>只读</span>
                </Badge>
              </div>
              <p className="text-[11px] text-[var(--tm-text-secondary)] mt-1 truncate">
                {activeDevice ? (
                  <>
                    {state.devices.length === 1 && (
                      <>主机 {deviceLabels[activeDevice.deviceId] || activeDevice.hostname} · </>
                    )}
                    {activeDevice.settings.autoRefresh
                      ? `自动刷新 ${activeDevice.settings.refreshIntervalMinutes}m`
                      : '自动刷新已关闭'}
                    {updatedLabel ? ` · 更新于 ${updatedLabel}` : ''}
                  </>
                ) : (
                  '尚未收到桌面端账号池快照'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            id="ag-manager-refresh"
            onClick={onRefreshSnapshot}
            disabled={state.loading}
            aria-label={state.loading ? '正在刷新账号池快照' : '刷新账号池快照'}
            className="tm-pressable min-h-[40px] px-3 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] hover:border-[var(--tm-border-accent)] text-xs font-semibold text-[var(--tm-accent-text)] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${state.loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{state.loading ? '读取中…' : '刷新'}</span>
          </button>
        </div>

        {/* Bounded horizontally-scrollable host pill rail + quick picker trigger */}
        {state.devices.length > 1 && (
          <div className="space-y-1.5 pt-2 border-t border-[var(--tm-border-subtle)] min-w-0">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[var(--tm-text-secondary)] font-medium">
                <Server className="w-3.5 h-3.5 text-[var(--tm-accent)] shrink-0" aria-hidden="true" />
                <span className="tabular-nums">同步主机 ({state.devices.length})</span>
              </span>
              {state.devices.length >= 3 && (
                <button
                  id="ag-manager-device-picker-trigger"
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={devicePickerOpen}
                  onClick={() => setDevicePickerOpen(true)}
                  className="tm-pressable min-h-[36px] px-3 rounded-full bg-[var(--tm-bg-control)] hover:bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-border-default)] hover:border-[var(--tm-accent-soft-border)] text-[11px] font-semibold text-[var(--tm-accent-text)] inline-flex items-center gap-1 shrink-0"
                >
                  <span>切换主机</span>
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              id="ag-manager-devices"
              ref={railRef}
              role="group"
              aria-label="选择主机"
              onScroll={updateRailScrollState}
              className={`relative flex w-full min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 ${
                canScrollLeft && canScrollRight
                  ? '[mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%-24px),transparent)]'
                  : canScrollLeft
                    ? '[mask-image:linear-gradient(to_right,transparent,black_24px)]'
                    : canScrollRight
                      ? 'tm-scroll-fade-right'
                      : ''
              }`}
            >
              {state.devices.map((dev) => {
                const isSelected = dev.deviceId === activeDevice?.deviceId;
                const summary = deviceSummaries[dev.deviceId];
                const label = deviceLabels[dev.deviceId] || dev.hostname || dev.deviceId;
                const beaconTone = isSelected
                  ? 'accent'
                  : summary && summary.abnormal > 0 && summary.available === 0
                    ? 'danger'
                    : summary && summary.abnormal > 0
                      ? 'warning'
                      : 'success';

                return (
                  <button
                    key={dev.deviceId}
                    type="button"
                    data-agm-device={dev.deviceId}
                    aria-pressed={isSelected}
                    onClick={() => onFilterChange({ deviceId: dev.deviceId })}
                    className={`tm-pressable shrink-0 min-h-[38px] max-w-[220px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                      isSelected
                        ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-border-accent)] text-[var(--tm-text-primary)]'
                        : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)]'
                    }`}
                  >
                    <StatusBeacon tone={beaconTone} size="sm" pulse={isSelected} />
                    <span className="truncate">{label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono-tabular shrink-0 ${
                        isSelected
                          ? 'bg-[var(--tm-accent-soft-bg)] text-[var(--tm-accent-text)]'
                          : 'bg-[var(--tm-bg-row)] text-[var(--tm-text-muted)]'
                      }`}
                    >
                      {summary?.total ?? dev.accounts.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Responsive Equalized KPI Telemetry Strip */}
        {activeDevice && activeDeviceSummary && (
          <div
            className={`grid ${(activeDeviceSummary.plus || 0) > 0 ? 'grid-cols-6' : 'grid-cols-5'} gap-1 p-1 rounded-[12px] glass-inset tabular-nums`}
          >
            <button
              type="button"
              aria-pressed={!hasActiveFilter}
              onClick={resetFilters}
              className={`tm-pressable min-h-[42px] rounded-[9px] py-1 px-1 text-center border flex flex-col items-center justify-center ${
                hasActiveFilter
                  ? 'border-transparent hover:bg-[var(--tm-bg-row-hover)] text-[var(--tm-text-secondary)]'
                  : 'bg-[var(--tm-selection-bg)] border-[var(--tm-selection-border)] shadow-[var(--tm-seg-indicator-shadow)] text-[var(--tm-selection-text)]'
              }`}
            >
              <div className="text-[15px] font-bold font-display-tabular leading-tight">{counts.total}</div>
              <div
                className={`text-[11px] font-medium leading-none mt-0.5 ${
                  hasActiveFilter ? 'text-[var(--tm-text-muted)]' : 'text-[var(--tm-text-secondary)]'
                }`}
              >
                总计
              </div>
            </button>
            <button
              type="button"
              aria-pressed={state.tierFilter === 'ULTRA'}
              onClick={() =>
                onFilterChange({ tierFilter: state.tierFilter === 'ULTRA' ? 'all' : 'ULTRA' })
              }
              className={`tm-pressable min-h-[42px] rounded-[9px] py-1 px-1 text-center border flex flex-col items-center justify-center ${
                state.tierFilter === 'ULTRA'
                  ? 'bg-[var(--tm-violet-soft-bg)] border-[var(--tm-violet-soft-border)]'
                  : 'border-transparent hover:bg-[var(--tm-bg-row-hover)]'
              }`}
            >
              <div className="text-[15px] font-bold font-display-tabular text-[var(--tm-violet-text)] leading-tight">
                {activeDeviceSummary.ultra}
              </div>
              <div className="text-[11px] text-[var(--tm-violet-text)] font-medium leading-none mt-0.5">
                Ultra
              </div>
            </button>
            <button
              type="button"
              aria-pressed={state.tierFilter === 'PRO'}
              onClick={() =>
                onFilterChange({ tierFilter: state.tierFilter === 'PRO' ? 'all' : 'PRO' })
              }
              className={`tm-pressable min-h-[42px] rounded-[9px] py-1 px-1 text-center border flex flex-col items-center justify-center ${
                state.tierFilter === 'PRO'
                  ? 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)]'
                  : 'border-transparent hover:bg-[var(--tm-bg-row-hover)]'
              }`}
            >
              <div className="text-[15px] font-bold font-display-tabular text-[var(--tm-info-text)] leading-tight">
                {activeDeviceSummary.pro}
              </div>
              <div className="text-[11px] text-[var(--tm-info-text)] font-medium leading-none mt-0.5">
                Pro
              </div>
            </button>
            {(activeDeviceSummary.plus || 0) > 0 && (
              <button
                type="button"
                aria-pressed={state.tierFilter === 'PLUS'}
                onClick={() =>
                  onFilterChange({ tierFilter: state.tierFilter === 'PLUS' ? 'all' : 'PLUS' })
                }
                className={`tm-pressable min-h-[42px] rounded-[9px] py-1 px-1 text-center border flex flex-col items-center justify-center ${
                  state.tierFilter === 'PLUS'
                    ? 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)]'
                    : 'border-transparent hover:bg-[var(--tm-bg-row-hover)]'
                }`}
              >
                <div className="text-[15px] font-bold font-display-tabular text-[var(--tm-success-text)] leading-tight">
                  {activeDeviceSummary.plus}
                </div>
                <div className="text-[11px] text-[var(--tm-success-text)] font-medium leading-none mt-0.5">
                  Plus
                </div>
              </button>
            )}
            <button
              type="button"
              aria-pressed={state.tierFilter === 'FREE'}
              onClick={() =>
                onFilterChange({ tierFilter: state.tierFilter === 'FREE' ? 'all' : 'FREE' })
              }
              className={`tm-pressable min-h-[42px] rounded-[9px] py-1 px-1 text-center border flex flex-col items-center justify-center ${
                state.tierFilter === 'FREE'
                  ? 'bg-[var(--tm-selection-bg)] border-[var(--tm-selection-border)] shadow-[var(--tm-seg-indicator-shadow)]'
                  : 'border-transparent hover:bg-[var(--tm-bg-row-hover)]'
              }`}
            >
              <div className="text-[15px] font-bold font-display-tabular text-[var(--tm-text-primary)] leading-tight">
                {activeDeviceSummary.free}
              </div>
              <div className="text-[11px] text-[var(--tm-text-muted)] font-medium leading-none mt-0.5">
                Free
              </div>
            </button>
            <button
              type="button"
              aria-pressed={state.statusFilter === 'abnormal'}
              onClick={() =>
                onFilterChange({
                  statusFilter: state.statusFilter === 'abnormal' ? 'all' : 'abnormal',
                })
              }
              className={`tm-pressable min-h-[42px] rounded-[9px] py-1 px-1 text-center border flex flex-col items-center justify-center ${
                state.statusFilter === 'abnormal'
                  ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)]'
                  : 'border-transparent hover:bg-[var(--tm-bg-row-hover)]'
              }`}
            >
              <div
                className={`text-[15px] font-bold font-display-tabular leading-tight ${
                  counts.abnormal > 0
                    ? 'text-[var(--tm-warning-text)]'
                    : 'text-[var(--tm-text-subtle)]'
                }`}
              >
                {counts.abnormal}
              </div>
              <div
                className={`text-[11px] font-medium leading-none mt-0.5 ${
                  counts.abnormal > 0
                    ? 'text-[var(--tm-warning-text)]'
                    : 'text-[var(--tm-text-subtle)]'
                }`}
              >
                异常
              </div>
            </button>
          </div>
        )}

        {/* Active client slots spotlight */}
        {activeDeviceSummary && activeDeviceSummary.activeSlots.length > 0 && (
          <div className="rounded-[11px] glass-inset px-2.5 py-2 flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--tm-text-muted)] shrink-0">
              <StatusBeacon tone="success" size="sm" pulse />
              <span>当前槽位</span>
            </span>
            <div
              ref={slotStripRef}
              onScroll={updateSlotStripFade}
              className={`flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar ${
                slotCanFadeRight ? 'pr-4 tm-scroll-fade-right' : ''
              }`}
            >
              {activeDeviceSummary.activeSlots.map((slot) => (
                <span
                  key={slot.slot}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[11px] whitespace-nowrap"
                >
                  <span className="font-semibold text-[var(--tm-accent-text)] shrink-0">
                    {slot.label}
                  </span>
                  <span className="text-[var(--tm-text-primary)] truncate max-w-[140px]">
                    {slot.email}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </MotionSection>

      {/* Search, Scroll-Fade Filter Chips & Sort Toolbar */}
      <MotionSection
        as="div"
        stagger={2}
        className="glass-panel rounded-[14px] p-2.5 space-y-2"
      >
        <SearchField
          id="ag-manager-search"
          ariaLabel="搜索 Antigravity 账号"
          placeholder="搜索邮箱、备注或模型…"
          value={state.searchQuery}
          onChange={(searchQuery) => onFilterChange({ searchQuery })}
        />

        <div
          ref={filterStripRef}
          onScroll={updateFilterStripFade}
          className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 ${
            filterCanFadeRight ? 'pr-5 tm-scroll-fade-right' : ''
          }`}
        >
          <div role="group" aria-label="按状态筛选" className="inline-flex items-center gap-1.5 shrink-0">
            {(
              [
                ['all', `全部 ${counts.total}`],
                ['available', `可用 ${counts.available}`],
                ['abnormal', `异常 ${counts.abnormal}`],
              ] as const
            ).map(([statusKey, label]) => {
              const active = state.statusFilter === statusKey;
              const activeTone =
                statusKey === 'abnormal'
                  ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
                  : statusKey === 'available'
                    ? 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)]'
                    : 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)]';
              return (
                <button
                  key={statusKey}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFilterChange({ statusFilter: statusKey })}
                  className={`tm-pressable shrink-0 min-h-[36px] px-3 rounded-full border text-xs font-semibold tabular-nums whitespace-nowrap ${
                    active
                      ? activeTone
                      : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="h-4 w-px bg-[var(--tm-border-default)] mx-1 shrink-0"
          />

          <div role="group" aria-label="按套餐筛选" className="inline-flex items-center gap-1.5 shrink-0">
            {(
              [
                ['all', '全套餐'],
                ['ULTRA', 'ULTRA'],
                ['PRO', 'PRO'],
                ...((activeDeviceSummary?.plus || 0) > 0 ? [['PLUS', 'PLUS'] as const] : []),
                ...((activeDeviceSummary?.enterprise || 0) > 0 ? [['ENTERPRISE', 'ENT'] as const] : []),
                ['FREE', 'FREE'],
              ] as const
            ).map(([tierKey, label]) => {
              const active = state.tierFilter === tierKey;
              return (
                <button
                  key={tierKey}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFilterChange({ tierFilter: tierKey })}
                  className={`tm-pressable shrink-0 min-h-[36px] px-3 rounded-full border text-xs font-semibold whitespace-nowrap ${
                    active
                      ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)]'
                      : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--tm-border-subtle)] flex-wrap">
          <div className="flex items-center gap-2 text-[11.5px] text-[var(--tm-text-muted)] tabular-nums">
            <span>
              显示{' '}
              <strong className="text-[var(--tm-text-primary)] font-semibold">
                {sortedAccounts.length}
              </strong>{' '}
              / {counts.total} 个账号
            </span>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="tm-pressable inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-full bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-[11px] font-semibold text-[var(--tm-accent-text)]"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>重置筛选</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              aria-pressed={hideClaudeGpt}
              onClick={toggleHideClaudeGpt}
              className={`tm-pressable min-h-[36px] px-2.5 rounded-[10px] border text-[11px] font-semibold ${
                hideClaudeGpt
                  ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]'
                  : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)]'
              }`}
            >
              {hideClaudeGpt ? '显示 Claude' : '隐藏 Claude'}
            </button>
            <select
              aria-label="账号排序"
              value={sortBy}
              onChange={(ev) => setSortBy(ev.target.value as AgAccountSortId)}
              className="min-h-[36px] px-2.5 rounded-[10px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] text-xs font-semibold text-[var(--tm-text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--tm-border-accent)]"
            >
              <option value="default">默认排序</option>
              <option value="quota">综合配额</option>
              <option value="gemini5h">Gemini 5h</option>
              <option value="geminiWeekly">Gemini 周配额</option>
              <option value="claude5h">Claude 5h</option>
              <option value="claudeWeekly">Claude 周配额</option>
            </select>
          </div>
        </div>
      </MotionSection>

      {state.error && (
        <InlineAlert
          tone={state.errorCode === 'unsupported_hub' ? 'sky' : 'amber'}
          icon={<ShieldAlert className="w-4 h-4" />}
        >
          {state.error}
        </InlineAlert>
      )}

      {sortedAccounts.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {sortedAccounts.map((account, idx) => (
            <AccountCard
              key={`${activeDevice?.deviceId || 'none'}:${account.id}`}
              account={account}
              activeClients={activeByAccountKey[account.id] || []}
              nowMs={effectiveNow}
              hideClaudeGpt={hideClaudeGpt}
              stagger={clampStagger(idx + 3)}
            />
          ))}
        </div>
      ) : !state.loading && !state.error ? (
        <EmptyState
          compact
          icon={<Smartphone className="w-5 h-5" />}
          title={activeDevice && counts.total > 0 ? '无匹配账号' : '暂无账号池快照'}
          description={
            activeDevice && counts.total > 0
              ? '尝试清空搜索关键字或切换状态筛选。'
              : '请在桌面端 Token Monitor 的独立 Antigravity 账号管理窗口中添加账号并启用同步快照。'
          }
          action={
            activeDevice && counts.total > 0 && hasActiveFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="tm-pressable min-h-[44px] px-4 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>重置筛选</span>
              </button>
            ) : undefined
          }
        />
      ) : null}

      <AgDevicePickerDialog
        open={devicePickerOpen && state.devices.length > 1}
        devices={state.devices}
        deviceLabels={deviceLabels}
        activeDeviceId={activeDevice?.deviceId || ''}
        onSelectDevice={(deviceId) => onFilterChange({ deviceId })}
        onClose={() => setDevicePickerOpen(false)}
      />
    </div>
  );
};
