import React from 'react';
import { Check, Monitor, Palette, Sparkles } from 'lucide-react';
import type { ThemeId, ThemePreference } from '../types/monitor';
import { getThemeMeta, resolveThemeId, THEME_CATALOG } from '../utils/themes';
import { Badge, MotionSection, SectionHeader, ToggleSwitch } from './ui/Primitives';

interface ThemeStudioCardProps {
  themePreference: ThemePreference;
  systemDark: boolean;
  onSelectTheme: (next: ThemePreference) => void;
}

export const ThemeStudioCard: React.FC<ThemeStudioCardProps> = ({
  themePreference,
  systemDark,
  onSelectTheme,
}) => {
  const isAuto = themePreference === 'auto';
  const resolvedId: ThemeId = resolveThemeId(themePreference, systemDark);
  const resolvedMeta = getThemeMeta(resolvedId);

  return (
    <MotionSection
      id="theme-studio"
      stagger={3}
      className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-4"
    >
      <SectionHeader
        headingLevel="h2"
        icon={
          <span className="tm-icon-badge w-9 h-9">
            <Palette className="w-4 h-4" />
          </span>
        }
        title="外观主题"
        subtitle={
          isAuto
            ? `跟随系统 · 当前解析：${resolvedMeta.name}（${resolvedMeta.polarityLabel}）`
            : `当前主题：${resolvedMeta.name}（${resolvedMeta.polarityLabel}）`
        }
        badge={
          <Badge tone="accent">
            <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>6 套配色</span>
          </Badge>
        }
      />

      <div className="rounded-[13px] px-3.5 py-2.5 bg-[var(--tm-bg-row)] border border-[var(--tm-border-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-[8px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] flex items-center justify-center text-[var(--tm-text-secondary)] shrink-0 mt-0.5"
          >
            <Monitor className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-semibold text-[var(--tm-text-primary)]">跟随系统外观</h3>
            <p className="text-[11.5px] text-[var(--tm-text-muted)] mt-0.5 leading-snug">
              {isAuto
                ? `当前解析：${resolvedMeta.name}（系统${systemDark ? '深色' : '浅色'}）`
                : '开启后自动随系统切换深空遥测与晴空纸韵'}
            </p>
          </div>
        </div>
        <ToggleSwitch
          id="theme-auto"
          checked={isAuto}
          onChange={(checked) => onSelectTheme(checked ? 'auto' : resolvedId)}
          ariaLabel="跟随系统外观"
        />
      </div>

      <div
        role="group"
        aria-label="选择外观主题"
        className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
      >
        {THEME_CATALOG.map((meta) => {
          const isExplicitSelected = !isAuto && themePreference === meta.id;
          const isAutoResolved = isAuto && resolvedId === meta.id;
          const isActive = isExplicitSelected || isAutoResolved;
          const { swatches } = meta;

          return (
            <button
              key={meta.id}
              type="button"
              data-theme-option={meta.id}
              aria-pressed={isActive}
              onClick={() => onSelectTheme(meta.id)}
              className={`tm-pressable group relative rounded-[14px] p-2.5 text-left border flex flex-col gap-2 min-h-[116px] ${
                isActive
                  ? 'bg-[var(--tm-bg-surface-elevated)] border-[var(--tm-accent)] ring-1 ring-[var(--tm-accent)] shadow-[var(--tm-shadow-panel-hover)]'
                  : 'bg-[var(--tm-bg-row)] hover:bg-[var(--tm-bg-row-hover)] border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)]'
              }`}
            >
              {/* Miniature Live Dashboard Wireframe Thumbnail (uses each theme's literal palette) */}
              <div
                aria-hidden="true"
                style={{
                  backgroundColor: swatches.canvas,
                  borderColor: swatches.border,
                }}
                className="w-full rounded-[10px] border p-2 space-y-1.5 overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
              >
                {/* Mini top chrome bar with sigma dot & status pill */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <span
                      style={{
                        background: swatches.accentGradient || swatches.accent,
                      }}
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                    />
                    <span
                      style={{ backgroundColor: swatches.textPrimary, opacity: 0.78 }}
                      className="w-8 h-1.5 rounded-full"
                    />
                  </div>
                  <span
                    style={{
                      backgroundColor: swatches.surface,
                      borderColor: swatches.border,
                    }}
                    className="w-6 h-2 rounded-full border flex items-center px-0.5"
                  >
                    <span
                      style={{ backgroundColor: swatches.accent }}
                      className="w-1 h-1 rounded-full"
                    />
                  </span>
                </div>

                {/* Mini hero telemetry card */}
                <div
                  style={{
                    backgroundColor: swatches.hero,
                    borderColor: swatches.border,
                  }}
                  className="rounded-[7px] border p-1.5 flex items-center justify-between gap-1"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div
                      style={{ backgroundColor: swatches.textPrimary }}
                      className="w-9 h-2 rounded-full"
                    />
                    <div
                      style={{ backgroundColor: swatches.textMuted, opacity: 0.72 }}
                      className="w-6 h-1 rounded-full"
                    />
                    <div
                      style={{
                        background: swatches.accentGradient || swatches.accent,
                        opacity: 0.85,
                      }}
                      className="w-10 h-1 rounded-full"
                    />
                  </div>
                  <div
                    className="size-6 shrink-0 rounded-full border-[3.5px]"
                    style={{
                      borderColor: swatches.accent,
                      borderTopColor: swatches.accentSecondary,
                    }}
                  />
                </div>

                {/* Two mini KPI tiles */}
                <div className="grid grid-cols-2 gap-1">
                  <div
                    style={{
                      backgroundColor: swatches.surface,
                      borderColor: swatches.border,
                    }}
                    className="h-3.5 rounded-[5px] border px-1 flex items-center"
                  >
                    <span
                      style={{ backgroundColor: swatches.textMuted, opacity: 0.62 }}
                      className="w-6 h-1 rounded-full"
                    />
                  </div>
                  <div
                    style={{
                      backgroundColor: swatches.surface,
                      borderColor: swatches.border,
                    }}
                    className="h-3.5 rounded-[5px] border px-1 flex items-center"
                  >
                    <span
                      style={{ backgroundColor: swatches.accent, opacity: 0.8 }}
                      className="w-5 h-1 rounded-full"
                    />
                  </div>
                </div>
              </div>

              {/* Theme Name, Polarity Pill & Active Checkmark */}
              <div className="flex items-center justify-between gap-1.5 px-0.5 mt-auto">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--tm-text-primary)] truncate">
                    {meta.name}
                  </div>
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="inline-flex items-center px-1.5 py-[1px] rounded-full bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] text-[10px] font-medium text-[var(--tm-text-muted)] leading-tight shrink-0">
                      {meta.polarityLabel}
                    </span>
                    {isAutoResolved && (
                      <span className="text-[10px] font-medium text-[var(--tm-accent-text)] truncate">
                        系统
                      </span>
                    )}
                  </div>
                </div>

                {isActive && (
                  <span
                    key={`${meta.id}-active`}
                    aria-hidden="true"
                    className="tm-pop-in w-5 h-5 rounded-full bg-[var(--tm-accent)] text-[var(--tm-text-inverse)] flex items-center justify-center shrink-0 shadow-[0_2px_8px_-2px_var(--tm-accent)]"
                  >
                    <Check className="w-3 h-3 stroke-[2.75]" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </MotionSection>
  );
};
