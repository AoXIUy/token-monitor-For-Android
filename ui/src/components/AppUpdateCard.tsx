import { RefreshCw, ShieldCheck } from 'lucide-react';
import { UpdateDownloadPanel } from './UpdateDownloadPanel';
import type { AppUpdateState } from '../types/monitor';
import { formatFullTime } from '../utils/formatters';
import {
  Badge,
  DetailsDisclosure,
  InlineAlert,
  MotionSection,
  SectionHeader,
  StatusBeacon,
  ToggleSwitch,
} from './ui/Primitives';

interface AppUpdateCardProps {
  state: AppUpdateState;
  onSimulateCheck?: () => void;
  onSimulateAutoToggle?: (enabled: boolean) => void;
}

export function AppUpdateCard({ state, onSimulateCheck, onSimulateAutoToggle }: AppUpdateCardProps) {
  const nativeSupported = Boolean(window.HubNative?.checkForUpdates);
  const supported = nativeSupported || Boolean(onSimulateCheck);
  const upToDate = Boolean(!state.checking && !state.available && state.checkedAt && state.latestVersion);
  const summary = state.checking
    ? '正在检查 GitHub 最新正式版…'
    : state.available
      ? `发现新版本 ${state.latestVersion}`
      : upToDate
        ? '当前已是最新版本'
        : '尚未检查更新';

  const handleCheck = () => {
    if (window.HubNative?.checkForUpdates) {
      window.HubNative.checkForUpdates();
    } else {
      onSimulateCheck?.();
    }
  };

  const handleAutoToggle = (checked: boolean) => {
    if (window.HubNative?.automaticUpdates) {
      window.HubNative.automaticUpdates(checked);
    } else {
      onSimulateAutoToggle?.(checked);
    }
  };

  return (
    <MotionSection
      id="app-update"
      stagger={7}
      className={`glass-panel rounded-[18px] p-4 sm:p-5 space-y-3.5 scroll-mt-20 ${
        state.available ? 'border-[var(--tm-border-accent)]' : ''
      }`}
    >
      <SectionHeader
        headingLevel="h2"
        icon={
          <span className="tm-icon-badge w-9 h-9">
            <ShieldCheck className="w-4 h-4" />
          </span>
        }
        title="软件更新"
        subtitle={
          <span className="tabular-nums">
            当前版本 <span className="font-mono-tabular font-medium text-[var(--tm-text-secondary)]">{state.currentVersion || '—'}</span>
          </span>
        }
        badge={state.available ? <Badge tone="success" dot>可更新</Badge> : undefined}
        action={
          <button
            id="check-app-update"
            type="button"
            disabled={!supported || state.checking}
            aria-busy={state.checking || undefined}
            onClick={handleCheck}
            className="tm-pressable shrink-0 min-h-[44px] rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:brightness-105 border border-[var(--tm-accent-soft-border)] px-3.5 text-xs font-semibold text-[var(--tm-accent-text)] flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${state.checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{state.checking ? '检查中' : '检查更新'}</span>
          </button>
        }
      />

      <div className="flex items-center justify-between gap-3 border-t border-[var(--tm-border-subtle)] pt-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-semibold text-[var(--tm-text-primary)]">自动检查更新</h3>
          <p className="text-[11.5px] text-[var(--tm-text-muted)] mt-0.5 leading-snug">
            打开应用时检查，前台每 12 小时检查
          </p>
        </div>
        <ToggleSwitch
          id="automatic-app-updates"
          checked={state.automatic}
          disabled={!supported}
          onChange={handleAutoToggle}
          ariaLabel="自动检查更新"
        />
      </div>

      <div className="glass-inset rounded-[12px] px-3.5 py-2.5 flex items-start gap-2.5">
        <span className="mt-1 shrink-0" aria-hidden="true">
          <StatusBeacon
            tone={
              state.checking
                ? 'info'
                : state.available
                  ? 'success'
                  : upToDate
                    ? 'accent'
                    : 'muted'
            }
            pulse={state.checking || state.available}
            size="sm"
          />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p
            id="app-update-status"
            role="status"
            aria-live="polite"
            className={`text-xs font-medium ${
              state.available ? 'text-[var(--tm-success-text)]' : 'text-[var(--tm-text-primary)]'
            }`}
          >
            {supported ? summary : '请在 Android App 中检查更新'}
          </p>
          {state.checkedAt > 0 && (
            <p className="text-[11.5px] text-[var(--tm-text-muted)] tabular-nums">
              上次检查 <span className="font-mono-tabular">{formatFullTime(state.checkedAt)}</span>
            </p>
          )}
        </div>
      </div>

      {state.error && (
        <InlineAlert id="app-update-error" tone="amber" role="alert">
          {state.error}
        </InlineAlert>
      )}

      {state.available && (
        <DetailsDisclosure
          className="glass-inset rounded-[12px] px-3.5"
          summary={
            <span className="font-semibold text-[var(--tm-accent-text)] truncate">
              更新说明 · {state.name || state.latestVersion}
            </span>
          }
          bodyClassName="pt-2.5 pb-3 border-t border-[var(--tm-border-subtle)]"
        >
          <p className="whitespace-pre-wrap break-words max-h-64 overflow-y-auto text-xs leading-relaxed text-[var(--tm-text-secondary)] select-text">
            {state.notes || '此版本未提供更新说明。'}
          </p>
        </DetailsDisclosure>
      )}

      {(state.available || state.download.phase !== 'idle') && <UpdateDownloadPanel state={state} />}

      <p className="text-[11.5px] text-[var(--tm-text-muted)] leading-relaxed pt-2 border-t border-[var(--tm-border-subtle)]">
        更新来源：AoXIUy/token-monitor-For-Android · GitHub Releases。应用内下载并校验，安装时由系统确认。
      </p>
    </MotionSection>
  );
}
