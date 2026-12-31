// @ts-check
import { receiveConversation } from './conversationState.js';
import { createInitialReportsState, receiveReportDetail, receiveReportsList } from './reportsState.js';
import {
  createInitialAgManagerState,
  receiveAgManagerError,
  receiveAgManagerResult,
} from './agManagerState.js';
import {
  createInitialSystemMonitorState,
  pauseSystemMonitorLoading,
  receiveSystemMonitorResult,
} from './systemMonitorState.js';
import {
  createInitialFixedRangeState,
  pauseFixedRangeLoading,
  receiveFixedRangeResult,
  sanitizePeriodTabOrder,
} from './fixedRangeState.js';
import {
  createInitialAllTimeProjectsState,
  pauseAllTimeProjectsLoading,
  receiveAllTimeProjectsResult,
} from './allTimeProjectsState.js';
import {
  createInitialRecapState,
  pauseRecapHistoryLoading,
  receiveRecapCardExportResult,
  receiveRecapHistoryResult,
  sanitizeRecapPrefs,
} from './recapState.js';

/** @type {readonly import('./types/monitor').ThemeId[]} */
export const THEME_IDS = Object.freeze(['obsidian', 'daylight', 'amber', 'emerald', 'nebula', 'frost']);
/** @type {readonly import('./types/monitor').ThemePreference[]} */
export const THEME_PREFERENCES = Object.freeze([...THEME_IDS, 'auto']);
/** @type {import('./types/monitor').ThemePreference} */
export const DEFAULT_THEME_PREFERENCE = 'obsidian';

/** @param {unknown} value @returns {import('./types/monitor').ThemePreference | null} */
function parseThemePreference(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return THEME_PREFERENCES.includes(/** @type {import('./types/monitor').ThemePreference} */ (normalized))
    ? /** @type {import('./types/monitor').ThemePreference} */ (normalized)
    : null;
}

/** @param {unknown} raw @returns {import('./types/monitor').ThemePreference} */
export function sanitizeThemePreference(raw) {
  return parseThemePreference(raw) ?? DEFAULT_THEME_PREFERENCE;
}

/**
 * @param {unknown} pref
 * @param {boolean} systemDark
 * @returns {import('./types/monitor').ThemeId}
 */
export function resolveThemeId(pref, systemDark) {
  const clean = sanitizeThemePreference(pref);
  if (clean === 'auto') return systemDark ? 'obsidian' : 'daylight';
  return clean;
}

/** @param {import('./types/monitor').ThemeId} id @returns {boolean} */
export function isLightTheme(id) {
  return id === 'daylight' || id === 'frost';
}

/** @param {unknown} value @returns {value is import('./types/monitor').ConnectionStatus} */
function isConnectionStatus(value) {
  return typeof value === 'string' && ['online', 'offline', 'loading', 'disconnected'].includes(value);
}

/** @param {unknown} raw @returns {import('./types/monitor').HubProfile[]} */
export function sanitizeHubProfiles(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {import('./types/monitor').HubProfile[]} */
  const clean = [];
  const seen = new Set();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = /** @type {Record<string, unknown>} */ (entry);
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 80) : '';
    const url = typeof item.url === 'string' ? item.url.trim().slice(0, 2048) : '';
    if (!id || !url || seen.has(id)) continue;
    seen.add(id);
    const rawName = typeof item.name === 'string' ? item.name.trim().replace(/\s+/g, ' ').slice(0, 64) : '';
    /** @type {import('./types/monitor').HubProfile} */
    const profile = { id, name: rawName || url, url, allowHttp: Boolean(item.allowHttp) };
    if (item.hasCustomCa === true) {
      const fp = typeof item.caFingerprint === 'string' && /^[a-f0-9]{64}$/i.test(item.caFingerprint.trim())
        ? item.caFingerprint.trim().toLowerCase()
        : '';
      const subject = typeof item.caSubject === 'string' ? item.caSubject.trim().replace(/\s+/g, ' ').slice(0, 160) : '';
      const notAfter = typeof item.caNotAfter === 'number' && Number.isFinite(item.caNotAfter) && item.caNotAfter > 0
        ? Math.floor(item.caNotAfter)
        : 0;
      profile.hasCustomCa = true;
      profile.caFingerprint = fp;
      profile.caSubject = subject;
      profile.caNotAfter = notAfter;
    }
    clean.push(profile);
  }
  return clean;
}

/** @param {unknown} raw @returns {import('./types/monitor').CaCertSummary | null} */
function sanitizeCaCertSummary(raw) {
  if (!isPlainObject(raw)) return null;
  const item = /** @type {Record<string, unknown>} */ (raw);
  const sha256 = typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(item.sha256.trim())
    ? item.sha256.trim().toLowerCase()
    : '';
  if (!sha256) return null;
  const text = (/** @type {unknown} */ v, /** @type {number} */ max) => (
    typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : ''
  );
  const ts = (/** @type {unknown} */ v) => (
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
  );
  const certCount = typeof item.certCount === 'number' && Number.isFinite(item.certCount)
    ? Math.max(1, Math.min(4, Math.floor(item.certCount)))
    : 1;
  return {
    sha256,
    subject: text(item.subject, 160),
    issuer: text(item.issuer, 160),
    notBefore: ts(item.notBefore),
    notAfter: ts(item.notAfter),
    certCount,
    isCa: Boolean(item.isCa),
  };
}

/** @param {unknown} value */
function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/** @param {unknown} key @returns {key is string} */
function isValidPresentationKey(key) {
  return typeof key === 'string' && key.trim() === key && key.length > 0 && key.length <= 256;
}

const PRESENTATION_EMAIL_NAME = /^[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~.-]+@[\p{L}\p{M}\p{N}.-]+$/u;

/** @param {unknown} label @param {{ allowEmail?: boolean }} [options] */
function sanitizePresentationLabel(label, { allowEmail = false } = {}) {
  if (typeof label !== 'string' || label.length > 256) return null;
  const normalized = label.trim().normalize('NFC');
  if (!normalized) return '';
  if (/[a-z][a-z0-9+.-]*:\/\//i.test(normalized.normalize('NFKC'))) return null;
  if (normalized.includes('@')) {
    if (!allowEmail) return null;
    return PRESENTATION_EMAIL_NAME.test(normalized) && Array.from(normalized).length <= 64
      ? normalized
      : null;
  }
  const trimmed = normalized.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  return Array.from(trimmed).slice(0, 32).join('');
}

/** @param {unknown} rawMap @param {{ allowEmail?: boolean }} [options] @returns {Record<string, string>} */
function sanitizePresentationLabelMap(rawMap, options = {}) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!isPlainObject(rawMap)) return out;
  const entries = Object.entries(/** @type {Record<string, unknown>} */ (rawMap))
    .filter(([key]) => isValidPresentationKey(key));
  for (const [key, value] of entries.slice(-200)) {
    const sanitized = sanitizePresentationLabel(value, options);
    if (sanitized !== null) out[key] = sanitized;
  }
  return out;
}

/** @param {unknown} raw @returns {import('./types/monitor').LimitAccountPresentationMap} */
export function sanitizeLimitAccountPresentation(raw) {
  if (!isPlainObject(raw)) return {};
  /** @type {import('./types/monitor').LimitAccountPresentationMap} */
  const clean = {};
  let providerCount = 0;
  for (const [providerId, group] of Object.entries(/** @type {Record<string, unknown>} */ (raw))) {
    if (providerCount >= 100) break;
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(providerId) || !isPlainObject(group)) continue;
    const rawGroup = /** @type {Record<string, unknown>} */ (group);
    const labels = sanitizePresentationLabelMap(rawGroup.labels, { allowEmail: true });
    const planLabels = providerId === 'antigravity'
      ? sanitizePresentationLabelMap(rawGroup.planLabels, { allowEmail: false })
      : {};
    /** @type {string[]} */
    const order = [];
    if (Array.isArray(rawGroup.order)) {
      const seen = new Set();
      for (const item of rawGroup.order) {
        if (order.length >= 200) break;
        if (!isValidPresentationKey(item) || seen.has(item)) continue;
        seen.add(item);
        order.push(item);
      }
    }
    clean[providerId] = {
      labels,
      order,
      ...(Object.keys(planLabels).length ? { planLabels } : {}),
    };
    providerCount += 1;
  }
  return clean;
}

/** @returns {import('./types/monitor').MonitorState} */
export function createInitialState() {
  return {
    conversation: null,
    quotaHistory: null, historyError: '',
    appUpdate: { currentVersion: '', latestVersion: '', automatic: true, checking: false, available: false,
      checkedAt: 0, name: '', notes: '', publishedAt: '', size: 0, error: '', promptToken: '',
      download: { phase: 'idle', version: '', downloaded: 0, total: 0, message: '', error: '' } },
    dismissedUpdateVersion: '', dismissedUpdatePrompt: '',
    page: 'overview', period: 'today', device: '', stats: null, subscriptions: null,
    subscriptionError: '', connection: '', allowHttp: false, hasCustomCa: false,
    hubProfiles: [], activeHubProfileId: '', caDraft: null,
    status: 'disconnected',
    message: '', fetchedAt: 0, foreground: true, statusHealthy: false, detailKey: '',
    notifications: { enabled: false, permission: false, message: '完成提醒未开启' },
    monitorPending: false,
    approvals: {
      enabled: false, permission: false, status: 'off', message: '审批提醒未开启',
      items: [],
    },
    approvalsPending: false,
    connectPending: false, formError: '', connectionEpoch: 0,
    limitsPrefs: { hideUncollected: true, showRemaining: false, hiddenAccountHashes: [], historyWindows: {} },
    displayPrefs: { separateQoderClients: false, exactTrendTokens: false, compactDetailTokens: false, theme: 'obsidian', periodTabOrder: [] },
    systemDark: true,
    imeVisible: false,
    limitAccountPresentation: {},
    reports: createInitialReportsState(),
    agManager: createInitialAgManagerState(),
    systemMonitor: createInitialSystemMonitorState(),
    fixedRange: createInitialFixedRangeState(),
    allTimeProjects: createInitialAllTimeProjectsState(),
    recap: createInitialRecapState(),
  };
}

/** @type {RegExp} */
const HISTORY_WINDOW_PROVIDER_KEY = /^[a-z0-9][a-z0-9._-]{0,47}$/;
/** @type {Set<string>} */
const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_HISTORY_WINDOW_PROVIDERS = 64;
const MAX_HISTORY_WINDOW_KEY_LENGTH = 400;

/**
 * Sanitize per-provider remembered quota history window keys (#1803).
 * @param {unknown} raw
 * @returns {Record<string, string>}
 */
export function sanitizeHistoryWindows(raw) {
  /** @type {Record<string, string>} */
  const clean = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  let count = 0;
  for (const [rawKey, rawValue] of Object.entries(raw)) {
    if (count >= MAX_HISTORY_WINDOW_PROVIDERS) break;
    const providerKey = rawKey.trim().toLowerCase();
    if (!providerKey || FORBIDDEN_RECORD_KEYS.has(providerKey) || !HISTORY_WINDOW_PROVIDER_KEY.test(providerKey)) {
      continue;
    }
    if (typeof rawValue !== 'string') continue;
    const windowKey = rawValue.trim();
    if (!windowKey || windowKey.length > MAX_HISTORY_WINDOW_KEY_LENGTH) continue;
    if (/[\u0000-\u001f\u007f]/.test(windowKey)) continue;
    if (!Object.hasOwn(clean, providerKey)) count += 1;
    clean[providerKey] = windowKey;
  }
  return clean;
}

/**
 * Native messages carry display data only. Credentials never enter this state.
 * @param {import('./types/monitor').MonitorState} state
 * @param {Record<string, unknown>} message
 * @returns {import('./types/monitor').MonitorState}
 */
export function receiveNativeMessage(state, message) {
  switch (message.type) {
    case 'conversation':
      if (state.page !== 'sessionDetail' || state.detailKey !== message.key) return state;
      return { ...state, conversation: receiveConversation(state.conversation, message) };
    case 'reportsList':
      return { ...state, reports: receiveReportsList(state.reports, message) };
    case 'reportDetail':
      return { ...state, reports: receiveReportDetail(state.reports, message) };
    case 'antigravityManagerResult':
      return { ...state, agManager: receiveAgManagerResult(state.agManager, message) };
    case 'antigravityManagerError':
      return { ...state, agManager: receiveAgManagerError(state.agManager, message) };
    case 'systemMonitorResult':
      return { ...state, systemMonitor: receiveSystemMonitorResult(state.systemMonitor, message) };
    case 'fixedRangeResult':
      return { ...state, fixedRange: receiveFixedRangeResult(state.fixedRange, message) };
    case 'allTimeProjectsResult':
      return { ...state, allTimeProjects: receiveAllTimeProjectsResult(state.allTimeProjects, message) };
    case 'recapHistoryResult':
      return { ...state, recap: receiveRecapHistoryResult(state.recap, message) };
    case 'recapCardExportResult':
      return { ...state, recap: receiveRecapCardExportResult(state.recap, message) };
    case 'recapPrefs':
      return { ...state, recap: { ...state.recap, prefs: sanitizeRecapPrefs(message) } };
    case 'appUpdate': {
      /** @param {string} key @param {number} limit */
      const text = (key, limit) => typeof message[key] === 'string' ? String(message[key]).slice(0, limit) : '';
      const latestVersion = text('latestVersion', 64);
      return { ...state, appUpdate: {
        currentVersion: text('currentVersion', 64) || state.appUpdate.currentVersion,
        latestVersion, automatic: typeof message.automatic === 'boolean' ? message.automatic : state.appUpdate.automatic,
        checking: message.checking === true, available: message.available === true && Boolean(latestVersion),
        checkedAt: typeof message.checkedAt === 'number' && Number.isFinite(message.checkedAt) && message.checkedAt > 0 ? message.checkedAt : 0,
        size: typeof message.size === 'number' && Number.isFinite(message.size) && message.size > 0 ? message.size : 0,
        name: text('name', 160), notes: text('notes', 12000), publishedAt: text('publishedAt', 40), error: text('error', 300),
        promptToken: text('promptToken', 80), download: state.appUpdate.download,
      } };
    }
    case 'appUpdateDownload': {
      const phases = ['idle', 'downloading', 'verifying', 'ready', 'permission', 'installing', 'error', 'cancelled'];
      if (typeof message.phase !== 'string' || !phases.includes(message.phase)) return state;
      /** @param {string} key @param {number} limit */
      const text = (key, limit) => typeof message[key] === 'string' ? String(message[key]).slice(0, limit) : '';
      /** @param {unknown} value */
      const bytes = value => typeof value === 'number' && Number.isFinite(value) ? Math.floor(Math.max(0, Math.min(128 * 1024 * 1024, value))) : 0;
      const total = bytes(message.total);
      return { ...state,
        dismissedUpdatePrompt: message.phase === 'installing' ? state.appUpdate.promptToken : state.dismissedUpdatePrompt,
        appUpdate: { ...state.appUpdate, download: {
          phase: /** @type {import('./types/monitor').UpdateDownloadState['phase']} */ (message.phase),
          version: text('version', 64), total, downloaded: Math.min(total, bytes(message.downloaded)),
          message: text('message', 300), error: text('error', 300),
        } },
      };
    }
    case 'connection': {
      const connection = String(message.url || '');
      const hasProfiles = Array.isArray(message.hubProfiles);
      const hubProfiles = hasProfiles ? sanitizeHubProfiles(message.hubProfiles) : state.hubProfiles;
      const rawActiveId = typeof message.activeHubProfileId === 'string'
        ? message.activeHubProfileId.trim()
        : (connection ? state.activeHubProfileId : '');
      const activeHubProfileId = rawActiveId && (!hasProfiles || hubProfiles.some(profile => profile.id === rawActiveId))
        ? rawActiveId
        : '';
      const activeProfile = activeHubProfileId ? hubProfiles.find(profile => profile.id === activeHubProfileId) : null;
      return {
        ...createInitialState(), connection, allowHttp: Boolean(message.allowHttp),
        hasCustomCa: typeof message.hasCustomCa === 'boolean' ? message.hasCustomCa : Boolean(activeProfile?.hasCustomCa),
        hubProfiles, activeHubProfileId, caDraft: null,
        appUpdate: state.appUpdate, dismissedUpdateVersion: state.dismissedUpdateVersion, dismissedUpdatePrompt: state.dismissedUpdatePrompt,
        limitsPrefs: state.limitsPrefs,
        displayPrefs: state.displayPrefs,
        recap: createInitialRecapState(state.recap.prefs),
        systemDark: state.systemDark,
        imeVisible: state.imeVisible,
        foreground: state.foreground, message: String(message.error || ''),
        page: connection ? 'overview' : 'settings', connectionEpoch: state.connectionEpoch + 1,
      };
    }
    case 'caCertDraft': {
      const requestId = typeof message.requestId === 'string' ? message.requestId.trim().slice(0, 80) : '';
      if (state.caDraft && state.caDraft.requestId && requestId && state.caDraft.requestId !== requestId) {
        return state;
      }
      if (message.cancelled === true) {
        return {
          ...state,
          caDraft: state.caDraft?.draftToken ? { ...state.caDraft, loading: false, error: '' } : null,
        };
      }
      if (message.ok === true) {
        const draftToken = typeof message.draftToken === 'string' ? message.draftToken.trim().slice(0, 80) : '';
        const cert = sanitizeCaCertSummary(message.cert);
        if (!draftToken || !cert) {
          return {
            ...state,
            caDraft: { requestId, loading: false, draftToken: '', cert: null, error: '证书解析失败' },
          };
        }
        return {
          ...state,
          caDraft: { requestId, loading: false, draftToken, cert, error: '' },
        };
      }
      const error = typeof message.error === 'string' ? message.error.trim().slice(0, 300) : '证书解析失败';
      return {
        ...state,
        caDraft: {
          requestId,
          loading: false,
          draftToken: state.caDraft?.draftToken || '',
          cert: state.caDraft?.cert || null,
          error: error || '证书解析失败',
        },
      };
    }
    case 'hubProfiles': {
      const hubProfiles = Array.isArray(message.hubProfiles)
        ? sanitizeHubProfiles(message.hubProfiles)
        : state.hubProfiles;
      const rawActiveId = typeof message.activeHubProfileId === 'string'
        ? message.activeHubProfileId.trim()
        : state.activeHubProfileId;
      const activeHubProfileId = rawActiveId && hubProfiles.some(profile => profile.id === rawActiveId)
        ? rawActiveId
        : '';
      return {
        ...state,
        connectPending: false,
        formError: '',
        hubProfiles,
        activeHubProfileId,
      };
    }
    case 'limitsPrefs': {
      const hashes = Array.isArray(message.hiddenAccountHashes)
        ? Array.from(new Set(message.hiddenAccountHashes.filter(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item)))).slice(0, 256)
        : state.limitsPrefs.hiddenAccountHashes;
      const historyWindows = message.historyWindows !== undefined
        ? sanitizeHistoryWindows(message.historyWindows)
        : sanitizeHistoryWindows(state.limitsPrefs.historyWindows);
      return {
        ...state,
        limitsPrefs: {
          hideUncollected: typeof message.hideUncollected === 'boolean' ? message.hideUncollected : state.limitsPrefs.hideUncollected,
          showRemaining: typeof message.showRemaining === 'boolean' ? message.showRemaining : state.limitsPrefs.showRemaining,
          hiddenAccountHashes: hashes,
          historyWindows,
        },
      };
    }
    case 'displayPrefs': {
      const parsedTheme = parseThemePreference(message.theme);
      return {
        ...state,
        displayPrefs: {
          separateQoderClients: typeof message.separateQoderClients === 'boolean'
            ? message.separateQoderClients
            : state.displayPrefs.separateQoderClients,
          exactTrendTokens: typeof message.exactTrendTokens === 'boolean'
            ? message.exactTrendTokens
            : state.displayPrefs.exactTrendTokens,
          compactDetailTokens: typeof message.compactDetailTokens === 'boolean'
            ? message.compactDetailTokens
            : state.displayPrefs.compactDetailTokens,
          theme: parsedTheme ?? state.displayPrefs.theme,
          periodTabOrder: Array.isArray(message.periodTabOrder)
            ? sanitizePeriodTabOrder(message.periodTabOrder)
            : state.displayPrefs.periodTabOrder,
        },
        systemDark: typeof message.systemDark === 'boolean' ? message.systemDark : state.systemDark,
      };
    }
    case 'imeVisibility':
      return {
        ...state,
        imeVisible: Boolean(message.visible),
      };
    case 'limitAccountPresentation':
      return {
        ...state,
        limitAccountPresentation: sanitizeLimitAccountPresentation(message.data),
      };
    case 'stats':
      return {
        ...state, stats: /** @type {import('./types/monitor').MonitorStats | null} */ (message.data || null),
        fetchedAt: typeof message.fetchedAt === 'number' && Number.isFinite(message.fetchedAt) ? message.fetchedAt : 0,
        statusHealthy: true,
        historyError: typeof message.historyError === 'string' ? message.historyError.slice(0, 300) : '',
      };
    case 'quotaHistory': {
      if (typeof message.key !== 'string' || !/^[a-f0-9]{64}$/.test(message.key)) return state;
      const providers = [state.stats?.limits?.providers || [], ...(state.stats?.devices || []).map(device => device.limits?.providers || [])].flat();
      if (!providers.some(provider => provider.androidHistoryKey === message.key)) return state;
      return { ...state, quotaHistory: /** @type {import('./types/monitor').QuotaHistoryPayload} */ ({
        key: message.key, now: typeof message.now === 'number' ? message.now : 0,
        windows: Array.isArray(message.windows) ? message.windows : [], persistent: message.persistent === true,
        error: typeof message.error === 'string' ? message.error.slice(0, 300) : '',
      }) };
    }
    case 'subscriptions': return {
      ...state, subscriptions: /** @type {import('./types/monitor').SubscriptionsPayload | null} */ (message.data || null), subscriptionError: '',
    };
    case 'subscriptionError': return { ...state, subscriptionError: String(message.message || '读取订阅失败') };
    case 'status': {
      if (!isConnectionStatus(message.state)) return state;
      return {
        ...state, status: message.state,
        statusHealthy: ['offline', 'disconnected'].includes(message.state) ? false : state.statusHealthy,
        message: message.state === 'offline' ? String(message.message || '无法连接 Hub') : '',
      };
    }
    case 'lifecycle': return {
      ...state,
      foreground: Boolean(message.foreground),
      conversation: message.foreground ? state.conversation : null,
      reports: message.foreground
        ? state.reports
        : { ...state.reports, listLoading: false, detailLoading: false },
      agManager: message.foreground
        ? state.agManager
        : { ...state.agManager, loading: false },
      systemMonitor: message.foreground
        ? state.systemMonitor
        : pauseSystemMonitorLoading(state.systemMonitor),
      fixedRange: message.foreground
        ? state.fixedRange
        : pauseFixedRangeLoading(state.fixedRange),
      allTimeProjects: message.foreground
        ? state.allTimeProjects
        : pauseAllTimeProjectsLoading(state.allTimeProjects),
      recap: message.foreground
        ? state.recap
        : pauseRecapHistoryLoading(state.recap),
    };
    case 'notifications':
      return {
        ...state, monitorPending: false,
        notifications: {
          enabled: Boolean(message.enabled), permission: Boolean(message.permission),
          message: String(message.message || '完成提醒未开启'),
          lastReadAt: typeof message.lastReadAt === 'string' || typeof message.lastReadAt === 'number' ? message.lastReadAt : undefined,
        },
      };
    case 'openSession':
      return { ...state, page: 'sessionDetail', device: '', period: 'month', detailKey: String(message.key || ''), statusHealthy: false };
    case 'openApprovalAlerts':
      return { ...state, page: 'overview' };
    case 'approvalAlerts': {
      const enabled = Boolean(message.enabled);
      const rawItems = enabled && Array.isArray(message.items) ? message.items : [];
      /** @type {import('./types/monitor').ApprovalItem[]} */
      const items = [];
      /** @type {Set<string>} */
      const seenIds = new Set();
      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const entry = /** @type {Record<string, unknown>} */ (raw);
        const id = typeof entry.id === 'string' ? entry.id.trim().toLowerCase().slice(0, 100) : '';
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        items.push({
          id,
          deviceId: typeof entry.deviceId === 'string' ? entry.deviceId.slice(0, 128) : '',
          deviceName: typeof entry.deviceName === 'string' ? entry.deviceName.slice(0, 128) : '',
          client: typeof entry.client === 'string' ? entry.client.slice(0, 40) : '',
          sessionId: typeof entry.sessionId === 'string' ? entry.sessionId.slice(0, 128) : '',
          tool: typeof entry.tool === 'string' ? entry.tool.slice(0, 80) : '',
          command: typeof entry.command === 'string' ? entry.command.slice(0, 2000) : '',
          description: typeof entry.description === 'string' ? entry.description.slice(0, 500) : '',
          projectLabel: typeof entry.projectLabel === 'string' ? entry.projectLabel.slice(0, 200) : '',
          createdAt: typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) ? entry.createdAt : 0,
          expiresAt: typeof entry.expiresAt === 'number' && Number.isFinite(entry.expiresAt) ? entry.expiresAt : 0,
        });
      }
      return {
        ...state,
        approvalsPending: false,
        approvals: {
          enabled,
          permission: Boolean(message.permission),
          status: typeof message.status === 'string' ? message.status : (enabled ? 'ok' : 'off'),
          message: typeof message.message === 'string' ? message.message.slice(0, 300) : (enabled ? '审批提醒在线' : '审批提醒未开启'),
          items,
        },
      };
    }
    case 'formError': return { ...state, formError: String(message.message || '连接参数无效'), connectPending: false };
    default: return state;
  }
}
