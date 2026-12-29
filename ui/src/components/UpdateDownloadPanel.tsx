import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AppUpdateState } from '../types/monitor';
import { InlineAlert, ProgressMeter, StatusBeacon } from './ui/Primitives';

export function UpdateDownloadPanel({
  state,
  idPrefix = '',
}: {
  state: AppUpdateState;
  idPrefix?: string;
}) {
  const download = state.download;
  const verifying = download.phase === 'verifying';
  const downloading = download.phase === 'downloading';
  const busy = downloading || verifying;
  const ready = ['ready', 'permission', 'installing'].includes(download.phase);
  const hasTotal = download.total > 0;
  const percent = verifying
    ? 100
    : hasTotal
      ? Math.min(100, Math.floor((download.downloaded / download.total) * 100))
      : 0;
  const size = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

  return (
    <div className="space-y-3" data-update-download-phase={download.phase}>
      {download.message && (
        <p
          role="status"
          className="tm-enter-fade text-xs font-medium text-[var(--tm-accent-text)] leading-relaxed"
        >
          {download.message}
        </p>
      )}

      {busy && (
        <div className="tm-enter-fade glass-inset rounded-[12px] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className="inline-flex items-center gap-2 min-w-0 font-medium text-[var(--tm-text-primary)]">
              <StatusBeacon tone={verifying ? 'success' : 'info'} pulse size="sm" />
              <span className="truncate">
                {verifying ? '校验安装包完整性与官方签名' : '正在下载正式版 APK'}
              </span>
            </span>
            {verifying ? (
              <RefreshCw
                className="w-3.5 h-3.5 animate-spin text-[var(--tm-success)] shrink-0"
                aria-hidden="true"
              />
            ) : hasTotal ? (
              <span className="font-mono-tabular font-semibold text-[var(--tm-accent-text)] shrink-0">
                {percent}%
              </span>
            ) : null}
          </div>

          <div className="relative rounded-full overflow-hidden">
            <ProgressMeter
              percent={percent}
              tone={verifying ? 'emerald' : 'sky'}
              heightClass="h-2"
              ariaLabel="更新下载进度"
            />
            {downloading && !hasTotal && (
              <span
                aria-hidden="true"
                className="tm-skeleton absolute inset-0 rounded-full pointer-events-none"
              />
            )}
          </div>

          {verifying ? (
            <p className="text-[11.5px] text-[var(--tm-success-text)] leading-snug">
              正在验证 SHA-256 摘要与官方发布签名，完成后交由系统安装…
            </p>
          ) : !hasTotal ? (
            <p className="text-[11.5px] text-[var(--tm-text-muted)] tabular-nums">
              {download.version ? `${download.version} · ` : ''}
              {download.downloaded > 0
                ? `${size(download.downloaded)} · 正在获取文件大小...`
                : '正在获取文件大小...'}
            </p>
          ) : (
            <p className="text-[11.5px] text-[var(--tm-text-muted)] font-mono-tabular">
              {download.version} · {size(download.downloaded)} / {size(download.total)} · {percent}%
            </p>
          )}
        </div>
      )}

      {download.error && (
        <InlineAlert tone="rose" role="alert">
          {download.error}
        </InlineAlert>
      )}

      {busy ? (
        <button
          key="cancel"
          type="button"
          id={`${idPrefix}cancel-app-update`}
          onClick={() => window.HubNative?.cancelUpdateDownload?.()}
          className="tm-enter-fade tm-pressable w-full min-h-[44px] rounded-[11px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-text-primary)]"
        >
          取消下载
        </button>
      ) : ready ? (
        <button
          key="install"
          type="button"
          id={`${idPrefix}install-app-update`}
          disabled={!window.HubNative?.installUpdate || download.phase === 'installing'}
          onClick={() => window.HubNative?.installUpdate?.()}
          className="tm-enter-fade tm-pressable w-full min-h-[44px] px-4 py-2.5 rounded-[11px] [background-image:var(--tm-accent-gradient)] hover:brightness-105 text-[var(--tm-text-inverse)] text-xs font-bold disabled:opacity-45 flex items-center justify-center gap-2 shadow-[0_6px_18px_-8px_var(--tm-accent)]"
        >
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {download.phase === 'permission'
              ? '授权并安装'
              : download.phase === 'installing'
                ? '等待系统确认安装'
                : `安装 ${download.version}`}
          </span>
        </button>
      ) : (
        <button
          key="download"
          type="button"
          id={`${idPrefix}download-app-update`}
          disabled={!state.available || !window.HubNative?.downloadUpdate}
          onClick={() => window.HubNative?.downloadUpdate?.()}
          className="tm-enter-fade tm-pressable w-full min-h-[44px] px-4 py-2.5 rounded-[11px] [background-image:var(--tm-accent-gradient)] hover:brightness-105 text-[var(--tm-text-inverse)] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-45 shadow-[0_6px_18px_-8px_var(--tm-accent)]"
        >
          {download.phase === 'error' ? (
            <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {download.phase === 'error' || download.phase === 'cancelled'
              ? '重新下载并安装'
              : `下载并安装 ${state.latestVersion}`}
          </span>
          {state.size > 0 && <span className="tabular-nums opacity-90">· {size(state.size)}</span>}
        </button>
      )}
    </div>
  );
}
