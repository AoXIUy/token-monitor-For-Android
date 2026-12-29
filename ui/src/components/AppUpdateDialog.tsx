import { useEffect, useRef } from 'react';
import { Download, ShieldCheck, X } from 'lucide-react';
import type { AppUpdateState } from '../types/monitor';
import { UpdateDownloadPanel } from './UpdateDownloadPanel';
import { Badge } from './ui/Primitives';

export function AppUpdateDialog({
  state,
  open,
  onDismiss,
}: {
  state: AppUpdateState;
  open: boolean;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open && element.isConnected) {
      element.showModal();
      contentRef.current?.focus({ preventScroll: true });
    }
    if (!open && element.open) element.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <dialog
      ref={dialog}
      id="app-update-dialog"
      aria-labelledby="update-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onDismiss();
      }}
      className="tm-dialog m-auto w-[calc(100%-1rem)] max-w-[440px] max-h-[88dvh] overflow-hidden overscroll-contain rounded-[20px] border-[var(--tm-border-accent)] p-0"
    >
      <div ref={contentRef} tabIndex={-1} className="flex flex-col max-h-[88dvh] focus:outline-none">
        {/* Top Accent Edge Hairline */}
        <span
          aria-hidden="true"
          className="h-[2px] w-full shrink-0 [background:var(--tm-accent-gradient)]"
        />

        {/* Unified Sticky Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-[var(--tm-border-default)] bg-[var(--tm-bg-dialog-header)] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="tm-icon-badge w-10 h-10 shrink-0 mt-0.5" aria-hidden="true">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="update-dialog-title"
                  className="text-base font-bold text-[var(--tm-text-primary)] tracking-tight leading-snug"
                >
                  发现新版本 <span className="font-mono-tabular">{state.latestVersion}</span>
                </h2>
                <Badge tone="success" dot>
                  正式版
                </Badge>
              </div>
              <p className="text-xs text-[var(--tm-text-muted)] tabular-nums">
                当前版本 <span className="font-mono-tabular">{state.currentVersion}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭更新提示"
            onClick={onDismiss}
            className="tm-pressable min-h-[44px] min-w-[44px] -mr-2 -mt-1.5 rounded-full flex items-center justify-center text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-control-hover)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-3.5">
          <div className="glass-inset rounded-[12px] p-3.5 space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--tm-text-muted)] tracking-wide">
              更新说明
            </div>
            <p className="whitespace-pre-wrap break-words max-h-48 overflow-y-auto text-xs leading-relaxed text-[var(--tm-text-secondary)] select-text">
              {state.notes || '此版本包含功能改进和问题修复。'}
            </p>
          </div>

          <UpdateDownloadPanel state={state} idPrefix="dialog-" />

          <button
            type="button"
            onClick={onDismiss}
            className="tm-pressable w-full min-h-[44px] rounded-[11px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)]"
          >
            稍后再说
          </button>

          <p className="text-[11.5px] text-[var(--tm-text-muted)] leading-relaxed flex items-center justify-center gap-1.5 text-center">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--tm-success)] shrink-0" aria-hidden="true" />
            <span>安装前会校验文件、版本与官方签名，最后由系统确认安装。</span>
          </p>
        </div>
      </div>
    </dialog>
  );
}
