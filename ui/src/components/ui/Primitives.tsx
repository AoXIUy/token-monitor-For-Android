import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Info,
  Search,
  X,
} from 'lucide-react';
import { copyTextToClipboard } from '../../utils/formatters';

export type DataAttributes = Record<`data-${string}`, string | number | boolean | undefined>;

/* -------------------------------------------------------------------------- */
/* ToggleSwitch                                                               */
/* -------------------------------------------------------------------------- */

export interface ToggleSwitchProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  label?: React.ReactNode;
  className?: string;
  inputProps?: Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'id' | 'type' | 'checked' | 'disabled' | 'onChange' | 'aria-label' | 'className'
  > &
    DataAttributes;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  id,
  checked,
  disabled = false,
  onChange,
  ariaLabel,
  label,
  className = '',
  inputProps,
}) => (
  <label
    className={`group inline-flex items-center gap-2 min-h-[44px] shrink-0 select-none ${
      disabled ? 'cursor-default' : 'cursor-pointer'
    } ${className}`}
  >
    <input
      {...inputProps}
      id={id}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.checked)}
      className="sr-only peer"
    />
    <span
      aria-hidden="true"
      className={`w-[42px] h-[24px] rounded-full transition-[background-color,border-color,box-shadow] duration-[200ms] ease-[var(--tm-ease-smooth)] relative inline-block shrink-0 border peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--tm-focus-ring)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--tm-bg-surface)] ${
        checked
          ? `[background-image:var(--tm-accent-gradient)] border-transparent ${
              disabled ? '' : 'shadow-[0_0_12px_-3px_var(--tm-accent)]'
            }`
          : 'bg-[var(--tm-track-bg)] border-[var(--tm-border-default)] shadow-[var(--tm-shadow-inset)]'
      } ${disabled ? 'opacity-45' : ''}`}
    >
      <span
        className={`w-[18px] h-[18px] rounded-full border absolute top-[2px] left-[2px] transition-transform duration-[240ms] ease-[var(--tm-ease-bounce)] ${
          disabled ? '' : 'group-active:scale-x-[1.12] group-active:scale-y-[0.94]'
        } ${
          checked
            ? 'translate-x-[18px] bg-[var(--tm-text-inverse)] border-black/15 shadow-[0_1px_3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.45)]'
            : 'translate-x-0 bg-[var(--tm-text-secondary)] border-black/10 shadow-[0_1px_2px_rgba(0,0,0,0.26),inset_0_1px_0_rgba(255,255,255,0.32)]'
        }`}
      />
    </span>
    {label !== undefined && (
      <span className="text-xs font-medium text-[var(--tm-text-primary)] whitespace-nowrap">
        {label}
      </span>
    )}
  </label>
);

/* -------------------------------------------------------------------------- */
/* SearchField                                                                */
/* -------------------------------------------------------------------------- */

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  clearAriaLabel?: string;
  id?: string;
  className?: string;
  inputClassName?: string;
  inputProps?: Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'id' | 'type' | 'value' | 'onChange' | 'placeholder' | 'aria-label' | 'className'
  > &
    DataAttributes;
}

export const SearchField: React.FC<SearchFieldProps> = ({
  value,
  onChange,
  placeholder,
  ariaLabel,
  clearAriaLabel = '清除搜索',
  id,
  className = '',
  inputClassName = '',
  inputProps,
}) => (
  <div className={`group tm-search-field relative flex items-center ${className}`}>
    <Search
      aria-hidden="true"
      className="w-4 h-4 text-[var(--tm-text-muted)] group-focus-within:text-[var(--tm-accent-text)] transition-colors duration-150 absolute left-3.5 pointer-events-none"
    />
    <input
      {...inputProps}
      id={id}
      type="search"
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      autoComplete="off"
      className={`w-full min-h-[44px] pl-10 pr-10 py-1.5 rounded-[13px] glass-inset text-[13px] text-[var(--tm-text-primary)] placeholder:text-[var(--tm-text-subtle)] focus-visible:outline-none focus-visible:border-[var(--tm-border-accent)] focus-visible:bg-[var(--tm-bg-surface)] transition-[background-color,border-color,box-shadow] duration-150 ease-[var(--tm-ease-smooth)] ${inputClassName}`}
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label={clearAriaLabel}
        className="tm-pop-in tm-pressable w-10 h-10 flex items-center justify-center absolute right-0 text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] rounded-[10px]"
      >
        <span className="w-5 h-5 rounded-full bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] flex items-center justify-center transition-colors">
          <X className="w-3 h-3" />
        </span>
      </button>
    )}
  </div>
);

/* -------------------------------------------------------------------------- */
/* SegmentedControl                                                           */
/* -------------------------------------------------------------------------- */

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  dataAttrs?: DataAttributes;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  id?: string;
  size?: 'md' | 'sm';
  tone?: 'neutral' | 'accent';
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  id,
  size = 'md',
  tone = 'neutral',
  fullWidth,
  className = '',
}: SegmentedControlProps<T>) {
  const isFullWidth = fullWidth ?? size === 'md';
  const isSm = size === 'sm';
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const buttonRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = React.useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });

  const syncIndicator = React.useCallback(() => {
    const activeEl = buttonRefs.current[value];
    if (!activeEl) {
      setIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    if (width <= 0) {
      setIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    setIndicator((prev) =>
      prev.ready && prev.left === left && prev.width === width
        ? prev
        : { left, width, ready: true },
    );
  }, [value]);

  React.useLayoutEffect(() => {
    syncIndicator();
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      syncIndicator();
    });
    observer.observe(track);
    for (const option of options) {
      const btn = buttonRefs.current[option.value];
      if (btn) observer.observe(btn);
    }
    return () => observer.disconnect();
  }, [options, syncIndicator]);

  return (
    <div
      ref={trackRef}
      id={id}
      role="group"
      aria-label={ariaLabel}
      className={`${
        isFullWidth ? 'flex w-full' : 'inline-flex max-w-full overflow-x-auto no-scrollbar'
      } tm-seg-track ${
        isSm ? 'p-[3px] rounded-[11px] gap-0.5' : 'p-[3px] rounded-[14px] gap-0.5'
      } ${className}`}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          style={{
            width: `${indicator.width}px`,
            transform: `translateX(${indicator.left}px)`,
          }}
          className={`tm-seg-indicator top-[3px] bottom-[3px] left-0 motion-reduce:transition-none ${
            isSm ? 'rounded-[8px]' : 'rounded-[11px]'
          } ${
            tone === 'accent'
              ? '!bg-[var(--tm-accent-soft-bg)] !border-[var(--tm-accent-soft-border)]'
              : ''
          }`}
        />
      )}
      {options.map((option) => {
        const active = option.value === value;
        const fallbackActiveClasses = !indicator.ready
          ? tone === 'accent'
            ? 'bg-[var(--tm-accent-soft-bg)] text-[var(--tm-accent-text)] border-[var(--tm-accent-soft-border)]'
            : 'bg-[var(--tm-selection-bg)] text-[var(--tm-selection-text)] border-[var(--tm-selection-border)]'
          : tone === 'accent'
            ? 'text-[var(--tm-accent-text)] border-transparent'
            : 'text-[var(--tm-selection-text)] border-transparent';
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[option.value] = el;
            }}
            type="button"
            disabled={option.disabled}
            aria-label={option.ariaLabel}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            {...option.dataAttrs}
            className={`relative z-[1] ${isFullWidth ? 'flex-1 min-w-0' : 'shrink-0'} ${
              isSm
                ? `min-h-[36px] rounded-[8px] text-xs ${isFullWidth ? 'px-1' : 'px-2.5'}`
                : 'min-h-[40px] px-2 rounded-[11px] text-xs'
            } font-semibold border transition-[color,transform] duration-150 ease-[var(--tm-ease-spring)] whitespace-nowrap inline-flex items-center justify-center gap-1 active:scale-[0.975] disabled:opacity-45 ${
              active
                ? fallbackActiveClasses
                : 'border-transparent text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)]'
            }`}
          >
            <span className="truncate">{option.label}</span>
            {option.badge !== undefined && option.badge !== null && option.badge !== false && (
              <span className="text-[11px] tabular-nums opacity-80 shrink-0">{option.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* useCopyFeedback & CopyButton                                               */
/* -------------------------------------------------------------------------- */

export type CopyFeedbackStatus = 'idle' | 'copied' | 'failed';

export function useCopyFeedback(durationMs = 1600) {
  const [feedback, setFeedback] = useState<{
    key: string;
    status: Exclude<CopyFeedbackStatus, 'idle'>;
  } | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string, key = 'default'): Promise<boolean> => {
      const ok = await copyTextToClipboard(text);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setFeedback({ key, status: ok ? 'copied' : 'failed' });
      timerRef.current = window.setTimeout(() => {
        setFeedback((prev) => (prev && prev.key === key ? null : prev));
        timerRef.current = null;
      }, durationMs);
      return ok;
    },
    [durationMs],
  );

  const copiedKey = feedback?.status === 'copied' ? feedback.key : null;
  const failedKey = feedback?.status === 'failed' ? feedback.key : null;

  const isCopied = useCallback(
    (key = 'default') => feedback?.status === 'copied' && feedback.key === key,
    [feedback],
  );

  const isFailed = useCallback(
    (key = 'default') => feedback?.status === 'failed' && feedback.key === key,
    [feedback],
  );

  const getStatus = useCallback(
    (key = 'default'): CopyFeedbackStatus =>
      feedback && feedback.key === key ? feedback.status : 'idle',
    [feedback],
  );

  return { copiedKey, failedKey, isCopied, isFailed, getStatus, copy };
}

export interface CopyButtonProps {
  text: string;
  ariaLabel: string;
  label?: string;
  copiedLabel?: string;
  failedLabel?: string;
  durationMs?: number;
  disabled?: boolean;
  id?: string;
  className?: string;
  dataAttrs?: DataAttributes;
  onCopied?: () => void;
  onCopyFailed?: () => void;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  text,
  ariaLabel,
  label = '复制',
  copiedLabel = '已复制',
  failedLabel = '复制失败',
  durationMs = 1600,
  disabled = false,
  id,
  className = '',
  dataAttrs,
  onCopied,
  onCopyFailed,
}) => {
  const { getStatus, copy } = useCopyFeedback(durationMs);
  const status = getStatus('btn');
  const copied = status === 'copied';
  const failed = status === 'failed';

  return (
    <span className="inline-flex items-center shrink-0">
      <button
        {...dataAttrs}
        id={id}
        type="button"
        disabled={disabled || !text}
        aria-label={ariaLabel}
        data-copy-state={status}
        onClick={async () => {
          const ok = await copy(text, 'btn');
          if (ok) onCopied?.();
          else onCopyFailed?.();
        }}
        className={`tm-pressable inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 py-1.5 rounded-[10px] border text-[11.5px] font-semibold disabled:opacity-40 shrink-0 whitespace-nowrap ${
          copied
            ? 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)]'
            : failed
              ? 'bg-[var(--tm-danger-soft-bg)] border-[var(--tm-danger-soft-border)] text-[var(--tm-danger-text)]'
              : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-accent-soft-bg)] border-[var(--tm-border-default)] hover:border-[var(--tm-accent-soft-border)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-accent-text)]'
        } ${className}`}
      >
        <span
          key={status}
          className="tm-pop-in inline-flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-[var(--tm-success)]" />
          ) : failed ? (
            <AlertTriangle className="w-3.5 h-3.5 text-[var(--tm-danger)]" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-[var(--tm-accent-text)]" />
          )}
        </span>
        <span>{copied ? copiedLabel : failed ? failedLabel : label}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? `${label}：${copiedLabel}` : failed ? `${label}：${failedLabel}` : ''}
      </span>
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* InlineAlert                                                                */
/* -------------------------------------------------------------------------- */

export type AlertTone = 'amber' | 'rose' | 'sky' | 'emerald';

const ALERT_TONES: Record<
  AlertTone,
  { container: string; icon: string; DefaultIcon: React.ComponentType<{ className?: string }> }
> = {
  amber: {
    container:
      'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]',
    icon: 'text-[var(--tm-warning)]',
    DefaultIcon: AlertTriangle,
  },
  rose: {
    container:
      'bg-[var(--tm-danger-soft-bg)] border-[var(--tm-danger-soft-border)] text-[var(--tm-danger-text)]',
    icon: 'text-[var(--tm-danger)]',
    DefaultIcon: AlertTriangle,
  },
  sky: {
    container:
      'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)] text-[var(--tm-info-text)]',
    icon: 'text-[var(--tm-info)]',
    DefaultIcon: Info,
  },
  emerald: {
    container:
      'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)]',
    icon: 'text-[var(--tm-success)]',
    DefaultIcon: CheckCircle2,
  },
};

export interface InlineAlertProps {
  tone: AlertTone;
  children: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  id?: string;
  role?: React.AriaRole;
  ariaLive?: 'off' | 'polite' | 'assertive';
  className?: string;
}

export const InlineAlert: React.FC<InlineAlertProps> = ({
  tone,
  children,
  icon,
  action,
  id,
  role = 'status',
  ariaLive,
  className = '',
}) => {
  const palette = ALERT_TONES[tone];
  const DefaultIcon = palette.DefaultIcon;

  return (
    <div
      id={id}
      role={role}
      aria-live={ariaLive}
      className={`tm-enter-fade rounded-[12px] border px-3.5 py-2.5 text-xs leading-relaxed shadow-[var(--tm-shadow-panel)] flex items-center justify-between gap-2.5 flex-wrap ${palette.container} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <span className={`shrink-0 mt-0.5 ${palette.icon}`} aria-hidden="true">
          {icon !== undefined ? icon : <DefaultIcon className="w-4 h-4" />}
        </span>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {action && <div className="flex items-center gap-1.5 shrink-0">{action}</div>}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* EmptyState                                                                 */
/* -------------------------------------------------------------------------- */

const EMPTY_ICON_TONES = {
  sky: {
    badge: 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)] text-[var(--tm-info-text)]',
    halo: 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)]',
  },
  violet: {
    badge: 'bg-[var(--tm-violet-soft-bg)] border-[var(--tm-violet-soft-border)] text-[var(--tm-violet-text)]',
    halo: 'bg-[var(--tm-violet-soft-bg)] border-[var(--tm-violet-soft-border)]',
  },
  slate: {
    badge: 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)]',
    halo: 'bg-[var(--tm-bg-row)] border-[var(--tm-border-subtle)]',
  },
};

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  id?: string;
  tone?: 'sky' | 'violet' | 'slate';
  compact?: boolean;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  id,
  tone = 'sky',
  compact = false,
  className = '',
}) => {
  const palette = EMPTY_ICON_TONES[tone];
  return (
    <div
      id={id}
      className={`tm-enter-scale glass-panel rounded-[16px] text-center space-y-3 ${
        compact ? 'p-4' : 'p-6 my-2.5'
      } ${className}`}
    >
      {icon && (
        <div className="relative inline-flex items-center justify-center mx-auto" aria-hidden="true">
          <span
            className={`absolute -inset-2 rounded-[22px] border opacity-45 blur-[1px] pointer-events-none ${palette.halo}`}
          />
          <div
            className={`relative w-12 h-12 rounded-2xl border flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] ${palette.badge}`}
          >
            {icon}
          </div>
        </div>
      )}
      <div className="space-y-1">
        <p className="text-base font-semibold tracking-tight text-[var(--tm-text-primary)]">
          {title}
        </p>
        {description && (
          <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed max-w-[34ch] mx-auto">
            {description}
          </p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* SectionHeader                                                              */
/* -------------------------------------------------------------------------- */

export interface SectionHeaderProps {
  title: React.ReactNode;
  icon?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  headingLevel?: 'h2' | 'h3';
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  icon,
  subtitle,
  badge,
  action,
  headingLevel = 'h3',
  className = '',
}) => {
  const HeadingTag = headingLevel;
  return (
    <div className={`flex items-start justify-between gap-3 ${className}`}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {icon && (
          <span
            className="shrink-0 mt-0.5 inline-flex items-center justify-center text-[var(--tm-accent-text)] leading-none"
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
            <HeadingTag className="text-[15px] font-semibold text-[var(--tm-text-primary)] tracking-[-0.015em] leading-snug min-w-0 break-words">
              {title}
            </HeadingTag>
            {badge}
          </div>
          {subtitle && (
            <p className="text-[11.5px] text-[var(--tm-text-muted)] leading-snug mt-0.5 break-words">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0 flex items-center gap-1.5">{action}</div>}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* ProgressMeter                                                              */
/* -------------------------------------------------------------------------- */

export type MeterTone = 'sky' | 'emerald' | 'amber' | 'danger' | 'custom';

const METER_TONES: Record<Exclude<MeterTone, 'custom'>, string> = {
  sky: 'tm-meter-fill--sky',
  emerald: 'tm-meter-fill--emerald',
  amber: 'tm-meter-fill--amber',
  danger: 'tm-meter-fill--danger',
};

export interface ProgressMeterProps {
  percent: number | null;
  tone?: MeterTone;
  barClassName?: string;
  heightClass?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Renders a progress meter with zero phantom fill at 0%.
 * Contract: ONLY the inner fill element carries an inline `style={{ width }}`
 * so `[data-limit-account] [style]` count assertions stay exact.
 */
export const ProgressMeter: React.FC<ProgressMeterProps> = ({
  percent,
  tone = 'sky',
  barClassName,
  heightClass = 'h-[4px]',
  ariaLabel,
  className = '',
}) => {
  if (percent === null || !Number.isFinite(percent)) return null;
  const clamped = Math.max(0, Math.min(100, percent));
  const fillClass =
    tone === 'custom'
      ? barClassName || 'tm-meter-fill'
      : barClassName || METER_TONES[tone];

  return (
    <div
      role={ariaLabel ? 'progressbar' : undefined}
      aria-label={ariaLabel}
      aria-valuenow={ariaLabel ? Math.round(clamped) : undefined}
      aria-valuemin={ariaLabel ? 0 : undefined}
      aria-valuemax={ariaLabel ? 100 : undefined}
      aria-hidden={ariaLabel ? undefined : true}
      className={`${heightClass} w-full rounded-full tm-meter-track overflow-hidden ${className}`}
    >
      <div
        data-meter-empty={clamped <= 0 ? 'true' : undefined}
        style={{ width: `${clamped}%` }}
        className={`h-full rounded-full tm-meter-fill transition-[width] duration-[420ms] ease-[var(--tm-ease-spring)] ${fillClass}`}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* DetailsDisclosure                                                          */
/* -------------------------------------------------------------------------- */

export interface DetailsDisclosureProps
  extends Omit<React.DetailsHTMLAttributes<HTMLDetailsElement>, 'children'> {
  summary: React.ReactNode;
  summaryMeta?: React.ReactNode;
  summaryClassName?: string;
  bodyClassName?: string;
  children: React.ReactNode;
  [dataAttr: `data-${string}`]: unknown;
}

export const DetailsDisclosure: React.FC<DetailsDisclosureProps> = ({
  summary,
  summaryMeta,
  summaryClassName = '',
  bodyClassName = '',
  className = '',
  children,
  ...rest
}) => (
  <details {...rest} className={`group ${className}`}>
    <summary
      className={`list-none [&::-webkit-details-marker]:hidden min-h-[44px] py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-[var(--tm-text-primary)] select-none transition-colors duration-150 ${summaryClassName}`}
    >
      <span className="min-w-0 flex-1 flex items-center gap-2">{summary}</span>
      <span className="inline-flex items-center gap-1.5 shrink-0 text-[11.5px] text-[var(--tm-text-muted)]">
        {summaryMeta}
        <ChevronDown
          aria-hidden="true"
          className="w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] group-open:rotate-180 group-open:text-[var(--tm-accent-text)] shrink-0"
        />
      </span>
    </summary>
    <div className={`tm-details-body ${bodyClassName}`}>{children}</div>
  </details>
);

/* -------------------------------------------------------------------------- */
/* MotionSection (Zero inline style — safe everywhere incl. limit accounts)   */
/* -------------------------------------------------------------------------- */

export type MotionStagger = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type MotionVariant = 'up' | 'fade' | 'scale';

const MOTION_VARIANT_CLASSES: Record<MotionVariant, string> = {
  up: 'tm-enter-up',
  fade: 'tm-enter-fade',
  scale: 'tm-enter-scale',
};

const MOTION_STAGGER_CLASSES: Record<MotionStagger, string> = {
  1: 'tm-stagger-1',
  2: 'tm-stagger-2',
  3: 'tm-stagger-3',
  4: 'tm-stagger-4',
  5: 'tm-stagger-5',
  6: 'tm-stagger-6',
  7: 'tm-stagger-7',
  8: 'tm-stagger-8',
};

export interface MotionSectionProps
  extends Omit<React.HTMLAttributes<HTMLElement>, 'style'> {
  as?: 'section' | 'div' | 'article';
  stagger?: MotionStagger;
  variant?: MotionVariant;
  className?: string;
  children?: React.ReactNode;
  [dataAttr: `data-${string}`]: unknown;
}

export const MotionSection: React.FC<MotionSectionProps> = ({
  as = 'section',
  stagger,
  variant = 'up',
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  const motionClass = MOTION_VARIANT_CLASSES[variant];
  const staggerClass = stagger ? MOTION_STAGGER_CLASSES[stagger] : '';
  return (
    <Tag
      {...rest}
      className={`${motionClass}${staggerClass ? ` ${staggerClass}` : ''}${className ? ` ${className}` : ''}`}
    >
      {children}
    </Tag>
  );
};

/* -------------------------------------------------------------------------- */
/* AnimatedCollapse (CSS Grid 0fr -> 1fr, zero inline style)                  */
/* -------------------------------------------------------------------------- */

export interface AnimatedCollapseProps {
  open: boolean;
  className?: string;
  innerClassName?: string;
  id?: string;
  children: React.ReactNode;
}

export const AnimatedCollapse: React.FC<AnimatedCollapseProps> = ({
  open,
  className = '',
  innerClassName = '',
  id,
  children,
}) => (
  <div
    id={id}
    data-open={open ? 'true' : 'false'}
    aria-hidden={!open || undefined}
    className={`tm-collapse ${className}`}
  >
    <div
      className={`tm-collapse-inner ${innerClassName}`}
      inert={!open ? true : undefined}
    >
      {children}
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/* StatusBeacon (Zero inline style)                                           */
/* -------------------------------------------------------------------------- */

export type StatusBeaconTone = 'success' | 'warning' | 'danger' | 'info' | 'muted' | 'accent';

const BEACON_COLORS: Record<StatusBeaconTone, string> = {
  success: 'bg-[var(--tm-success)]',
  warning: 'bg-[var(--tm-warning)]',
  danger: 'bg-[var(--tm-danger)]',
  info: 'bg-[var(--tm-info)]',
  muted: 'bg-[var(--tm-text-subtle)]',
  accent: 'bg-[var(--tm-accent)]',
};

const BEACON_SIZES: Record<'sm' | 'md', string> = {
  sm: 'w-1.5 h-1.5',
  md: 'w-2 h-2',
};

export interface StatusBeaconProps {
  tone: StatusBeaconTone;
  pulse?: boolean;
  size?: 'sm' | 'md';
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export const StatusBeacon: React.FC<StatusBeaconProps> = ({
  tone,
  pulse = false,
  size = 'md',
  id,
  ariaLabel,
  className = '',
}) => {
  const dotColor = BEACON_COLORS[tone];
  const sizeClass = BEACON_SIZES[size];

  return (
    <span
      id={id}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass} ${className}`}
    >
      {pulse && <span className={`tm-beacon-ring ${dotColor}`} />}
      <span className={`relative inline-block rounded-full w-full h-full ${dotColor}`} />
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* Badge (Zero inline style)                                                  */
/* -------------------------------------------------------------------------- */

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'violet';

const BADGE_TONES: Record<BadgeTone, { pill: string; dot: string }> = {
  neutral: {
    pill: 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)]',
    dot: 'bg-[var(--tm-text-muted)]',
  },
  accent: {
    pill: 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)]',
    dot: 'bg-[var(--tm-accent)]',
  },
  success: {
    pill: 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)]',
    dot: 'bg-[var(--tm-success)]',
  },
  warning: {
    pill: 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)] text-[var(--tm-warning-text)]',
    dot: 'bg-[var(--tm-warning)]',
  },
  danger: {
    pill: 'bg-[var(--tm-danger-soft-bg)] border-[var(--tm-danger-soft-border)] text-[var(--tm-danger-text)]',
    dot: 'bg-[var(--tm-danger)]',
  },
  info: {
    pill: 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)] text-[var(--tm-info-text)]',
    dot: 'bg-[var(--tm-info)]',
  },
  violet: {
    pill: 'bg-[var(--tm-violet-soft-bg)] border-[var(--tm-violet-soft-border)] text-[var(--tm-violet-text)]',
    dot: 'bg-[var(--tm-violet)]',
  },
};

const BADGE_SIZES: Record<'xs' | 'sm', string> = {
  xs: 'px-2 py-0.5 text-[11px] leading-tight gap-1',
  sm: 'px-2.5 py-0.5 text-xs leading-tight gap-1.5',
};

export interface BadgeProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'style'> {
  tone?: BadgeTone;
  size?: 'xs' | 'sm';
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
  [dataAttr: `data-${string}`]: unknown;
}

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  size = 'xs',
  dot = false,
  className = '',
  children,
  ...rest
}) => {
  const palette = BADGE_TONES[tone];
  return (
    <span
      {...rest}
      className={`tm-badge inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${BADGE_SIZES[size]} ${palette.pill} ${className}`}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${palette.dot}`}
        />
      )}
      {children}
    </span>
  );
};
