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
    className={`inline-flex items-center gap-2 min-h-[44px] shrink-0 select-none ${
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
      className={`w-10 h-[22px] rounded-full transition-colors duration-200 relative inline-block shrink-0 border peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--tm-focus-ring)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--tm-bg-surface)] ${
        checked
          ? '[background-image:var(--tm-accent-gradient)] border-transparent'
          : 'bg-[var(--tm-track-bg)] border-[var(--tm-border-default)]'
      } ${disabled ? 'opacity-45' : ''}`}
    >
      <span
        className={`w-4 h-4 rounded-full border shadow-xs absolute top-[2px] left-[2px] transition-transform duration-200 ${
          checked
            ? 'translate-x-[18px] bg-[var(--tm-text-inverse)] border-black/15'
            : 'translate-x-0 bg-[var(--tm-text-secondary)] border-black/10'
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
  <div className={`relative flex items-center ${className}`}>
    <Search
      aria-hidden="true"
      className="w-4 h-4 text-[var(--tm-text-muted)] absolute left-3.5 pointer-events-none"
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
      className={`w-full min-h-[44px] pl-10 pr-10 py-1.5 rounded-[13px] glass-inset text-[13px] text-[var(--tm-text-primary)] placeholder:text-[var(--tm-text-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-focus-ring)] focus-visible:border-[var(--tm-border-accent)] transition-colors ${inputClassName}`}
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label={clearAriaLabel}
        className="w-10 h-10 flex items-center justify-center absolute right-0 text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] active:scale-95 rounded-[8px] transition-all"
      >
        <X className="w-3.5 h-3.5" />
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
        isSm ? 'p-[3px] rounded-[10px] gap-0.5' : 'p-[3px] rounded-[14px] gap-0.5'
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
            isSm ? 'rounded-[7px]' : 'rounded-[10px]'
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
                ? `min-h-[36px] rounded-[7px] text-xs ${isFullWidth ? 'px-1' : 'px-2.5'}`
                : 'min-h-[40px] px-2 rounded-[10px] text-xs'
            } font-semibold border transition-colors duration-150 whitespace-nowrap inline-flex items-center justify-center gap-1 active:scale-[0.98] disabled:opacity-45 ${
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

export function useCopyFeedback(durationMs = 1600) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string, key = 'default'): Promise<boolean> => {
      const ok = await copyTextToClipboard(text);
      if (!ok) return false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setCopiedKey(key);
      timerRef.current = window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
        timerRef.current = null;
      }, durationMs);
      return true;
    },
    [durationMs],
  );

  const isCopied = useCallback((key = 'default') => copiedKey === key, [copiedKey]);

  return { copiedKey, isCopied, copy };
}

export interface CopyButtonProps {
  text: string;
  ariaLabel: string;
  label?: string;
  copiedLabel?: string;
  durationMs?: number;
  disabled?: boolean;
  id?: string;
  className?: string;
  onCopied?: () => void;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  text,
  ariaLabel,
  label = '复制',
  copiedLabel = '已复制',
  durationMs = 1600,
  disabled = false,
  id,
  className = '',
  onCopied,
}) => {
  const { isCopied, copy } = useCopyFeedback(durationMs);
  const copied = isCopied('btn');

  return (
    <button
      id={id}
      type="button"
      disabled={disabled || !text}
      aria-label={ariaLabel}
      onClick={async () => {
        const ok = await copy(text, 'btn');
        if (ok) onCopied?.();
      }}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 py-1.5 rounded-[9px] border text-[11.5px] font-semibold transition-all active:scale-[0.97] disabled:opacity-40 shrink-0 whitespace-nowrap ${
        copied
          ? 'bg-[var(--tm-success-soft-bg)] border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)]'
          : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-accent-soft-bg)] border-[var(--tm-border-default)] hover:border-[var(--tm-accent-soft-border)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-accent-text)]'
      } ${className}`}
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-[var(--tm-success)] shrink-0" aria-hidden="true" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </button>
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
      className={`rounded-[10px] border px-3.5 py-2.5 text-xs leading-relaxed flex items-center justify-between gap-2.5 flex-wrap ${palette.container} ${className}`}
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
  sky: 'bg-[var(--tm-info-soft-bg)] border-[var(--tm-info-soft-border)] text-[var(--tm-info-text)]',
  violet:
    'bg-[var(--tm-violet-soft-bg)] border-[var(--tm-violet-soft-border)] text-[var(--tm-violet-text)]',
  slate:
    'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)]',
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
}) => (
  <div
    id={id}
    className={`glass-panel rounded-[14px] text-center space-y-2.5 ${
      compact ? 'p-4' : 'p-6 my-2.5'
    } ${className}`}
  >
    {icon && (
      <div
        className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto ${EMPTY_ICON_TONES[tone]}`}
        aria-hidden="true"
      >
        {icon}
      </div>
    )}
    <div className="space-y-1">
      <p className="text-base font-semibold text-[var(--tm-text-primary)]">{title}</p>
      {description && (
        <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed">{description}</p>
      )}
    </div>
    {action && <div className="pt-1">{action}</div>}
  </div>
);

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
    <div className={`flex items-start justify-between gap-2.5 ${className}`}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {icon && (
          <span className="shrink-0 mt-0.5 text-[var(--tm-accent-text)]" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
            <HeadingTag className="text-[15px] font-semibold text-[var(--tm-text-primary)] tracking-tight min-w-0 break-words">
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
        className={`h-full rounded-full tm-meter-fill transition-[width] duration-300 ${fillClass}`}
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
      className={`list-none [&::-webkit-details-marker]:hidden min-h-[44px] py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-[var(--tm-text-primary)] select-none ${summaryClassName}`}
    >
      <span className="min-w-0 flex-1 flex items-center gap-2">{summary}</span>
      <span className="inline-flex items-center gap-1.5 shrink-0 text-[11.5px] text-[var(--tm-text-muted)]">
        {summaryMeta}
        <ChevronDown
          aria-hidden="true"
          className="w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-150 group-open:rotate-180 group-open:text-[var(--tm-accent-text)] shrink-0"
        />
      </span>
    </summary>
    <div className={bodyClassName}>{children}</div>
  </details>
);
