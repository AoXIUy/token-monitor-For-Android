// @ts-check

/** @param {unknown} value */
function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * True when any online/known device omitted allTime projects and advertises a recoverable revision.
 * @param {import('./types/monitor').MonitorStats | null | undefined} stats
 * @returns {boolean}
 */
export function needsAllTimeProjects(stats) {
  if (!stats || !Array.isArray(stats.devices)) return false;
  const revisions = stats.allTimeProjectRevisions || {};
  return stats.devices.some(
    (device) =>
      Boolean(device) &&
      device.projectsEnabled !== false &&
      device.allTimeProjectsOmitted === true &&
      device.allTimeProjectsIncomplete !== true &&
      typeof revisions[device.deviceId] === 'string' &&
      /^[a-f0-9]{64}$/.test(revisions[device.deviceId]),
  );
}

/**
 * Stable signature covering the omitted devices and their advertised all-time project revisions.
 * @param {import('./types/monitor').MonitorStats | null | undefined} stats
 * @returns {string}
 */
export function allTimeProjectsStatsSignature(stats) {
  if (!needsAllTimeProjects(stats) || !stats?.devices) return '';
  const revisions = stats.allTimeProjectRevisions || {};
  const parts = stats.devices
    .filter(
      (device) =>
        Boolean(device) &&
        device.projectsEnabled !== false &&
        device.allTimeProjectsOmitted === true &&
        device.allTimeProjectsIncomplete !== true &&
        typeof revisions[device.deviceId] === 'string' &&
        /^[a-f0-9]{64}$/.test(revisions[device.deviceId]),
    )
    .map((device) => [device.deviceId, revisions[device.deviceId]])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return parts.length ? JSON.stringify(parts) : '';
}

/** @returns {import('./types/monitor').AllTimeProjectsState} */
export function createInitialAllTimeProjectsState() {
  return {
    loading: false,
    requestId: '',
    signature: '',
    devices: null,
    error: '',
  };
}

/**
 * @param {Record<string, import('./types/monitor').AllTimeProjectsEntry> | null | undefined} cached
 * @param {Record<string, string> | null | undefined} revisions
 * @returns {Record<string, import('./types/monitor').AllTimeProjectsEntry> | null}
 */
function retainMatchingRevisions(cached, revisions) {
  if (!cached || !isPlainObject(cached) || !revisions || !isPlainObject(revisions)) return null;
  /** @type {Record<string, import('./types/monitor').AllTimeProjectsEntry>} */
  const next = {};
  let any = false;
  for (const [devId, entry] of Object.entries(cached)) {
    if (!devId || FORBIDDEN_KEYS.has(devId) || !entry || typeof entry !== 'object') continue;
    if (entry.revision && revisions[devId] === entry.revision) {
      next[devId] = entry;
      any = true;
    }
  }
  return any ? next : null;
}

/**
 * @param {import('./types/monitor').AllTimeProjectsState} state
 * @param {{ requestId: string, signature: string, revisions?: Record<string, string> | null }} query
 * @returns {import('./types/monitor').AllTimeProjectsState}
 */
export function beginAllTimeProjectsQuery(state, { requestId, signature, revisions }) {
  if (!requestId) return state;
  const retained =
    state.signature === signature || revisions === undefined
      ? state.devices
      : retainMatchingRevisions(state.devices, revisions);
  return {
    loading: true,
    requestId,
    signature,
    devices: retained,
    error: '',
  };
}

/**
 * @param {import('./types/monitor').AllTimeProjectsState} state
 * @param {Record<string, unknown>} message
 * @returns {import('./types/monitor').AllTimeProjectsState}
 */
export function receiveAllTimeProjectsResult(state, message) {
  const requestId = typeof message.requestId === 'string' ? message.requestId.trim().slice(0, 80) : '';
  if (state.requestId && requestId && state.requestId !== requestId) {
    return state;
  }
  /** @type {Record<string, import('./types/monitor').AllTimeProjectsEntry> | null} */
  let devices = null;
  if (isPlainObject(message.devices)) {
    devices = {};
    for (const [devId, rawEntry] of Object.entries(/** @type {Record<string, unknown>} */ (message.devices))) {
      if (!devId || devId.length > 256 || FORBIDDEN_KEYS.has(devId) || !isPlainObject(rawEntry)) continue;
      const entry = /** @type {Record<string, unknown>} */ (rawEntry);
      const revision = typeof entry.revision === 'string' ? entry.revision.trim() : '';
      if (!/^[a-f0-9]{64}$/.test(revision) || !isPlainObject(entry.projects)) continue;
      /** @type {Record<string, import('./types/monitor').ProjectUsage>} */
      const projects = {};
      for (const [projKey, projVal] of Object.entries(/** @type {Record<string, unknown>} */ (entry.projects))) {
        if (!projKey || FORBIDDEN_KEYS.has(projKey) || !isPlainObject(projVal)) continue;
        projects[projKey] = /** @type {import('./types/monitor').ProjectUsage} */ (projVal);
      }
      devices[devId] = { revision, projects };
    }
  }
  const error = typeof message.error === 'string' ? message.error.slice(0, 120) : '';
  const retainOnTransientError = Boolean(error && error !== 'unauthorized' && devices === null);
  return {
    ...state,
    loading: false,
    devices: retainOnTransientError ? state.devices : devices,
    error,
  };
}

/**
 * @param {import('./types/monitor').AllTimeProjectsState} state
 * @returns {import('./types/monitor').AllTimeProjectsState}
 */
export function pauseAllTimeProjectsLoading(state) {
  return state.loading ? { ...state, loading: false } : state;
}
