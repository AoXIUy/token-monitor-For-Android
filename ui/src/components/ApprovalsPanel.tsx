import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bell, ChevronDown, ChevronUp, ShieldCheck, Terminal } from 'lucide-react';
import type { ApprovalsState } from '../types/monitor';
import { clientName } from '../utils/formatters';
import { AnimatedCollapse, Badge, CopyButton, StatusBeacon } from './ui/Primitives';

interface ApprovalsPanelProps {
  approvals: ApprovalsState;
}

function formatElapsed(createdAt: number, now: number): string {
  if (!createdAt || createdAt <= 0) return '刚刚';
  const diffSec = Math.max(0, Math.floor((now - createdAt) / 1000));
  if (diffSec < 10) return '刚刚';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} 分钟前`;
  return `${Math.floor(min / 60)} 小时前`;
}

export const ApprovalsPanel: React.FC<ApprovalsPanelProps> = ({ approvals }) => {
  const [now, setNow] = useState(() => Date.now());
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setDismissedIds((prev) => {
      const prevKeys = Object.keys(prev);
      if (prevKeys.length === 0) return prev;
      const activeIds = new Set(approvals.items.map((item) => item.id));
      let changed = false;
      const next: Record<string, boolean> = {};
      for (const id of prevKeys) {
        if (activeIds.has(id) && prev[id]) {
          next[id] = true;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [approvals.items]);

  const visibleItems = approvals.items.filter((item) => !dismissedIds[item.id]);
  const visibleCount = visibleItems.length;
  const dismissedCount = approvals.items.length - visibleCount;

  useEffect(() => {
    if (visibleCount === 0 && expanded) {
      setExpanded(false);
    }
  }, [visibleCount, expanded]);

  useEffect(() => {
    if (!approvals.enabled || visibleCount === 0) return;
    setNow(Date.now());
    let timer: number | null = null;
    const start = () => {
      if (timer !== null || document.hidden) return;
      timer = window.setInterval(() => setNow(Date.now()), 5000);
    };
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else {
        setNow(Date.now());
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [approvals.enabled, visibleCount]);

  if (!approvals.enabled) return null;

  const hasItems = visibleCount > 0;
  const isHealthy = approvals.status === 'ok';
  const isWarn = approvals.status === 'disabled' || approvals.status === 'unsupported';

  if (!hasItems) {
    // When alerts exist but were collapsed by the user, show a compact recoverable bar
    // instead of falling through to the healthy "no alerts" banner.
    if (dismissedCount > 0) {
      return (
        <section
          id="approval-alerts-collapsed"
          aria-label="已收起的待确认提醒"
          className="tm-enter-up rounded-[13px] border border-[var(--tm-warning-soft-border)] bg-[var(--tm-warning-soft-bg)] shadow-[var(--tm-shadow-panel)] pl-3 pr-1 mb-2.5 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1 py-1.5">
            <StatusBeacon tone="warning" size="sm" />
            <Bell className="w-3.5 h-3.5 text-[var(--tm-warning-text)] shrink-0" aria-hidden="true" />
            <p className="text-xs font-semibold text-[var(--tm-warning-text)] truncate tabular-nums">
              已收起 {dismissedCount} 条待电脑端确认
            </p>
          </div>
          <button
            type="button"
            data-approval-restore="true"
            onClick={() => {
              setDismissedIds({});
              setExpanded(true);
            }}
            className="tm-pressable min-h-[40px] px-2.5 rounded-[9px] hover:bg-[var(--tm-bg-control-hover)] text-xs font-semibold text-[var(--tm-warning-text)] inline-flex items-center gap-1 shrink-0"
          >
            <span>展开</span>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </section>
      );
    }

    if (isHealthy) {
      return (
        <section
          id="approval-alerts-banner"
          className="tm-enter-fade glass-panel rounded-[12px] px-3 py-1.5 mb-2.5 flex items-center justify-between gap-2 border-[var(--tm-success-soft-border)]"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <StatusBeacon tone="success" size="sm" />
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--tm-success-text)] shrink-0" aria-hidden="true" />
            <p className="text-xs font-medium text-[var(--tm-text-secondary)] truncate">
              {approvals.message}
            </p>
          </div>
          <Badge tone="neutral" size="xs" className="shrink-0">
            仅通知
          </Badge>
        </section>
      );
    }

    return (
      <section
        id="approval-alerts-banner"
        className={`tm-enter-fade glass-panel rounded-[12px] border-l-2 px-3 py-2 mb-2.5 flex items-start gap-2.5 ${
          isWarn ? 'border-l-[var(--tm-warning)]' : 'border-l-[var(--tm-danger)]'
        }`}
      >
        <div
          aria-hidden="true"
          className={`w-6 h-6 rounded-[7px] flex items-center justify-center shrink-0 mt-0.5 border ${
            isWarn
              ? 'bg-[var(--tm-warning-soft-bg)] text-[var(--tm-warning-text)] border-[var(--tm-warning-soft-border)]'
              : 'bg-[var(--tm-danger-soft-bg)] text-[var(--tm-danger-text)] border-[var(--tm-danger-soft-border)]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs font-medium text-[var(--tm-text-primary)] leading-snug break-words">
            {approvals.message}
          </p>
          <p className="text-[11px] text-[var(--tm-text-muted)] leading-snug break-words">
            仅通知提醒；请在电脑端确认操作，不阻塞本地流程
          </p>
        </div>
      </section>
    );
  }

  const leadItem = visibleItems[0];
  const leadClient = leadItem.client ? clientName(leadItem.client) : 'Agent';
  const leadPreview = [
    leadItem.tool,
    leadItem.command || leadItem.description || leadItem.projectLabel,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      id="approval-alerts-panel"
      aria-label="待电脑端确认提醒"
      className="tm-enter-up rounded-[14px] border border-[var(--tm-warning-soft-border)] bg-[var(--tm-warning-soft-bg)] shadow-[var(--tm-shadow-panel)] mb-2.5 overflow-hidden"
    >
      {/* Compact single-strip summary header keeping the primary Hero cleanly above the fold */}
      <div className="flex items-center gap-1.5 pl-3 pr-1.5 py-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="approval-alerts-details"
          onClick={() => setExpanded((prev) => !prev)}
          className="tm-pressable flex-1 min-w-0 min-h-[44px] py-0.5 text-left flex items-center gap-2.5 rounded-[10px]"
        >
          <span className="relative w-8 h-8 rounded-[9px] bg-[var(--tm-bg-surface)]/75 border border-[var(--tm-warning-soft-border)] flex items-center justify-center shrink-0">
            <Bell className="w-3.5 h-3.5 text-[var(--tm-warning-text)]" aria-hidden="true" />
            <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 flex pointer-events-none">
              <StatusBeacon tone="warning" pulse={true} size="sm" />
            </span>
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-xs font-bold tracking-tight text-[var(--tm-warning-text)] shrink-0">
                待电脑端确认
              </h2>
              <Badge tone="warning" size="xs" className="shrink-0">
                {visibleCount}
              </Badge>
              <span className="text-[11.5px] font-medium text-[var(--tm-text-primary)] truncate min-w-0">
                {leadClient}
                {leadItem.deviceName ? ` · ${leadItem.deviceName}` : ''}
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[var(--tm-text-secondary)] min-w-0">
              {leadPreview && (
                <span className="font-mono-tabular truncate min-w-0 flex-1">
                  {leadPreview}
                </span>
              )}
              <span className="tabular-nums text-[var(--tm-text-muted)] shrink-0">
                {formatElapsed(leadItem.createdAt, now)}
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-0.5 pl-1 pr-1.5 text-[11px] font-semibold text-[var(--tm-warning-text)] shrink-0">
            <span>{expanded ? '收起' : '详情'}</span>
            <ChevronDown
              aria-hidden="true"
              className={`w-3.5 h-3.5 transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>
      </div>

      {/* Expandable detailed cards + command preview */}
      <AnimatedCollapse id="approval-alerts-details" open={expanded}>
        <div className="px-3 pb-3 pt-1 space-y-2">
          {dismissedCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                data-approval-restore="true"
                onClick={() => setDismissedIds({})}
                className="tm-pressable min-h-[38px] px-2.5 rounded-[9px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-semibold text-[var(--tm-accent-text)] tabular-nums shrink-0"
              >
                恢复已收起 ({dismissedCount})
              </button>
            </div>
          )}

          {visibleItems.map((item) => (
            <article
              key={item.id}
              data-approval-alert-id={item.id}
              className="rounded-[11px] bg-[var(--tm-bg-surface)]/80 border border-[var(--tm-warning-soft-border)]/70 p-2.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold break-words flex-wrap">
                    <span className="text-[var(--tm-warning-text)]">
                      {item.client ? clientName(item.client) : 'Agent'}
                    </span>
                    {item.deviceName && (
                      <span className="text-[var(--tm-text-primary)] truncate">
                        {item.deviceName}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-[var(--tm-text-secondary)]">
                    {item.projectLabel && <span className="truncate">{item.projectLabel}</span>}
                    {item.tool && (
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <Terminal size={12} className="shrink-0 text-[var(--tm-warning-text)]" aria-hidden="true" />
                        <span className="truncate font-mono-tabular">{item.tool}</span>
                      </span>
                    )}
                    <span className="tabular-nums text-[var(--tm-text-muted)] shrink-0">
                      {formatElapsed(item.createdAt, now)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="收起提醒"
                  data-approval-dismiss={item.id}
                  onClick={() => setDismissedIds((prev) => ({ ...prev, [item.id]: true }))}
                  className="tm-pressable shrink-0 inline-flex items-center justify-center gap-0.5 min-h-[38px] px-2 -mr-1 -mt-1 rounded-[9px] hover:bg-[var(--tm-bg-control-hover)] text-[11.5px] font-medium text-[var(--tm-warning-text)]"
                >
                  <span>忽略</span>
                  <ChevronUp size={14} aria-hidden="true" />
                </button>
              </div>

              {item.description && (
                <p className="text-xs text-[var(--tm-text-secondary)] leading-relaxed break-words">
                  {item.description}
                </p>
              )}

              {item.command && (
                <div className="glass-inset rounded-[10px] pl-3 pr-1 py-1 flex items-center gap-2">
                  <pre
                    aria-label="待执行命令"
                    className="flex-1 min-w-0 text-xs font-mono-tabular overflow-auto max-h-32 whitespace-pre-wrap [overflow-wrap:anywhere] select-text leading-relaxed"
                  >
                    {item.command}
                  </pre>
                  <CopyButton text={item.command} ariaLabel="复制待确认命令" className="min-h-[40px]" />
                </div>
              )}
            </article>
          ))}
        </div>
      </AnimatedCollapse>
    </section>
  );
};
