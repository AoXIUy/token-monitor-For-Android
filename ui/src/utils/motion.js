// @ts-check

/**
 * Shared reduced-motion preference helpers and CSS duration parsing.
 * Pure, browser-safe ESM module usable from both React components and Node tests.
 */

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * @typedef {Object} MediaQueryLike
 * @property {boolean} matches
 * @property {(type: string, listener: (event: { matches: boolean }) => void) => void} [addEventListener]
 * @property {(type: string, listener: (event: { matches: boolean }) => void) => void} [removeEventListener]
 * @property {(listener: (event: { matches: boolean }) => void) => void} [addListener]
 * @property {(listener: (event: { matches: boolean }) => void) => void} [removeListener]
 */

/**
 * @typedef {Object} WindowLike
 * @property {(query: string) => MediaQueryLike | null} [matchMedia]
 */

/**
 * Resolve the MediaQueryList for `(prefers-reduced-motion: reduce)` safely.
 * @param {WindowLike | null | undefined} [win]
 * @returns {MediaQueryLike | null}
 */
function getReducedMotionMedia(win) {
  const target = win === undefined ? (typeof window !== 'undefined' ? window : null) : win;
  if (!target || typeof target.matchMedia !== 'function') return null;
  try {
    return target.matchMedia(REDUCED_MOTION_QUERY) || null;
  } catch {
    return null;
  }
}

/**
 * Returns true when the user or OS requests reduced motion.
 * @param {WindowLike | null | undefined} [win]
 * @returns {boolean}
 */
export function prefersReducedMotion(win) {
  return Boolean(getReducedMotionMedia(win)?.matches);
}

/**
 * Returns `'auto'` under reduced motion and `'smooth'` otherwise.
 * @param {WindowLike | null | undefined} [win]
 * @returns {'auto' | 'smooth'}
 */
export function getScrollBehavior(win) {
  return prefersReducedMotion(win) ? 'auto' : 'smooth';
}

/**
 * Scroll an element into view honoring `prefers-reduced-motion`.
 * @param {{ scrollIntoView?: (arg?: ScrollIntoViewOptions) => void } | null | undefined} element
 * @param {Omit<ScrollIntoViewOptions, 'behavior'>} [options]
 * @param {WindowLike | null | undefined} [win]
 */
export function scrollElementIntoView(element, options = {}, win) {
  if (!element || typeof element.scrollIntoView !== 'function') return;
  element.scrollIntoView({
    ...options,
    behavior: getScrollBehavior(win),
  });
}

/**
 * Scroll a container honoring `prefers-reduced-motion`.
 * @param {{ scrollTo?: (options: ScrollToOptions) => void, scrollLeft?: number, scrollTop?: number } | null | undefined} container
 * @param {Omit<ScrollToOptions, 'behavior'>} [options]
 * @param {WindowLike | null | undefined} [win]
 */
export function scrollContainerTo(container, options = {}, win) {
  if (!container) return;
  if (typeof container.scrollTo === 'function') {
    container.scrollTo({
      ...options,
      behavior: getScrollBehavior(win),
    });
    return;
  }
  if (typeof options.left === 'number') container.scrollLeft = options.left;
  if (typeof options.top === 'number') container.scrollTop = options.top;
}

/**
 * Subscribe to runtime changes of `(prefers-reduced-motion: reduce)`.
 * @param {(reduced: boolean) => void} listener
 * @param {WindowLike | null | undefined} [win]
 * @returns {() => void}
 */
export function subscribeReducedMotion(listener, win) {
  const mql = getReducedMotionMedia(win);
  if (!mql || typeof listener !== 'function') return () => {};
  /** @param {{ matches: boolean }} event */
  const handler = (event) => {
    listener(Boolean(event?.matches ?? mql.matches));
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', handler);
    return () => {
      try {
        mql.removeEventListener?.('change', handler);
      } catch {
        // Ignore teardown errors on detached contexts
      }
    };
  }
  if (typeof mql.addListener === 'function') {
    mql.addListener(handler);
    return () => {
      try {
        mql.removeListener?.(handler);
      } catch {
        // Ignore teardown errors on detached contexts
      }
    };
  }
  return () => {};
}

/**
 * Parse a CSS time value (`260ms` or `0.26s`) into milliseconds.
 * Falls back cleanly when the value is empty, non-positive, or invalid.
 * @param {unknown} raw
 * @param {number} fallbackMs
 * @returns {number}
 */
export function parseCssDurationMs(raw, fallbackMs) {
  if (typeof raw !== 'string') return fallbackMs;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return fallbackMs;
  const match = /^(\d+(?:\.\d+)?|\.\d+)(ms|s)$/.exec(trimmed);
  if (!match) return fallbackMs;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value < 0) return fallbackMs;
  return match[2] === 's' ? Math.round(value * 1000) : Math.round(value);
}
