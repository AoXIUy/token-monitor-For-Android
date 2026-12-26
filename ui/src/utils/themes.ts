import type { ThemeId, ThemePreference } from '../types/monitor';
import {
  DEFAULT_THEME_PREFERENCE,
  isLightTheme,
  resolveThemeId,
  sanitizeThemePreference,
  THEME_IDS,
  THEME_PREFERENCES,
} from '../nativeState';
import {
  parseCssDurationMs,
  prefersReducedMotion,
  subscribeReducedMotion,
} from './motion';

export {
  DEFAULT_THEME_PREFERENCE,
  isLightTheme,
  resolveThemeId,
  sanitizeThemePreference,
  THEME_IDS,
  THEME_PREFERENCES,
};
export type { ThemeId, ThemePreference };

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  polarityLabel: string;
  swatches: {
    canvas: string;
    surface: string;
    hero: string;
    border: string;
    textPrimary: string;
    textMuted: string;
    accent: string;
    accentSecondary: string;
    accentGradient?: string;
  };
}

export const THEME_CATALOG: readonly ThemeMeta[] = [
  {
    id: 'obsidian',
    name: '深空遥测',
    subtitle: 'Obsidian',
    isLight: false,
    polarityLabel: '深色',
    swatches: {
      canvas: '#090C10',
      surface: '#12161C',
      hero: '#141920',
      border: 'rgba(232, 238, 244, 0.14)',
      textPrimary: '#EEF5FB',
      textMuted: '#9AA5B4',
      accent: '#B7EAD4',
      accentSecondary: '#73BDF5',
      accentGradient: 'linear-gradient(90deg, #B7EAD4 0%, #8FD9BE 100%)',
    },
  },
  {
    id: 'daylight',
    name: '晴空纸韵',
    subtitle: 'Daylight',
    isLight: true,
    polarityLabel: '浅色',
    swatches: {
      canvas: '#F4F6F9',
      surface: '#FFFFFF',
      hero: '#FFFFFF',
      border: 'rgba(24, 28, 36, 0.12)',
      textPrimary: '#1F1E1C',
      textMuted: '#54524E',
      accent: '#1D63B0',
      accentSecondary: '#18794E',
      accentGradient: 'linear-gradient(90deg, #1D63B0 0%, #18794E 100%)',
    },
  },
  {
    id: 'amber',
    name: '琥珀终端',
    subtitle: 'Amber',
    isLight: false,
    polarityLabel: '深色',
    swatches: {
      canvas: '#0D0B09',
      surface: '#15120F',
      hero: '#181410',
      border: 'rgba(255, 238, 214, 0.14)',
      textPrimary: '#FAF5EE',
      textMuted: '#A39689',
      accent: '#F59E0B',
      accentSecondary: '#FB923C',
      accentGradient: 'linear-gradient(90deg, #F59E0B 0%, #FB923C 100%)',
    },
  },
  {
    id: 'emerald',
    name: '翠影幽境',
    subtitle: 'Emerald',
    isLight: false,
    polarityLabel: '深色',
    swatches: {
      canvas: '#060E0C',
      surface: '#0D1714',
      hero: '#0F1C18',
      border: 'rgba(204, 251, 241, 0.14)',
      textPrimary: '#EFFCF7',
      textMuted: '#8CAEA2',
      accent: '#5EEAD4',
      accentSecondary: '#B7EAD4',
      accentGradient: 'linear-gradient(90deg, #5EEAD4 0%, #B7EAD4 100%)',
    },
  },
  {
    id: 'nebula',
    name: '暮霞紫境',
    subtitle: 'Nebula',
    isLight: false,
    polarityLabel: '深色',
    swatches: {
      canvas: '#090914',
      surface: '#121223',
      hero: '#151529',
      border: 'rgba(233, 213, 255, 0.15)',
      textPrimary: '#F4F3FF',
      textMuted: '#9694BC',
      accent: '#B394F4',
      accentSecondary: '#73BDF5',
      accentGradient: 'linear-gradient(90deg, #B394F4 0%, #73BDF5 100%)',
    },
  },
  {
    id: 'frost',
    name: '冰川薄雾',
    subtitle: 'Frost',
    isLight: true,
    polarityLabel: '浅色',
    swatches: {
      canvas: '#EBF1F8',
      surface: '#F8FBFF',
      hero: '#F8FBFF',
      border: 'rgba(14, 27, 46, 0.12)',
      textPrimary: '#0E1B2E',
      textMuted: '#4C607D',
      accent: '#4F46E5',
      accentSecondary: '#18794E',
      accentGradient: 'linear-gradient(90deg, #4F46E5 0%, #0D9488 100%)',
    },
  },
];

const THEME_BY_ID: Record<ThemeId, ThemeMeta> = Object.fromEntries(
  THEME_CATALOG.map((meta) => [meta.id, meta]),
) as Record<ThemeId, ThemeMeta>;

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEME_BY_ID[id] || THEME_BY_ID.obsidian;
}

export function detectBrowserSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export const THEME_TRANSITION_MS = 260;
let themeTransitionTimer: number | null = null;
let reducedMotionUnsubscribe: (() => void) | null = null;

function clearThemeTransition(root?: HTMLElement): void {
  if (themeTransitionTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(themeTransitionTimer);
    themeTransitionTimer = null;
  }
  if (reducedMotionUnsubscribe) {
    reducedMotionUnsubscribe();
    reducedMotionUnsubscribe = null;
  }
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : null);
  target?.classList.remove('tm-theme-transitioning');
}

export function readThemeTransitionMs(root?: HTMLElement): number {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return THEME_TRANSITION_MS;
  }
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target) return THEME_TRANSITION_MS;
  const raw = window.getComputedStyle(target).getPropertyValue('--tm-dur-theme');
  return parseCssDurationMs(raw, THEME_TRANSITION_MS);
}

export function applyDocumentTheme(resolvedId: ThemeId, animate = false): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const light = isLightTheme(resolvedId);
  const colorMode = light ? 'light' : 'dark';
  const previous = root.dataset.theme;
  const changed = previous !== resolvedId;
  const shouldAnimate =
    animate &&
    Boolean(previous) &&
    changed &&
    typeof window !== 'undefined' &&
    !prefersReducedMotion();

  if (shouldAnimate) {
    const durationMs = readThemeTransitionMs(root);
    if (durationMs > 0) {
      if (themeTransitionTimer !== null) window.clearTimeout(themeTransitionTimer);
      root.classList.add('tm-theme-transitioning');
      if (!reducedMotionUnsubscribe) {
        reducedMotionUnsubscribe = subscribeReducedMotion((reduced) => {
          if (reduced) clearThemeTransition(root);
        });
      }
      themeTransitionTimer = window.setTimeout(() => {
        clearThemeTransition(root);
      }, durationMs);
    } else {
      clearThemeTransition(root);
    }
  } else if (changed || prefersReducedMotion()) {
    // Only clear an active transition on an un-animated theme change or reduced motion;
    // a follow-up React effect syncing the already-applied theme must not cancel it early.
    clearThemeTransition(root);
  }

  root.dataset.theme = resolvedId;
  root.dataset.colorMode = colorMode;

  const meta =
    document.getElementById('tm-color-scheme') ||
    document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', colorMode);
  }
}
