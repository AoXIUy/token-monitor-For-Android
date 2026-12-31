// @ts-check

export const MAX_SYSTEM_DEVICES = 128;
export const MAX_READING_AGE_MS = 45_000;
export const HISTORY_WINDOW_MS = 15 * 60 * 1000;
export const MAX_HISTORY_POINTS = 180;
export const MIN_SAMPLE_GAP_MS = 500;
export const CHART_GAP_MS = 35_000;

/** @type {readonly import('./types/monitor').SystemSortField[]} */
export const SYSTEM_SORT_FIELDS = Object.freeze(['default', 'cpu', 'ram', 'gpu', 'rx', 'read', 'sessions']);

/** @type {readonly import('./types/monitor').SystemMetricKey[]} */
export const SYSTEM_METRIC_KEYS = Object.freeze(['cpu', 'ram', 'gpu', 'net', 'disk']);

/** @type {readonly (1 | 5 | 15)[]} */
export const SYSTEM_WINDOW_MINUTES = Object.freeze([1, 5, 15]);

/** @type {Set<string>} */
const FORBIDDEN_DEVICE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** @type {Set<string>} */
const FATAL_SYSTEM_ERROR_CODES = new Set([
  'unsupported_hub',
  'secret_required',
  'unauthorized',
  'service_unavailable',
]);

/** @param {unknown} code */
export function isFatalSystemMonitorError(code) {
  return typeof code === 'string' && FATAL_SYSTEM_ERROR_CODES.has(code);
}

const METRIC_FIELDS = /** @type {const} */ (['cpu', 'ram', 'gpu', 'rx', 'tx', 'read', 'write', 'total']);

/** @param {unknown} value @param {number} [limit] */
function cleanText(value, limit = 200) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

/**
 * Fallback validator matching `src/shared/system/readings.js` when running without
 * browser global `window.TokenMonitorSystemReadings`.
 * @param {unknown} input
 */
function fallbackValidateReading(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const obj = /** @type {Record<string, unknown>} */ (input);
  const { deviceId } = obj;
  if (typeof deviceId !== 'string' || !deviceId.trim() || deviceId.length > 200 || /[\r\n]/.test(deviceId)) {
    return null;
  }
  /** @type {Record<string, number | null>} */
  const values = {};
  for (const key of METRIC_FIELDS) {
    const n = obj[key];
    const max = key === 'gpu' || key === 'cpu' ? 100 : Number.MAX_SAFE_INTEGER;
    if (n != null && (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > max)) return null;
    values[key] = n ?? null;
  }
  if (!values.total || values.ram == null || values.ram > values.total) return null;
  return {
    deviceId,
    cpu: values.cpu,
    ram: values.ram,
    gpu: values.gpu,
    rx: values.rx,
    tx: values.tx,
    read: values.read,
    write: values.write,
    total: values.total,
  };
}

/**
 * @param {unknown} raw
 * @param {number} fetchedAt
 * @param {((input: unknown) => Record<string, unknown> | null) | null} [validateReading]
 * @returns {import('./types/monitor').SystemDeviceReading | null}
 */
export function parseSystemReading(raw, fetchedAt, validateReading = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = /** @type {Record<string, unknown>} */ (raw);
  const validator = typeof validateReading === 'function'
    ? validateReading
    : (typeof globalThis !== 'undefined' && /** @type {any} */ (globalThis).TokenMonitorSystemReadings?.reading)
      || fallbackValidateReading;
  const safe = validator(obj);
  if (!safe || typeof safe.deviceId !== 'string' || FORBIDDEN_DEVICE_KEYS.has(safe.deviceId)) return null;
  const ageMs = obj.ageMs;
  if (typeof ageMs !== 'number' || !Number.isFinite(ageMs) || ageMs < 0 || ageMs >= MAX_READING_AGE_MS) {
    return null;
  }
  const safeFetchedAt = typeof fetchedAt === 'number' && Number.isFinite(fetchedAt) && fetchedAt > 0
    ? fetchedAt
    : Date.now();
  return {
    deviceId: safe.deviceId,
    cpu: /** @type {number | null} */ (safe.cpu ?? null),
    ram: /** @type {number} */ (safe.ram),
    gpu: /** @type {number | null} */ (safe.gpu ?? null),
    rx: /** @type {number | null} */ (safe.rx ?? null),
    tx: /** @type {number | null} */ (safe.tx ?? null),
    read: /** @type {number | null} */ (safe.read ?? null),
    write: /** @type {number | null} */ (safe.write ?? null),
    total: /** @type {number} */ (safe.total),
    ageMs: Math.round(ageMs),
    at: Math.max(0, Math.round(safeFetchedAt - ageMs)),
  };
}

/** @returns {import('./types/monitor').SystemMonitorState} */
export function createInitialSystemMonitorState() {
  return {
    loading: false,
    requestId: '',
    fetchedAt: 0,
    error: '',
    errorCode: '',
    readings: {},
    histories: {},
    fleetOrder: [],
    sortBy: 'default',
    paused: false,
    frozenSnapshot: null,
    selectedDeviceId: '',
    selectedMetric: 'cpu',
    windowMinutes: 5,
  };
}

/**
 * @param {import('./types/monitor').SystemMonitorState} previous
 * @param {{ requestId: string }} query
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function beginSystemMonitorQuery(previous, query) {
  return {
    ...previous,
    loading: true,
    requestId: cleanText(query.requestId, 80),
  };
}

/**
 * @param {import('./types/monitor').SystemMonitorState} previous
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function pauseSystemMonitorLoading(previous) {
  if (!previous.loading) return previous;
  return {
    ...previous,
    loading: false,
  };
}

/** @param {string} code */
export function describeSystemMonitorError(code) {
  switch (code) {
    case 'unsupported_hub':
      return '当前 Hub 尚不支持系统监控（需升级至 v0.117.0 及以上 Node Hub 或 Cloudflare Worker）';
    case 'secret_required':
      return 'Hub 端未配置共享密钥或认证被拒绝；系统监控接口 /api/system 需要已配置密钥的 Hub';
    case 'service_unavailable':
      return 'Hub 暂不可用或未配置共享密钥（HTTP 503），无法读取系统监控';
    case 'unauthorized':
      return 'Hub 认证失败，请检查连接设置中的 shared secret';
    default:
      return '读取系统监控读数失败，可稍后点击刷新重试';
  }
}

/**
 * @param {import('./types/monitor').SystemDeviceReading[]} existing
 * @param {import('./types/monitor').SystemDeviceReading} nextRow
 * @returns {import('./types/monitor').SystemDeviceReading[]}
 */
function appendHistoryPoint(existing, nextRow) {
  const list = Array.isArray(existing) ? existing.slice() : [];
  const last = list.length ? list[list.length - 1] : null;
  if (last && nextRow.at - last.at < MIN_SAMPLE_GAP_MS) {
    return list;
  }
  list.push(nextRow);
  const cutoff = nextRow.at - HISTORY_WINDOW_MS;
  while (list.length > MAX_HISTORY_POINTS || (list.length > 1 && list[1].at < cutoff)) {
    list.shift();
  }
  return list;
}

/**
 * @param {import('./types/monitor').SystemMonitorState} previous
 * @param {Record<string, unknown>} message
 * @param {((input: unknown) => Record<string, unknown> | null) | null} [validateReading]
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function receiveSystemMonitorResult(previous, message, validateReading = null) {
  const reqId = cleanText(message.requestId, 80);
  if (reqId && previous.requestId && reqId !== previous.requestId) return previous;
  const fetchedAt = typeof message.fetchedAt === 'number' && Number.isFinite(message.fetchedAt) && message.fetchedAt > 0
    ? message.fetchedAt
    : Date.now();
  const errorCode = cleanText(message.error, 40);
  if (errorCode) {
    const fatalUnavailable = isFatalSystemMonitorError(errorCode);
    return {
      ...previous,
      loading: false,
      fetchedAt: fatalUnavailable ? fetchedAt : (previous.fetchedAt || fetchedAt),
      errorCode,
      error: describeSystemMonitorError(errorCode),
      ...(fatalUnavailable ? { readings: {}, histories: {} } : {}),
    };
  }
  const rawData = message.data && typeof message.data === 'object' && !Array.isArray(message.data)
    ? /** @type {Record<string, unknown>} */ (message.data)
    : null;
  const rawDevices = rawData && Array.isArray(rawData.devices) ? rawData.devices : null;
  if (!rawDevices) {
    return {
      ...previous,
      loading: false,
      errorCode: 'read_failed',
      error: describeSystemMonitorError('read_failed'),
    };
  }

  /** @type {Record<string, import('./types/monitor').SystemDeviceReading>} */
  const nextReadings = {};
  /** @type {Record<string, import('./types/monitor').SystemDeviceReading[]>} */
  const nextHistories = { ...previous.histories };
  const nextFleetOrder = previous.fleetOrder.slice();
  const knownOrder = new Set(nextFleetOrder);

  for (const item of rawDevices.slice(0, MAX_SYSTEM_DEVICES)) {
    const parsed = parseSystemReading(item, fetchedAt, validateReading);
    if (!parsed) continue;
    nextReadings[parsed.deviceId] = parsed;
    const prevHistory = Object.hasOwn(nextHistories, parsed.deviceId) ? nextHistories[parsed.deviceId] : [];
    nextHistories[parsed.deviceId] = appendHistoryPoint(prevHistory, parsed);
    if (!knownOrder.has(parsed.deviceId)) {
      knownOrder.add(parsed.deviceId);
      nextFleetOrder.push(parsed.deviceId);
    }
  }

  return {
    ...previous,
    loading: false,
    fetchedAt,
    error: '',
    errorCode: '',
    readings: nextReadings,
    histories: nextHistories,
    fleetOrder: nextFleetOrder,
  };
}

/**
 * @param {import('./types/monitor').SystemMonitorState} state
 * @param {import('./types/monitor').SystemSortField} sortBy
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function setSystemMonitorSort(state, sortBy) {
  if (state.paused || !SYSTEM_SORT_FIELDS.includes(sortBy)) return state;
  return { ...state, sortBy };
}

/**
 * Freeze both displayed readings and fleet ranking on pause (#2435); resume clears freeze.
 * @param {import('./types/monitor').SystemMonitorState} state
 * @param {string[]} [currentOrderedIds]
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function toggleSystemMonitorPause(state, currentOrderedIds = []) {
  if (state.paused) {
    return {
      ...state,
      paused: false,
      frozenSnapshot: null,
    };
  }
  /** @type {Record<string, import('./types/monitor').SystemDeviceReading[]>} */
  const historiesCopy = {};
  for (const [id, list] of Object.entries(state.histories)) {
    historiesCopy[id] = list.slice();
  }
  return {
    ...state,
    paused: true,
    loading: false,
    frozenSnapshot: {
      fetchedAt: state.fetchedAt,
      readings: { ...state.readings },
      histories: historiesCopy,
      fleetOrder: state.fleetOrder.slice(),
      orderedIds: currentOrderedIds.slice(),
    },
  };
}

/**
 * @param {import('./types/monitor').SystemMonitorState} state
 * @param {string} deviceId
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function selectSystemMonitorDevice(state, deviceId) {
  return {
    ...state,
    selectedDeviceId: cleanText(deviceId, 200),
  };
}

/**
 * @param {import('./types/monitor').SystemMonitorState} state
 * @param {import('./types/monitor').SystemMetricKey} metric
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function selectSystemMonitorMetric(state, metric) {
  if (!SYSTEM_METRIC_KEYS.includes(metric)) return state;
  return {
    ...state,
    selectedMetric: metric,
  };
}

/**
 * @param {import('./types/monitor').SystemMonitorState} state
 * @param {1 | 5 | 15} minutes
 * @returns {import('./types/monitor').SystemMonitorState}
 */
export function selectSystemMonitorWindow(state, minutes) {
  if (!SYSTEM_WINDOW_MINUTES.includes(minutes)) return state;
  return {
    ...state,
    windowMinutes: minutes,
  };
}

/**
 * Format system metrics matching upstream `src/electron/renderer/systemMonitor/index.js` `fmt()`.
 * @param {'cpu' | 'ram' | 'gpu' | 'rx' | 'tx' | 'read' | 'write' | 'total'} field
 * @param {number | null | undefined} value
 * @param {boolean} [short]
 * @returns {string}
 */
export function formatSystemMetric(field, value, short = false) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (field === 'cpu' || field === 'gpu') return `${Math.round(value)}%`;
  if (field === 'ram' || field === 'total') {
    const unit = value >= 2 ** 30 ? 3 : value >= 2 ** 20 ? 2 : value >= 1024 ? 1 : 0;
    const amount = value / (1024 ** unit);
    const digits = unit === 3 ? (short ? 1 : 2) : 0;
    const suffixes = short ? ['B', 'K', 'M', 'G'] : [' B', ' KiB', ' MiB', ' GiB'];
    return `${Number(amount.toFixed(digits))}${suffixes[unit]}`;
  }
  const safe = Math.max(0, value);
  const power = Math.min(3, Math.max(0, Math.floor(Math.log10(safe || 1) / 3)));
  const scaled = safe / (1000 ** power);
  const numText = scaled.toFixed(scaled >= 10 || power === 0 ? 0 : 1);
  const unit = ['B', 'K', 'M', 'G'][power];
  return short ? `${numText}${unit}` : `${numText} ${unit}${power ? 'B/s' : '/s'}`;
}

/**
 * @param {import('./types/monitor').SystemDeviceReading | null | undefined} reading
 * @returns {number | null}
 */
export function ramUsedPercent(reading) {
  if (!reading || !Number.isFinite(reading.total) || reading.total <= 0 || !Number.isFinite(reading.ram)) {
    return null;
  }
  return Math.max(0, Math.min(100, (reading.ram / reading.total) * 100));
}

/**
 * @param {import('./types/monitor').SystemMonitorState} state
 * @param {import('./types/monitor').DeviceData[]} statsDevices
 * @param {Record<string, number>} [activeSessionsByDevice]
 * @param {number} [nowMs]
 */
export function buildSystemFleetRows(state, statsDevices = [], activeSessionsByDevice = {}, nowMs = Date.now()) {
  const active = state.paused && state.frozenSnapshot ? state.frozenSnapshot : state;
  const readings = active.readings || {};
  const histories = active.histories || {};
  const deviceMap = new Map();
  for (const dev of Array.isArray(statsDevices) ? statsDevices : []) {
    if (dev && typeof dev.deviceId === 'string' && dev.deviceId) {
      deviceMap.set(dev.deviceId, dev);
    }
  }

  /** @type {string[]} */
  const baseOrder = [];
  const seen = new Set();
  const appendId = (/** @type {string} */ id) => {
    if (!id || FORBIDDEN_DEVICE_KEYS.has(id) || seen.has(id)) return;
    seen.add(id);
    baseOrder.push(id);
  };

  if (state.paused && state.frozenSnapshot && state.frozenSnapshot.orderedIds.length > 0) {
    for (const id of state.frozenSnapshot.orderedIds) appendId(id);
  }
  for (const id of active.fleetOrder || []) appendId(id);
  for (const dev of Array.isArray(statsDevices) ? statsDevices : []) {
    if (dev?.deviceId) appendId(dev.deviceId);
  }
  for (const id of Object.keys(readings)) appendId(id);

  const indexMap = new Map(baseOrder.map((id, index) => [id, index]));

  let orderedIds = baseOrder;
  if (!(state.paused && state.frozenSnapshot) && state.sortBy !== 'default') {
    const sortBy = state.sortBy;
    /** @param {string} id */
    const score = (id) => {
      if (sortBy === 'sessions') {
        const count = Object.hasOwn(activeSessionsByDevice, id) ? activeSessionsByDevice[id] : undefined;
        return typeof count === 'number' && Number.isFinite(count) ? count : -1;
      }
      const row = Object.hasOwn(readings, id) ? readings[id] : null;
      if (!row) return -2;
      if (sortBy === 'ram') return row.total > 0 ? row.ram / row.total : -1;
      const val = row[sortBy];
      return typeof val === 'number' && Number.isFinite(val) ? val : -1;
    };
    orderedIds = baseOrder.slice().sort((a, b) => {
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return (indexMap.get(a) ?? 0) - (indexMap.get(b) ?? 0);
    });
  }

  const refNow = state.paused && state.frozenSnapshot && state.frozenSnapshot.fetchedAt > 0
    ? state.frozenSnapshot.fetchedAt
    : nowMs;

  return orderedIds.map((deviceId) => {
    const device = deviceMap.get(deviceId) || null;
    const reading = Object.hasOwn(readings, deviceId) ? readings[deviceId] : null;
    const history = Object.hasOwn(histories, deviceId) ? histories[deviceId] : (reading ? [reading] : []);
    const activeSessions = Object.hasOwn(activeSessionsByDevice, deviceId) ? activeSessionsByDevice[deviceId] : 0;
    const ageSeconds = reading ? Math.max(0, Math.floor((refNow - reading.at) / 1000)) : null;
    const freshnessText = !reading
      ? '暂未上报'
      : ageSeconds === 0
        ? '刚刚'
        : `${ageSeconds} 秒前更新`;
    return {
      deviceId,
      name: device?.hostname || deviceId,
      deviceKind: device?.deviceKind || 'computer',
      osLabel: device?.osName
        ? (device.osVersion ? `${device.osName} ${device.osVersion}` : device.osName)
        : (device?.platform || ''),
      stale: device?.stale === true,
      reading,
      history,
      activeSessions,
      ageSeconds,
      freshnessText,
    };
  });
}

/**
 * Compute average / peak / available statistics over the selected window for a metric.
 * @param {import('./types/monitor').SystemDeviceReading[]} points
 * @param {import('./types/monitor').SystemMetricKey} metricKey
 * @param {number} windowMinutes
 * @param {import('./types/monitor').SystemDeviceReading | null} latest
 */
export function computeMetricStats(points, metricKey, windowMinutes, latest) {
  const anchorAt = latest?.at ?? (points.length ? points[points.length - 1].at : 0);
  const windowMs = Math.max(1, windowMinutes) * 60_000;
  const inWindow = (Array.isArray(points) ? points : []).filter((p) => anchorAt - p.at <= windowMs);

  /** @param {'cpu' | 'ram' | 'gpu' | 'rx' | 'tx' | 'read' | 'write'} field */
  const aggregate = (field) => {
    /** @type {number[]} */
    const nums = [];
    for (const p of inWindow) {
      const value = p[field];
      if (typeof value === 'number' && Number.isFinite(value)) nums.push(value);
    }
    if (!nums.length) return { avg: null, peak: null };
    const avg = nums.reduce((sum, n) => sum + n, 0) / nums.length;
    const peak = Math.max(...nums);
    return { avg, peak };
  };

  if (metricKey === 'net') {
    const rx = aggregate('rx');
    const tx = aggregate('tx');
    return [
      { label: '平均 · 下载', value: formatSystemMetric('rx', rx.avg) },
      { label: '平均 · 上传', value: formatSystemMetric('tx', tx.avg) },
      { label: '峰值 · 下载', value: formatSystemMetric('rx', rx.peak) },
    ];
  }
  if (metricKey === 'disk') {
    const read = aggregate('read');
    const write = aggregate('write');
    return [
      { label: '平均 · 读取', value: formatSystemMetric('read', read.avg) },
      { label: '平均 · 写入', value: formatSystemMetric('write', write.avg) },
      { label: '峰值 · 读取', value: formatSystemMetric('read', read.peak) },
    ];
  }
  if (metricKey === 'ram') {
    const ram = aggregate('ram');
    const free = latest && Number.isFinite(latest.total) && Number.isFinite(latest.ram)
      ? Math.max(0, latest.total - latest.ram)
      : null;
    return [
      { label: '平均', value: formatSystemMetric('ram', ram.avg) },
      { label: '峰值', value: formatSystemMetric('ram', ram.peak) },
      { label: '可用', value: formatSystemMetric('ram', free) },
    ];
  }
  const field = metricKey === 'gpu' ? 'gpu' : 'cpu';
  const stat = aggregate(field);
  return [
    { label: '平均', value: formatSystemMetric(field, stat.avg) },
    { label: '峰值', value: formatSystemMetric(field, stat.peak) },
  ];
}

/**
 * Build gap-aware SVG polyline segments for a metric over the selected window (#2435).
 * Missing observations break the path rather than interpolating or fabricating zero.
 * @param {import('./types/monitor').SystemDeviceReading[]} points
 * @param {'cpu' | 'ram' | 'gpu' | 'rx' | 'tx' | 'read' | 'write'} field
 * @param {{ width: number, height: number, windowMinutes: number, maxVal?: number, gapMs?: number, anchorAt?: number }} options
 */
export function buildSparklineSegments(points, field, options) {
  const { width, height, windowMinutes, gapMs = CHART_GAP_MS } = options;
  const list = Array.isArray(points) ? points : [];
  if (!list.length || width <= 0 || height <= 0) {
    return { segments: [], lastPoint: null, maxVal: 100 };
  }
  const endAt = options.anchorAt ?? list[list.length - 1].at;
  const spanMs = Math.max(1, windowMinutes) * 60_000;
  const startAt = endAt - spanMs;
  const visible = list.filter((p) => p.at >= startAt - gapMs && p.at <= endAt);

  let maxVal = options.maxVal;
  if (typeof maxVal !== 'number' || !Number.isFinite(maxVal) || maxVal <= 0) {
    if (field === 'cpu' || field === 'gpu') {
      maxVal = 100;
    } else if (field === 'ram') {
      maxVal = Math.max(1, ...visible.map((p) => p.total || 0));
    } else {
      const peak = Math.max(0, ...visible.map((p) => (typeof p[field] === 'number' && Number.isFinite(p[field]) ? p[field] : 0)));
      maxVal = Math.max(1024, peak * 1.15);
    }
  }

  const padX = 4;
  const padY = 4;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);
  /** @param {number} at */
  const xOf = (at) => padX + Math.max(0, Math.min(1, (at - startAt) / spanMs)) * innerW;
  /** @param {number} v */
  const yOf = (v) => padY + (1 - Math.max(0, Math.min(1, v / maxVal))) * innerH;

  /** @type {Array<Array<[number, number]>>} */
  const segments = [];
  /** @type {import('./types/monitor').SystemDeviceReading | null} */
  let prev = null;
  /** @type {[number, number] | null} */
  let lastPoint = null;

  for (const p of visible) {
    const val = p[field];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      prev = null;
      continue;
    }
    if (!prev || p.at - prev.at > gapMs) {
      segments.push([]);
    }
    const pt = /** @type {[number, number]} */ ([Number(xOf(p.at).toFixed(2)), Number(yOf(val).toFixed(2))]);
    segments[segments.length - 1].push(pt);
    lastPoint = pt;
    prev = p;
  }

  return { segments, lastPoint, maxVal };
}
