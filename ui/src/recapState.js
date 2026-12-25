// @ts-check

const YEAR_RE = /^20\d{2}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SCOPE_KEYS = 32;
const MAX_YEARS_PER_SCOPE = 8;
const BROWSER_RECAP_PREFS_KEY = 'tokenMonitor.android.recapPrefs.v1';

/** @param {unknown} raw @returns {string} */
function sanitizeYear(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  return YEAR_RE.test(clean) ? clean : '';
}

/** @param {unknown} raw @returns {import('./types/monitor').RecapPrefs} */
export function sanitizeRecapPrefs(raw) {
  /** @type {Record<string, Record<string, import('./types/monitor').RecapYearNote>>} */
  const yearNotes = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = /** @type {Record<string, unknown>} */ (raw);
    const rawNotes = obj.yearNotes;
    if (rawNotes && typeof rawNotes === 'object' && !Array.isArray(rawNotes)) {
      let scopeCount = 0;
      for (const [scopeKey, scopeVal] of Object.entries(/** @type {Record<string, unknown>} */ (rawNotes))) {
        if (scopeCount >= MAX_SCOPE_KEYS) break;
        if (!scopeKey || FORBIDDEN_KEYS.has(scopeKey) || scopeKey.length > 160) continue;
        if (!scopeVal || typeof scopeVal !== 'object' || Array.isArray(scopeVal)) continue;
        /** @type {Record<string, import('./types/monitor').RecapYearNote>} */
        const cleanScope = {};
        let yearCount = 0;
        for (const [rawYear, rawNote] of Object.entries(/** @type {Record<string, unknown>} */ (scopeVal))) {
          if (yearCount >= MAX_YEARS_PER_SCOPE) break;
          const yearKey = sanitizeYear(rawYear);
          if (!yearKey || !rawNote || typeof rawNote !== 'object' || Array.isArray(rawNote)) continue;
          const noteObj = /** @type {Record<string, unknown>} */ (rawNote);
          const lastDay = typeof noteObj.lastDay === 'string' ? noteObj.lastDay.trim() : '';
          if (!DAY_RE.test(lastDay)) continue;
          const rawConc = Number(noteObj.maxConcurrent);
          const maxConcurrent = Number.isFinite(rawConc) && rawConc > 0
            ? Math.min(100_000, Math.round(rawConc))
            : 0;
          const rawLongest = Number(noteObj.longestMs);
          const longestMs = Number.isFinite(rawLongest) && rawLongest > 0 ? rawLongest : 0;
          cleanScope[yearKey] = { lastDay, maxConcurrent, longestMs };
          yearCount += 1;
        }
        if (yearCount > 0) {
          yearNotes[scopeKey] = cleanScope;
          scopeCount += 1;
        }
      }
    }
    return {
      seenYear: sanitizeYear(obj.seenYear),
      laterYear: sanitizeYear(obj.laterYear),
      yearNotes,
    };
  }
  return { seenYear: '', laterYear: '', yearNotes: {} };
}

/** @param {unknown} [prefs] @returns {import('./types/monitor').RecapState} */
export function createInitialRecapState(prefs = null) {
  return {
    loading: false,
    requestId: '',
    historyRevision: '',
    history: null,
    error: '',
    prefs: sanitizeRecapPrefs(prefs),
    cardExport: {
      requestId: '',
      busy: false,
      mode: '',
      ok: null,
      message: '',
    },
  };
}

/**
 * @param {import('./types/monitor').RecapState} state
 * @param {{ requestId: string }} query
 * @returns {import('./types/monitor').RecapState}
 */
export function beginRecapHistoryQuery(state, { requestId }) {
  return {
    ...state,
    loading: true,
    requestId: String(requestId || ''),
    error: '',
  };
}

/**
 * @param {import('./types/monitor').RecapState} state
 * @param {Record<string, unknown>} message
 * @returns {import('./types/monitor').RecapState}
 */
export function receiveRecapHistoryResult(state, message) {
  const requestId = typeof message.requestId === 'string' ? message.requestId : '';
  if (state.requestId && requestId && requestId !== state.requestId) return state;
  const error = typeof message.error === 'string' ? message.error.trim() : '';
  if (error) {
    return {
      ...state,
      loading: false,
      error,
    };
  }
  const data = message.data && typeof message.data === 'object' && !Array.isArray(message.data)
    ? /** @type {import('./types/monitor').RecapHistoryPayload} */ (message.data)
    : null;
  if (!data) {
    return {
      ...state,
      loading: false,
      error: 'read_failed',
    };
  }
  return {
    ...state,
    loading: false,
    historyRevision: typeof message.historyRevision === 'string'
      ? message.historyRevision
      : state.historyRevision,
    history: data,
    error: '',
  };
}

/** @param {import('./types/monitor').RecapState} state @returns {import('./types/monitor').RecapState} */
export function pauseRecapHistoryLoading(state) {
  if (!state.loading && !state.cardExport.busy) return state;
  return {
    ...state,
    loading: false,
    cardExport: state.cardExport.busy ? { ...state.cardExport, busy: false } : state.cardExport,
  };
}

/**
 * @param {import('./types/monitor').RecapState} state
 * @param {{ requestId: string, mode: 'save' | 'share' }} query
 * @returns {import('./types/monitor').RecapState}
 */
export function beginRecapCardExport(state, { requestId, mode }) {
  return {
    ...state,
    cardExport: {
      requestId: String(requestId || ''),
      busy: true,
      mode: mode === 'share' ? 'share' : 'save',
      ok: null,
      message: '',
    },
  };
}

/**
 * @param {import('./types/monitor').RecapState} state
 * @param {Record<string, unknown>} message
 * @returns {import('./types/monitor').RecapState}
 */
export function receiveRecapCardExportResult(state, message) {
  const requestId = typeof message.requestId === 'string' ? message.requestId : '';
  if (state.cardExport.requestId && requestId && requestId !== state.cardExport.requestId) return state;
  const mode = message.mode === 'share' ? 'share' : 'save';
  return {
    ...state,
    cardExport: {
      requestId,
      busy: false,
      mode,
      ok: message.ok === true,
      message: typeof message.message === 'string' ? message.message.slice(0, 200) : '',
    },
  };
}

/** @param {string} connectionUrl @param {string} deviceId */
export function recapNotesScopeKey(connectionUrl, deviceId) {
  const scope = String(connectionUrl || 'local').trim().slice(0, 100);
  const dev = String(deviceId || 'all').trim().slice(0, 56) || 'all';
  return `${scope}:${dev}`;
}

/**
 * Select either the full fleet history or a single device's history from `/api/history`.
 * @param {import('./types/monitor').RecapHistoryPayload | null | undefined} history
 * @param {string} deviceId
 * @returns {import('./types/monitor').RecapHistoryPayload | null}
 */
export function selectScopedRecapHistory(history, deviceId) {
  if (!history || typeof history !== 'object') return null;
  const target = String(deviceId || '').trim();
  if (!target || target === 'all') return history;
  const match = Array.isArray(history.deviceHistories)
    ? history.deviceHistories.find((entry) => String(entry?.deviceId || entry?.id || '').trim() === target)
    : null;
  return match?.history || null;
}

/**
 * Record lifetime concurrency / longest-run year notes into `RecapPrefs`, matching upstream `noteYear`.
 * Returns `prefs` unchanged if nothing new was noted.
 * @param {import('./types/monitor').RecapPrefs} prefs
 * @param {import('./types/monitor').RecapHistoryPayload | null | undefined} history
 * @param {string} connectionUrl
 * @param {(history: unknown, kept?: Record<string, import('./types/monitor').RecapYearNote>) => Record<string, import('./types/monitor').RecapYearNote>} noteYear
 * @returns {import('./types/monitor').RecapPrefs}
 */
export function mergeRecapYearNotes(prefs, history, connectionUrl, noteYear) {
  if (!history || typeof noteYear !== 'function') return prefs;
  const clean = sanitizeRecapPrefs(prefs);
  const nextNotes = { ...clean.yearNotes };
  let changed = false;
  const entries = [
    { deviceId: 'all', history },
    ...(Array.isArray(history.deviceHistories)
      ? history.deviceHistories.map((d) => ({
          deviceId: String(d?.deviceId || d?.id || '').trim(),
          history: d?.history || null,
        }))
      : []),
  ];
  for (const item of entries) {
    if (!item.deviceId || !item.history) continue;
    const key = recapNotesScopeKey(connectionUrl, item.deviceId);
    const kept = nextNotes[key];
    const updated = noteYear(item.history, kept);
    if (!updated || updated === kept) continue;
    nextNotes[key] = updated;
    changed = true;
  }
  return changed ? sanitizeRecapPrefs({ ...clean, yearNotes: nextNotes }) : prefs;
}

/**
 * Adapt MonitorModel.sessions(allTimePeriod) rows into the shape expected by `TokenMonitorRecapModel.buildRecapSnapshot`.
 * @param {import('./types/monitor').MonitorStats | null | undefined} stats
 * @param {string} deviceId
 * @param {{ sessions?: (period: any, query?: string) => any[] } | null | undefined} model
 * @returns {any[]}
 */
export function buildRecapSessions(stats, deviceId, model) {
  if (!stats || !model || typeof model.sessions !== 'function') return [];
  const target = String(deviceId || '').trim();
  const device = target ? (stats.devices || []).find((d) => d.deviceId === target) : null;
  if (target && !device) return [];
  const allTimePeriod = (device || stats).periods?.allTime || null;
  if (!allTimePeriod?.sessions) return [];
  return model.sessions(allTimePeriod, '').map((row) => ({
    ...row,
    titled: Boolean(typeof row.title === 'string' && row.title.trim()),
    backgroundReview: row.sessionKind === 'background-review',
    grokBot: Boolean(row.grokBot || /^grok:bot:/i.test(String(row.key || ''))),
  }));
}

/**
 * Determine whether the year-end recap invitation card should appear on Overview.
 * Mirrors upstream #2272: active from Dec 15 through Jan 31 when the target year
 * has a complete calendar and at least 7 active days, and has not been seen/dismissed.
 * @param {{
 *   history: import('./types/monitor').RecapHistoryPayload | null | undefined,
 *   historyPreview?: import('./types/monitor').MonitorStats['historyPreview'],
 *   prefs: import('./types/monitor').RecapPrefs,
 *   now?: Date,
 *   buildRecapSnapshot?: (history: unknown, options?: Record<string, unknown>) => any,
 * }} options
 * @returns {{ year: string } | null}
 */
export function computeRecapInvite({ history, historyPreview, prefs, now = new Date(), buildRecapSnapshot }) {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const inSeason = (month === 12 && day >= 15) || month === 1;
  if (!inSeason) return null;
  const targetYear = String(month === 1 ? now.getFullYear() - 1 : now.getFullYear());
  if (prefs?.seenYear === targetYear) return null;
  const todayKey = `${now.getFullYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (history && typeof buildRecapSnapshot === 'function') {
    const snap = buildRecapSnapshot(history, { todayKey, rangeId: targetYear });
    if (snap?.hasData && snap.isYear && snap.rangeId === targetYear && snap.activeDays >= 7) {
      return { year: targetYear };
    }
    return null;
  }
  // Lightweight pre-fetch heuristic before `/api/history` is loaded:
  // only show when historyPreview reports >= 7 active days (or complete lifetime >= 7).
  const preview = historyPreview;
  if (!preview) return null;
  const completeLifetime = preview.summary?.activeDaysComplete === true && Number(preview.summary?.activeDays || 0) >= 7;
  const previewYearDays = (preview.daily || []).filter(
    (row) => String(row?.date || '').startsWith(targetYear) && Number(row?.tokens || 0) > 0,
  ).length;
  if (completeLifetime || previewYearDays >= 7) {
    return { year: targetYear };
  }
  return null;
}

/** @returns {import('./types/monitor').RecapPrefs | null} */
export function readInitialNativeRecapPrefs() {
  if (typeof window === 'undefined' || typeof window.HubNative?.initialRecapPrefs !== 'function') return null;
  try {
    const raw = window.HubNative.initialRecapPrefs();
    if (!raw) return null;
    return sanitizeRecapPrefs(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** @returns {import('./types/monitor').RecapPrefs} */
export function loadBrowserRecapPrefs() {
  if (typeof window === 'undefined') return sanitizeRecapPrefs(null);
  try {
    const raw = window.localStorage?.getItem(BROWSER_RECAP_PREFS_KEY);
    return raw ? sanitizeRecapPrefs(JSON.parse(raw)) : sanitizeRecapPrefs(null);
  } catch {
    return sanitizeRecapPrefs(null);
  }
}

/** @param {import('./types/monitor').RecapPrefs} prefs */
export function saveBrowserRecapPrefs(prefs) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(BROWSER_RECAP_PREFS_KEY, JSON.stringify(sanitizeRecapPrefs(prefs)));
  } catch {
    // Ignore restricted browser storage
  }
}
