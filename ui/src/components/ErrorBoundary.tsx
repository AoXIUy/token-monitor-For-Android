import React from 'react';
import { AlertTriangle, RotateCcw, Settings } from 'lucide-react';

interface ErrorBoundaryProps {
  onOpenSettings?: () => void;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  resetKey: number;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '', resetKey: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message ? String(error.message).slice(0, 160) : '界面渲染发生异常',
    };
  }

  render() {
    if (!this.state.hasError) {
      return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
    }
    return (
      <div className="min-h-screen bg-[var(--tm-bg-canvas)] [background-image:var(--tm-ambient-glow)] text-[var(--tm-text-primary)] flex items-center justify-center p-5">
        <section
          role="alert"
          className="tm-enter-scale relative overflow-hidden w-full max-w-[400px] glass-hero rounded-[20px] p-6 text-center space-y-4"
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[2px] bg-[var(--tm-warning)] opacity-75 pointer-events-none"
          />
          <div className="relative inline-flex items-center justify-center mx-auto" aria-hidden="true">
            <span className="absolute -inset-2 rounded-[22px] bg-[var(--tm-warning-soft-bg)] border border-[var(--tm-warning-soft-border)] opacity-50 blur-[1px] pointer-events-none" />
            <div className="relative w-12 h-12 rounded-2xl bg-[var(--tm-warning-soft-bg)] border border-[var(--tm-warning-soft-border)] flex items-center justify-center text-[var(--tm-warning)] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-base font-bold tracking-tight text-[var(--tm-text-primary)]">
              界面暂时无法显示
            </h1>
            <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed">
              发生意外渲染异常，可安全重试或返回连接设置，已保存的数据不会丢失。
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="glass-inset rounded-[12px] px-3.5 py-2.5 text-left">
              <p className="text-[11.5px] font-mono-tabular text-[var(--tm-text-secondary)] leading-relaxed break-words">
                {this.state.errorMessage}
              </p>
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() =>
                this.setState((prev) => ({
                  hasError: false,
                  errorMessage: '',
                  resetKey: prev.resetKey + 1,
                }))
              }
              className="tm-pressable w-full min-h-[44px] rounded-[13px] [background-image:var(--tm-accent-gradient)] hover:brightness-105 text-[var(--tm-text-inverse)] font-bold text-xs flex items-center justify-center gap-2 shadow-[0_6px_18px_-8px_var(--tm-accent)]"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>重新加载视图</span>
            </button>
            {this.props.onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  this.props.onOpenSettings?.();
                  this.setState((prev) => ({
                    hasError: false,
                    errorMessage: '',
                    resetKey: prev.resetKey + 1,
                  }));
                }}
                className="tm-pressable w-full min-h-[44px] rounded-[13px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-[var(--tm-accent-text)] font-semibold text-xs flex items-center justify-center gap-2"
              >
                <Settings className="w-4 h-4" aria-hidden="true" />
                <span>返回连接设置</span>
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }
}
