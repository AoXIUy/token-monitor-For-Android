'use strict';

(function expose(root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(
    node ? require('../../../../src/shared/limits/balanceDisplay') : root.TokenMonitorLimitBalanceDisplay,
    node ? require('../../../../src/shared/sessionLive') : root.TokenMonitorSessionLive,
    node ? require('../../../../src/shared/sessionGroups') : root.TokenMonitorSessionGroups,
    node ? require('../../../../src/shared/deviceKind') : root.TokenMonitorDeviceKind,
    node ? require('../../../../src/shared/limits/windowText') : root.TokenMonitorLimitWindowText,
    node ? require('../../../../src/shared/limits/historyModel') : root.TokenMonitorLimitsHistoryModel,
    node ? require('../../../../src/shared/clientCatalog') : root.TokenMonitorClientCatalog,
    node ? require('../../../../src/shared/limits/windowLabels') : root.TokenMonitorLimitWindowLabels,
    node ? require('../../../../src/shared/currency') : root.TokenMonitorCurrency,
    node ? require('../../../../src/shared/fixedPeriodRanges') : root.TokenMonitorFixedPeriodRanges
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MonitorModel = api;
})(typeof window !== 'undefined' ? window : null, function createModel(balance, sessionLive, sessionGroups, deviceKinds, windowText, historyModel, clientCatalog, windowLabels, currencyApi, fixedPeriodRanges) {
  const REMOTE_STATUS_MAX_AGE_MS = 30_000;
  const SYNC_WEEK_STARTS_ON = 1;
  const DERIVED_PERIODS = ['yesterday', 'week', 'last7', 'last30'];
  const PERIOD_TAB_OPTIONS = ['today', 'yesterday', 'week', 'last7', 'month', 'last30', 'allTime'];
  const QODER_DEFAULT_SLOT_KEY = 'sha256:c325fbf2f2b9a182e7edbdf6f2163efde2b6b8c460a7c93bcc607c8cf31a5b52';
  const ANTIGRAVITY_GROUP_ORDER = ['gemini', 'claude', 'gemini 4 argon'];
  function isDerivedPeriod(value) {
    return fixedPeriodRanges?.isDerived ? fixedPeriodRanges.isDerived(value) : DERIVED_PERIODS.includes(value);
  }
  function normalizePeriodTabOrder(value) {
    if (fixedPeriodRanges?.normalizePeriodTabOrder) return fixedPeriodRanges.normalizePeriodTabOrder(value);
    if (!Array.isArray(value)) return [];
    const order = [...new Set(value.filter(id => PERIOD_TAB_OPTIONS.includes(id)))];
    return order.length < 3 ? [] : order.slice(0, 6);
  }
  function isCalendarDayKey(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const ms = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
  }
  function antigravityGroupedWindow(window) {
    const kind = String(window?.kind || '').trim().toLowerCase();
    const suffix = kind === 'session' ? /\s+5-hour$/i : kind === 'weekly' ? /\s+weekly$/i : null;
    const label = String(window?.label || '').trim();
    if (!suffix || !suffix.test(label)) return null;
    const rawGroup = label.replace(suffix, '').trim();
    if (!rawGroup) return null;
    const group = /^claude(?:\s*(?:and|&|\/)\s*(?:gpt|3p))?(?:\s+models)?$/i.test(rawGroup) ? 'Claude' : rawGroup;
    return { group, kind };
  }
  function numeric(value) {
    return value !== null && value !== '' && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : null;
  }
  function count(value) { return Math.max(0, numeric(value) ?? 0); }
  function clientLabel(id) { return clientCatalog?.CLIENT_LABELS[id] || id || '未知工具'; }
  function compact(value) {
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(count(value));
  }
  function money(value, currency = 'USD') {
    const number = numeric(value);
    if (number === null) return '—';
    const code = String(currency || 'USD').trim().toUpperCase();
    if (code === 'CREDITS') return balance.formatMoney(number, code);
    const meta = currencyApi?.CURRENCY_RATES?.[code];
    if (meta) {
      return currencyApi?.formatCurrencyAmount
        ? currencyApi.formatCurrencyAmount(number, code)
        : `${meta.symbol}${number.toFixed(meta.fractionDigits)}`;
    }
    return balance.formatMoney(number, currency);
  }
  function escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function expired(device, period, now = Date.now()) {
    if (period === 'allTime') return false;
    if (isDerivedPeriod(period)) {
      if (device?.periods?.[period]) return false;
      return fixedPeriodRanges?.deviceDayState ? !fixedPeriodRanges.deviceDayState(device, { now }) : false;
    }
    const end = Date.parse(device?.periodWindows?.[period]?.endsAt);
    if (Number.isFinite(end)) return now >= end;
    const updated = Date.parse(device?.updatedAt);
    if (!Number.isFinite(updated)) return false;
    const length = period === 'today' ? 10 : 7;
    return new Date(updated).toISOString().slice(0, length) !== new Date(now).toISOString().slice(0, length);
  }
  function emptyFixedPeriod() {
    return {
      totalTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      unclassifiedTokens: 0,
      costUsd: 0,
      capabilities: { tokenComponents: true },
      clients: {},
      clientCosts: {},
      models: {},
      modelCosts: {},
      projects: {},
      sessions: {},
    };
  }
  function addNumericMap(target, source, roundIntegers = false) {
    for (const [k, v] of Object.entries(source || {})) {
      const n = numeric(v);
      if (n === null) continue;
      const next = (numeric(target[k]) ?? 0) + n;
      target[k] = roundIntegers ? Math.max(0, Math.round(next)) : Number(next.toFixed(6));
    }
  }
  function mergeSessionRow(existing, incoming, deviceMeta) {
    if (!existing) {
      return {
        ...incoming,
        sourceDevice: deviceMeta
          ? { deviceId: deviceMeta.deviceId, name: deviceMeta.hostname || deviceMeta.deviceId, deviceKind: deviceKind(deviceMeta.deviceKind) }
          : incoming?.sourceDevice,
      };
    }
    const merged = { ...existing };
    const existingTime = Date.parse(existing.lastUsedAt || '') || 0;
    const incomingTime = Date.parse(incoming.lastUsedAt || '') || 0;
    if (incomingTime >= existingTime) {
      const previousT3ThreadId = merged.t3ThreadId;
      for (const field of ['title', 'projectId', 'projectLabel', 'lastUsedAt', 'latestModel', 'reasoningEffort',
        'contextTokens', 'contextWindow', 'promptCacheExpiresAt', 'liveActivity', 'nativeSessionId', 't3ThreadId', 'subagentLabel']) {
        if (incoming[field] !== undefined && incoming[field] !== '') merged[field] = incoming[field];
      }
      if (incoming.t3ParentThreadId !== undefined && incoming.t3ParentThreadId !== '') {
        merged.t3ParentThreadId = incoming.t3ParentThreadId;
      } else if (incoming.t3ThreadId && previousT3ThreadId && incoming.t3ThreadId !== previousT3ThreadId) {
        delete merged.t3ParentThreadId;
      }
      if (typeof incoming.turnEnded === 'boolean') {
        merged.turnEnded = incoming.turnEnded;
      } else if (incomingTime > existingTime) {
        delete merged.turnEnded;
      }
      if (incoming.parentSessionId) {
        merged.parentSessionId = incoming.parentSessionId;
        if (incoming.parentClient) merged.parentClient = incoming.parentClient;
        else delete merged.parentClient;
        if (incoming.t3ParentLink) merged.t3ParentLink = true;
        else delete merged.t3ParentLink;
      } else if (incomingTime > existingTime && merged.t3ParentLink) {
        delete merged.parentSessionId;
        delete merged.parentClient;
        delete merged.t3ParentLink;
      }
    } else {
      for (const field of ['projectId', 'projectLabel', 'nativeSessionId', 't3ThreadId', 'subagentLabel']) {
        if (!merged[field] && incoming[field] !== undefined && incoming[field] !== '') {
          merged[field] = incoming[field];
        }
      }
      if (!merged.t3ParentThreadId && incoming.t3ParentThreadId !== undefined && incoming.t3ParentThreadId !== ''
        && (!merged.t3ThreadId || !incoming.t3ThreadId || incoming.t3ThreadId === merged.t3ThreadId)) {
        merged.t3ParentThreadId = incoming.t3ParentThreadId;
      }
      if (!merged.parentSessionId && incoming.parentSessionId) {
        merged.parentSessionId = incoming.parentSessionId;
        if (incoming.parentClient) merged.parentClient = incoming.parentClient;
        if (incoming.t3ParentLink) merged.t3ParentLink = true;
      }
    }
    if (merged.t3ParentThreadId && merged.t3ParentThreadId === merged.t3ThreadId) {
      delete merged.t3ParentThreadId;
    }
    if (incoming.startedAt && (!existing.startedAt || Date.parse(incoming.startedAt) < Date.parse(existing.startedAt))) {
      merged.startedAt = incoming.startedAt;
    }
    for (const field of ['totalTokens', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens',
      'reasoningTokens', 'unclassifiedTokens', 'messageCount', 'timedOutputTokens', 'timedDurationMs']) {
      const a = numeric(existing[field]);
      const b = numeric(incoming[field]);
      merged[field] = a !== null && b !== null ? a + b : (a ?? b);
    }
    const costA = numeric(existing.costUsd);
    const costB = numeric(incoming.costUsd);
    merged.costUsd = costA !== null && costB !== null ? Number((costA + costB).toFixed(6)) : (costA ?? costB);
    const unpriced = count(existing.unpricedTokens) + count(incoming.unpricedTokens);
    if (unpriced > 0) merged.unpricedTokens = unpriced;
    merged.tokenDataUnavailable = existing.tokenDataUnavailable === true && incoming.tokenDataUnavailable === true;
    if (!merged.tokenDataUnavailable) delete merged.tokenDataUnavailable;
    merged.archived = Boolean(existing.archived || existing.isArchived) && Boolean(incoming.archived || incoming.isArchived);
    if (!merged.archived) {
      delete merged.archived;
      delete merged.isArchived;
    }
    if (existing.cacheReported === true || incoming.cacheReported === true) merged.cacheReported = true;
    merged.models = { ...(existing.models || {}) };
    addNumericMap(merged.models, incoming.models, true);
    merged.modelCosts = { ...(existing.modelCosts || {}) };
    addNumericMap(merged.modelCosts, incoming.modelCosts, false);
    merged.providers = { ...(existing.providers || {}) };
    addNumericMap(merged.providers, incoming.providers, true);
    merged.sourceDevice = existing.sourceDevice?.deviceId && deviceMeta?.deviceId && existing.sourceDevice.deviceId === deviceMeta.deviceId
      ? existing.sourceDevice
      : { ambiguous: true };
    return merged;
  }
  function mergePeriodInto(target, source, deviceMeta, includeDetails) {
    if (!source || typeof source !== 'object') return target;
    target.totalTokens = Math.max(0, Math.round(count(target.totalTokens) + count(source.totalTokens)));
    const srcInput = numeric(source.inputTokens);
    if (srcInput !== null) {
      target.inputTokens = Math.max(0, Math.round(count(target.inputTokens) + srcInput));
    } else {
      // History-derived periods carry total/cacheRead/cacheWrite/output/unclassified without explicit inputTokens.
      const derivedClassified = Math.max(0, count(source.totalTokens) - count(source.unclassifiedTokens));
      const derivedInput = Math.max(0, derivedClassified - count(source.cacheReadTokens) - count(source.cacheWriteTokens) - count(source.outputTokens));
      target.inputTokens = Math.max(0, Math.round(count(target.inputTokens) + derivedInput));
    }
    target.outputTokens = Math.max(0, Math.round(count(target.outputTokens) + count(source.outputTokens)));
    target.cacheReadTokens = Math.max(0, Math.round(count(target.cacheReadTokens) + count(source.cacheReadTokens)));
    target.cacheWriteTokens = Math.max(0, Math.round(count(target.cacheWriteTokens) + count(source.cacheWriteTokens)));
    target.reasoningTokens = Math.max(0, Math.round(count(target.reasoningTokens) + count(source.reasoningTokens)));
    target.unclassifiedTokens = Math.max(0, Math.round(count(target.unclassifiedTokens) + count(source.unclassifiedTokens)));
    const unpriced = count(target.unpricedTokens) + count(source.unpricedTokens);
    if (unpriced > 0) target.unpricedTokens = unpriced;
    const srcCost = numeric(source.costUsd);
    if (srcCost !== null) {
      target.costUsd = Number(((numeric(target.costUsd) ?? 0) + srcCost).toFixed(6));
    }
    if (count(source.totalTokens) > 0 && source.capabilities?.tokenComponents !== true) {
      target.capabilities = { ...(target.capabilities || {}), tokenComponents: false };
    }
    addNumericMap(target.clients, source.clients, true);
    addNumericMap(target.clientCosts, source.clientCosts, false);
    addNumericMap(target.models, source.models, true);
    addNumericMap(target.modelCosts, source.modelCosts, false);
    if (includeDetails) {
      for (const [projKey, proj] of Object.entries(source.projects || {})) {
        if (!proj || typeof proj !== 'object') continue;
        const prev = target.projects[projKey];
        const pCost = numeric(proj.costUsd);
        const prevCost = prev ? numeric(prev.costUsd) : 0;
        target.projects[projKey] = {
          label: prev?.label || proj.label || projKey,
          tokens: count(prev?.tokens) + count(proj.tokens),
          costUsd: pCost !== null && prevCost !== null ? Number((prevCost + pCost).toFixed(6)) : (prev ? prev.costUsd : pCost),
        };
      }
      for (const [sessKey, sess] of Object.entries(source.sessions || {})) {
        if (!sess || typeof sess !== 'object') continue;
        target.sessions[sessKey] = mergeSessionRow(target.sessions[sessKey], sess, deviceMeta);
      }
    }
    return target;
  }
  function normalizeFixedPeriod(rawPeriod, includeDetails = true) {
    const out = emptyFixedPeriod();
    out.capabilities = { tokenComponents: rawPeriod?.capabilities?.tokenComponents === true };
    mergePeriodInto(out, rawPeriod, null, includeDetails);
    if (numeric(rawPeriod?.costUsd) === null) out.costUsd = null;
    if (rawPeriod?.derivedFixedRange === true) out.derivedFixedRange = true;
    return out;
  }
  function historyFallbackForSingleDevice(selection, device, deviceHistories, options) {
    if (!fixedPeriodRanges || !Array.isArray(deviceHistories)) return { ready: false, row: null };
    const byId = new Map(deviceHistories.map(source => [String(source?.deviceId || ''), source]));
    const fetched = byId.get(String(device?.deviceId || ''));
    // Never let an older /api/devices response disguise a newer device snapshot as zero usage.
    const source = fetched && fetched.updatedAt === device.updatedAt ? fetched : device;
    const candidate = {
      ...device,
      history: source?.history || null,
      historyAvailable: source?.historyAvailable === true && Array.isArray(source?.history?.daily),
    };
    const snapshot = fixedPeriodRanges.fixedPeriodSnapshotFromDevices(selection, [candidate], {
      ...options,
      historyAvailable: true,
    });
    return snapshot.status === 'ready'
      ? { ready: true, row: snapshot.devices[0] || null }
      : { ready: false, row: null };
  }
  function stripPeriodTitles(period) {
    if (!period?.sessions || typeof period.sessions !== 'object') return period;
    const sessions = {};
    for (const [key, sess] of Object.entries(period.sessions)) {
      if (!sess || typeof sess !== 'object') continue;
      if (sess.title) {
        const copy = { ...sess };
        delete copy.title;
        sessions[key] = copy;
      } else {
        sessions[key] = sess;
      }
    }
    return { ...period, sessions };
  }
  function resolvePagedSessionPeriod(stats, periodName, payload, now) {
    if (!stats || (periodName !== 'today' && periodName !== 'month')) {
      return {
        status: 'native',
        period: periodName,
        range: null,
        detailsAvailable: true,
        deviceDetailsAvailable: {},
        projectedStats: stats,
        reason: '',
      };
    }
    const fleetOmittedInitial = count(stats.sessionDetailsOmitted?.[periodName]);
    if (fleetOmittedInitial <= 0 || !payload?.scanned || typeof payload.scanned !== 'object') {
      return {
        status: 'native',
        period: periodName,
        range: null,
        detailsAvailable: true,
        deviceDetailsAvailable: {},
        projectedStats: stats,
        reason: '',
      };
    }
    const devices = Array.isArray(stats.devices) ? stats.devices : [];
    let anyRecovered = false;
    const deviceDetailsAvailable = {};
    const projectedDevices = devices.map((device) => {
      if (expired(device, periodName, now)) {
        deviceDetailsAvailable[device.deviceId] = false;
        return device;
      }
      const omitted = count(device?.sessionDetailsOmitted?.[periodName]);
      if (omitted <= 0) {
        deviceDetailsAvailable[device.deviceId] = true;
        return device;
      }
      const day = device?.periodWindows?.today?.key;
      const expectedStart = isCalendarDayKey(day)
        ? (periodName === 'month' ? `${day.slice(0, 7)}-01` : day)
        : '';
      const expectedEnd = isCalendarDayKey(day) ? day : '';
      const expectedRev = stats.fixedRangeRevisions?.[device.deviceId];
      const scannedEntry = payload.scanned?.[device.deviceId];
      const revVerified = Boolean(expectedRev && (!scannedEntry?.revision || scannedEntry.revision === expectedRev));
      const allowRetainedRev = payload.loading === true && Boolean(expectedRev);
      const valid = Boolean(
        expectedStart
        && (revVerified || allowRetainedRev)
        && scannedEntry?.start === expectedStart
        && scannedEntry?.end === expectedEnd
        && scannedEntry?.period
        && typeof scannedEntry.period === 'object'
      );
      if (!valid) {
        deviceDetailsAvailable[device.deviceId] = false;
        return device;
      }
      anyRecovered = true;
      deviceDetailsAvailable[device.deviceId] = true;
      const rawPaged = normalizeFixedPeriod(scannedEntry.period, true);
      const paged = revVerified ? rawPaged : stripPeriodTitles(rawPaged);
      const inline = device.periods?.[periodName] || {};
      const mergedSessions = { ...(paged.sessions || {}), ...(inline.sessions || {}) };
      return {
        ...device,
        sessionDetailsOmitted: { ...(device.sessionDetailsOmitted || {}), [periodName]: 0 },
        periods: {
          ...(device.periods || {}),
          [periodName]: { ...inline, sessions: mergedSessions },
        },
      };
    });
    if (!anyRecovered) {
      return {
        status: 'native',
        period: periodName,
        range: null,
        detailsAvailable: true,
        deviceDetailsAvailable,
        projectedStats: stats,
        reason: '',
      };
    }
    const fleetSessions = {};
    let remainingOmitted = 0;
    for (const dev of projectedDevices) {
      if (expired(dev, periodName, now)) continue;
      remainingOmitted += count(dev?.sessionDetailsOmitted?.[periodName]);
      for (const [sessKey, sess] of Object.entries(dev.periods?.[periodName]?.sessions || {})) {
        if (!sess || typeof sess !== 'object') continue;
        fleetSessions[sessKey] = mergeSessionRow(fleetSessions[sessKey], sess, dev);
      }
    }
    const baseFleetPeriod = stats.periods?.[periodName] || emptyFixedPeriod();
    return {
      status: 'native',
      period: periodName,
      range: null,
      detailsAvailable: true,
      deviceDetailsAvailable,
      projectedStats: {
        ...stats,
        sessionDetailsOmitted: { ...(stats.sessionDetailsOmitted || {}), [periodName]: remainingOmitted },
        periods: {
          ...(stats.periods || {}),
          [periodName]: { ...baseFleetPeriod, sessions: fleetSessions },
        },
        devices: projectedDevices,
      },
      reason: '',
    };
  }
  function resolveFixedRange(stats, periodName, payload = null, now = Date.now()) {
    if (!isDerivedPeriod(periodName)) {
      return resolvePagedSessionPeriod(stats, periodName, payload, now);
    }
    if (!stats || !fixedPeriodRanges) {
      return {
        status: 'unavailable',
        period: periodName,
        range: null,
        detailsAvailable: false,
        deviceDetailsAvailable: {},
        projectedStats: null,
        reason: 'unavailable',
      };
    }
    // Support pre-populated preview/fixture periods when no async Hub payload is needed.
    if (!payload && stats.periods?.[periodName]) {
      const deviceDetailsAvailable = {};
      for (const dev of stats.devices || []) {
        deviceDetailsAvailable[dev.deviceId] = Boolean(dev.periods?.[periodName] && !dev.periods[periodName].derivedFixedRange);
      }
      return {
        status: 'ready',
        period: periodName,
        range: stats.nativeRangeWindows?.[periodName] || null,
        detailsAvailable: stats.periods[periodName].derivedFixedRange !== true,
        deviceDetailsAvailable,
        projectedStats: stats,
        reason: '',
      };
    }
    const hasRetainedData = Boolean(
      (payload?.scanned && Object.keys(payload.scanned).length > 0)
      || (Array.isArray(payload?.deviceHistories) && payload.deviceHistories.length > 0)
    );
    if (!payload || (payload.loading === true && !hasRetainedData)) {
      return {
        status: 'loading',
        period: periodName,
        range: null,
        detailsAvailable: false,
        deviceDetailsAvailable: {},
        projectedStats: null,
        reason: 'loading',
      };
    }
    if (payload.error && !hasRetainedData) {
      return {
        status: 'unavailable',
        period: periodName,
        range: null,
        detailsAvailable: false,
        deviceDetailsAvailable: {},
        projectedStats: null,
        reason: String(payload.error),
      };
    }
    const rangeOptions = { now, weekStartsOn: SYNC_WEEK_STARTS_ON };
    const devices = Array.isArray(stats.devices) ? stats.devices : [];
    if (devices.length === 0) {
      const empty = emptyFixedPeriod();
      const range = fixedPeriodRanges.rangeForSelection(periodName, rangeOptions);
      return {
        status: 'ready',
        period: periodName,
        range,
        detailsAvailable: true,
        deviceDetailsAvailable: {},
        projectedStats: { ...stats, periods: { ...(stats.periods || {}), [periodName]: empty } },
        reason: '',
      };
    }
    const entries = devices.map((device) => {
      const day = fixedPeriodRanges.deviceDayState(device, rangeOptions);
      const expectedRange = day && fixedPeriodRanges.rangeForSelection(periodName, {
        ...rangeOptions,
        todayKey: day.currentKey,
      });
      const expectedRev = stats.fixedRangeRevisions?.[device.deviceId];
      const scannedEntry = payload.scanned?.[device.deviceId];
      const revVerified = !expectedRev || !scannedEntry?.revision || scannedEntry.revision === expectedRev;
      const allowRetainedRev = payload.loading === true && Boolean(expectedRev);
      const validScanned = Boolean(
        expectedRange
        && (revVerified || allowRetainedRev)
        && scannedEntry?.start === expectedRange.start
        && scannedEntry?.end === expectedRange.end
        && scannedEntry?.period
        && typeof scannedEntry.period === 'object'
      );
      let normalizedScanned = null;
      if (validScanned) {
        normalizedScanned = normalizeFixedPeriod(scannedEntry.period, true);
        if (!revVerified) normalizedScanned = stripPeriodTitles(normalizedScanned);
      }
      return {
        device,
        range: expectedRange,
        scannedPeriod: normalizedScanned,
      };
    });
    const scannedCount = entries.filter(e => e.scannedPeriod !== null).length;
    const deviceDetailsAvailable = {};
    // Isolate each device's own coverage so an unready peer blocks the fleet
    // total without erasing healthy scanned or History-backed devices (#2305).
    const resolvedEntries = entries.map((entry) => {
      if (entry.scannedPeriod) {
        return { ...entry, historyReady: false, historyRow: null };
      }
      const fallback = historyFallbackForSingleDevice(periodName, entry.device, payload.deviceHistories, rangeOptions);
      return { ...entry, historyReady: fallback.ready, historyRow: fallback.row };
    });
    const anyResolved = resolvedEntries.some(e => e.scannedPeriod !== null || e.historyReady);
    if (!anyResolved) {
      if (payload.loading === true) {
        return {
          status: 'loading',
          period: periodName,
          range: null,
          detailsAvailable: false,
          deviceDetailsAvailable: {},
          projectedStats: null,
          reason: 'loading',
        };
      }
      return {
        status: 'unavailable',
        period: periodName,
        range: null,
        detailsAvailable: false,
        deviceDetailsAvailable: {},
        projectedStats: null,
        reason: String(payload.historyError || 'historyUnavailable'),
      };
    }
    const fleetComplete = resolvedEntries.every(e => e.scannedPeriod !== null || e.historyReady);
    const fallbackZeroOnly = resolvedEntries
      .filter(e => !e.scannedPeriod)
      .every(e => !e.historyRow?.period
        || (count(e.historyRow.period.totalTokens) === 0 && count(e.historyRow.period.costUsd) === 0));
    const detailsAvailable = fleetComplete && scannedCount > 0 && fallbackZeroOnly;
    const fleetPeriod = emptyFixedPeriod();
    let bounds = null;
    const extendBounds = (r) => {
      if (!r) return;
      bounds = {
        start: !bounds || r.start < bounds.start ? r.start : bounds.start,
        end: !bounds || r.end > bounds.end ? r.end : bounds.end,
      };
    };
    const projectedDevices = resolvedEntries.map(({ device, range, scannedPeriod, historyReady, historyRow }) => {
      if (scannedPeriod) {
        deviceDetailsAvailable[device.deviceId] = true;
        if (fleetComplete) mergePeriodInto(fleetPeriod, scannedPeriod, device, detailsAvailable);
        extendBounds(range);
        return { ...device, periods: { ...(device.periods || {}), [periodName]: scannedPeriod } };
      }
      deviceDetailsAvailable[device.deviceId] = false;
      if (historyReady) {
        if (historyRow?.period) {
          const normDerived = normalizeFixedPeriod(historyRow.period, false);
          normDerived.derivedFixedRange = true;
          if (fleetComplete) mergePeriodInto(fleetPeriod, normDerived, device, false);
          extendBounds(historyRow.range);
          return { ...device, periods: { ...(device.periods || {}), [periodName]: normDerived } };
        }
        // An idle device with verified empty History contributes 0 tokens cleanly.
        const zeroPeriod = emptyFixedPeriod();
        zeroPeriod.derivedFixedRange = true;
        extendBounds(range);
        return { ...device, periods: { ...(device.periods || {}), [periodName]: zeroPeriod } };
      }
      return { ...device, periods: { ...(device.periods || {}), [periodName]: null } };
    });
    if (!bounds) bounds = fixedPeriodRanges.rangeForSelection(periodName, rangeOptions);
    if (!detailsAvailable) fleetPeriod.derivedFixedRange = true;
    return {
      status: fleetComplete ? 'ready' : 'partial',
      period: periodName,
      range: bounds,
      detailsAvailable,
      deviceDetailsAvailable,
      projectedStats: {
        ...stats,
        periods: { ...(stats.periods || {}), [periodName]: fleetComplete ? fleetPeriod : null },
        devices: projectedDevices,
      },
      reason: fleetComplete ? '' : String(payload.historyError || 'historyUnavailable'),
    };
  }
  const FORBIDDEN_PROJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  function resolveAllTimeProjects(stats, payload) {
    if (!stats || typeof stats !== 'object') {
      return { status: 'native', projectedStats: stats ?? null, pendingCount: 0, recoveredCount: 0 };
    }
    const devices = Array.isArray(stats.devices) ? stats.devices : [];
    const revisions = stats.allTimeProjectRevisions || {};
    const payloadDevices = payload?.devices && typeof payload.devices === 'object' ? payload.devices : null;
    const allTime = stats.periods?.allTime || {};
    const mergedProjects = {};
    for (const [projKey, projVal] of Object.entries(allTime.projects || {})) {
      if (!projKey || FORBIDDEN_PROJECT_KEYS.has(projKey) || !projVal || typeof projVal !== 'object') continue;
      mergedProjects[projKey] = {
        ...projVal,
        ...(projVal.clients ? { clients: { ...projVal.clients } } : {}),
        ...(projVal.models ? { models: { ...projVal.models } } : {}),
      };
    }
    let eligibleCount = 0;
    let recoveredCount = 0;
    let pendingCount = 0;
    const projectedDevices = devices.map((device) => {
      if (!device || device.projectsEnabled === false || device.allTimeProjectsOmitted !== true
        || device.allTimeProjectsIncomplete === true) {
        return device;
      }
      eligibleCount += 1;
      const expectedRev = revisions[device.deviceId];
      const entry = payloadDevices?.[device.deviceId];
      const entryProjects = entry?.projects;
      if (!expectedRev || !entry || entry.revision !== expectedRev
        || !entryProjects || typeof entryProjects !== 'object' || Array.isArray(entryProjects)) {
        pendingCount += 1;
        return device;
      }
      recoveredCount += 1;
      const cleanDeviceProjects = {};
      for (const [projKey, value] of Object.entries(entryProjects)) {
        if (!projKey || FORBIDDEN_PROJECT_KEYS.has(projKey) || !value || typeof value !== 'object') continue;
        cleanDeviceProjects[projKey] = value;
        const previous = mergedProjects[projKey];
        const nextProject = { label: previous?.label || value.label || projKey };
        for (const field of ['tokens', 'costUsd', 'unpricedTokens']) {
          const prevNum = numeric(previous?.[field]);
          const valNum = numeric(value[field]);
          if (field === 'costUsd') {
            nextProject.costUsd = valNum !== null && prevNum !== null
              ? Number((prevNum + valNum).toFixed(6))
              : (previous ? previous.costUsd : valNum);
          } else {
            nextProject[field] = count(previous?.[field]) + count(value[field]);
          }
        }
        for (const field of ['clients', 'models']) {
          const counts = {};
          for (const [k, v] of Object.entries(previous?.[field] || {})) counts[k] = count(counts[k]) + count(v);
          for (const [k, v] of Object.entries(value[field] || {})) {
            if (k && !FORBIDDEN_PROJECT_KEYS.has(k)) counts[k] = count(counts[k]) + count(v);
          }
          nextProject[field] = counts;
        }
        mergedProjects[projKey] = nextProject;
      }
      return {
        ...device,
        allTimeProjectsOmitted: false,
        periods: {
          ...(device.periods || {}),
          allTime: { ...(device.periods?.allTime || {}), projects: cleanDeviceProjects },
        },
      };
    });
    if (eligibleCount === 0) {
      return { status: 'native', projectedStats: stats, pendingCount: 0, recoveredCount: 0 };
    }
    const projectsIncomplete = projectedDevices.some(
      (device) => Boolean(device?.allTimeProjectsOmitted || device?.allTimeProjectsIncomplete
        || (device?.projectsEnabled === false && count(device?.periods?.allTime?.totalTokens) > 0))
    );
    const projectedStats = recoveredCount > 0
      ? {
          ...stats,
          devices: projectedDevices,
          projectsIncomplete,
          periods: {
            ...(stats.periods || {}),
            allTime: { ...allTime, projects: mergedProjects },
          },
        }
      : { ...stats, projectsIncomplete };
    const status = pendingCount === 0 ? 'ready' : (payload?.loading ? 'loading' : 'partial');
    return { status, projectedStats, pendingCount, recoveredCount };
  }
  function filterLimitProviders(providers) {
    if (!Array.isArray(providers) || !providers.length) return [];
    const hasLiveMuseWeb = providers.some((row) => row?.provider === 'muse'
      && row?.source === 'web'
      && (row.status === 'ok' || row.stale === true));
    if (!hasLiveMuseWeb) return providers;
    return providers.filter((row) => !(
      row?.provider === 'muse'
      && row?.source === 'cli'
      && row.status === 'notConfigured'
      && row.stale !== true
      && !(row.windows || []).length
    ));
  }
  function select(stats, deviceId, periodName, now = Date.now()) {
    const device = deviceId ? (stats?.devices || []).find((row) => row.deviceId === deviceId) : null;
    // A removed device is unavailable. Never silently show the fleet's totals.
    if (deviceId && !device) return { period: null, providers: [], device: null, expired: false };
    const isExpired = device && expired(device, periodName, now);
    return {
      period: isExpired ? null : (device || stats)?.periods?.[periodName] || null,
      providers: filterLimitProviders((device || stats)?.limits?.providers || []),
      device,
      expired: Boolean(isExpired),
    };
  }
  function breakdown(period, kind, options = {}) {
    if (kind === 'projects') {
      return Object.entries(period?.projects || {}).map(([id, row]) => ({ id, label: row.label || id, tokens: count(row.tokens), cost: numeric(row.costUsd) }))
        .sort((a, b) => b.tokens - a.tokens || a.label.localeCompare(b.label));
    }
    const costs = kind === 'models' ? period?.modelCosts : period?.clientCosts;
    const rows = Object.entries(period?.[kind] || {}).map(([id, tokens]) => ({ id, label: id, tokens: count(tokens), cost: numeric(costs?.[id]) }))
      .sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id));
    if (kind !== 'clients' || options?.separateQoderClients === true) return rows;
    const qoderRows = rows.filter(row => row.id === 'qoder' || row.id === 'qodercn');
    if (!qoderRows.length) return rows;
    const merged = {
      id: 'qoder',
      ids: qoderRows.map(row => row.id),
      label: 'qoder',
      tokens: qoderRows.reduce((sum, row) => sum + row.tokens, 0),
      cost: qoderRows.every(row => row.cost !== null)
        ? qoderRows.reduce((sum, row) => sum + row.cost, 0)
        : null,
    };
    return [...rows.filter(row => row.id !== 'qoder' && row.id !== 'qodercn'), merged]
      .sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id));
  }
  function deviceBreakdown(stats, periodName, now = Date.now(), options = {}) {
    const rows = (Array.isArray(stats?.devices) ? stats.devices : [])
      .filter((dev) => dev && typeof dev.deviceId === 'string' && dev.deviceId)
      .map((dev) => {
        const isExpired = expired(dev, periodName, now);
        const periodData = isExpired ? null : dev.periods?.[periodName] || null;
        const base = {
          id: dev.deviceId,
          deviceId: dev.deviceId,
          label: dev.hostname || dev.deviceId,
          hostname: dev.hostname || null,
          deviceKind: deviceKind(dev.deviceKind),
          platform: dev.platform || null,
          osName: dev.osName || null,
          osVersion: dev.osVersion || null,
          agentVersion: dev.agentVersion || null,
          stale: dev.stale === true,
          updatedAt: dev.updatedAt || null,
        };
        if (!periodData) {
          return {
            ...base,
            status: isExpired ? 'expired' : 'missing',
            available: false,
            expired: Boolean(isExpired),
            tokens: null,
            cost: null,
            clients: [],
          };
        }
        const tokens = count(periodData.totalTokens);
        const cost = numeric(periodData.costUsd);
        const clientRows = breakdown(periodData, 'clients', options);
        const attributedTokens = clientRows.reduce((sum, row) => sum + row.tokens, 0);
        const remainderTokens = Math.max(0, tokens - attributedTokens);
        const clients = clientRows.slice();
        if (clientRows.length > 0 && remainderTokens > 0) {
          const knownCost = clientRows.every((row) => row.cost !== null)
            ? clientRows.reduce((sum, row) => sum + row.cost, 0)
            : null;
          const remainderCost = cost !== null && knownCost !== null && cost + 1e-9 >= knownCost
            ? Math.max(0, cost - knownCost)
            : null;
          clients.push({
            id: '__unattributed__',
            label: '未归因',
            tokens: remainderTokens,
            cost: remainderCost,
          });
        }
        return {
          ...base,
          status: 'active',
          available: true,
          expired: false,
          tokens,
          cost,
          clients,
        };
      });
    return rows.sort((a, b) => {
      if (a.available !== b.available) return a.available ? -1 : 1;
      if (a.available && b.available) {
        return b.tokens - a.tokens || Number(a.stale) - Number(b.stale) || a.label.localeCompare(b.label) || a.deviceId.localeCompare(b.deviceId);
      }
      return Number(a.expired) - Number(b.expired) || a.label.localeCompare(b.label) || a.deviceId.localeCompare(b.deviceId);
    });
  }
  function sessions(period, query = '', options = {}) {
    const search = query.trim().toLocaleLowerCase();
    const sortBy = options?.sortBy || 'recent';
    const rows = Object.entries(period?.sessions || {}).map(([key, row]) => {
      const parentClient = row.parentClient || row.client;
      const linked = Boolean(row.parentSessionId)
        && (parentClient !== row.client || row.parentSessionId !== row.sessionId);
      return { ...row, key, parentKey: linked ? `${parentClient}:${row.parentSessionId}` : '' };
    });
    const matches = row => [row.title, row.sessionId, row.client, row.projectLabel, row.latestModel, ...Object.keys(row.models || {})]
      .some(value => String(value || '').toLocaleLowerCase().includes(search));
    // Filter whole families so a matching child never loses its parent or the
    // other accounting members. Pagination is applied by the view afterwards.
    return sessionGroups.sessionFamilies(rows, row => row.sessionKind !== 'background-review' && !sessionLive.isGrokBotSession(row))
      .map(({ parent, members, splitIdentity }) => {
        if (!members.length) return parent;
        const identity = sessionGroups.conversationIdentity(parent);
        const sameConversation = row => sessionGroups.conversationIdentity(row) === identity;
        const main = [parent, ...members].filter(sameConversation).sort(compareSessions);
        const children = members.filter(row => !sameConversation(row)).sort(compareSessions);
        const groupRows = [...main, ...children].map(row => ({ ...row, groupRole: sameConversation(row) ? 'main' : 'subagent' }));
        const group = { ...main[0],
          key: `session-group:subagents:${identity.replace(/^session:/, '')}${splitIdentity ? `:root:${encodeURIComponent(parent.key)}` : ''}`,
          detailKey: main[0].key,
          groupRows,
          subagentCount: new Set(children.map(sessionGroups.conversationIdentity)).size,
          lastUsedAt: [...groupRows].sort(compareSessions)[0].lastUsedAt,
        };
        if (groupRows.every(row => row.tokenDataUnavailable === true)) group.tokenDataUnavailable = true;
        else delete group.tokenDataUnavailable;
        for (const field of ['totalTokens', 'costUsd', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens',
          'reasoningTokens', 'unclassifiedTokens', 'messageCount', 'timedOutputTokens', 'timedDurationMs']) {
          const values = groupRows.map(row => numeric(row[field]));
          group[field] = values.every(value => value !== null) ? values.reduce((sum, value) => sum + value, 0) : null;
        }
        group.unpricedTokens = groupRows.reduce((sum, row) => sum + count(row.unpricedTokens), 0);
        group.models = {};
        for (const row of groupRows) {
          for (const [model, tokens] of Object.entries(row.models || {})) {
            group.models[model] = count(group.models[model]) + count(tokens);
          }
        }
        return group;
      })
      .filter(row => !search || (row.groupRows || [row]).some(matches))
      .sort((a, b) => compareSessionsBy(a, b, sortBy));
  }
  function compareSessions(a, b) {
    return (Date.parse(b.lastUsedAt || '') || 0) - (Date.parse(a.lastUsedAt || '') || 0) || a.key.localeCompare(b.key);
  }
  function compareSessionsBy(a, b, sortBy = 'recent') {
    const recent = (Date.parse(b.lastUsedAt || '') || 0) - (Date.parse(a.lastUsedAt || '') || 0);
    if (sortBy === 'tokens') {
      const tokens = count(b.totalTokens) - count(a.totalTokens);
      const cost = (numeric(b.costUsd) ?? -1) - (numeric(a.costUsd) ?? -1);
      return tokens || recent || cost || a.key.localeCompare(b.key);
    }
    if (sortBy === 'cost') {
      const cost = (numeric(b.costUsd) ?? -1) - (numeric(a.costUsd) ?? -1);
      const tokens = count(b.totalTokens) - count(a.totalTokens);
      return cost || tokens || recent || a.key.localeCompare(b.key);
    }
    return recent || a.key.localeCompare(b.key);
  }
  function sessionUsageDisplay(row) {
    const pending = row?.tokenDataUnavailable === true;
    const tokens = numeric(row?.totalTokens);
    const cost = numeric(row?.costUsd);
    return {
      pending,
      tokensText: pending ? compact(tokens ?? 0) : tokens === null ? '—' : compact(tokens),
      costText: pending ? money(cost ?? 0) : money(cost),
    };
  }
  function filterSessionTools(rows, selectedTool = '') {
    const clients = row => (row.groupRows || [row]).map(member => member.client).filter(Boolean);
    const tools = [...new Set(rows.flatMap(clients))].sort();
    const tool = tools.length > 1 && tools.includes(selectedTool) ? selectedTool : '';
    return { tools, tool, rows: tool ? rows.filter(row => clients(row).includes(tool)) : rows };
  }
  function sessionToolSubtotal(period, rows, client, options = {}) {
    if (!period || typeof period !== 'object' || !client || typeof client !== 'string') return null;
    const incomplete = options?.incomplete === true;
    const tokens = Object.prototype.hasOwnProperty.call(period.clients || {}, client) ? numeric(period.clients[client]) : null;
    const cost = Object.prototype.hasOwnProperty.call(period.clientCosts || {}, client) ? numeric(period.clientCosts[client]) : null;
    const unpriced = Object.prototype.hasOwnProperty.call(period.clientUnpricedTokens || {}, client)
      ? numeric(period.clientUnpricedTokens[client]) : null;
    const clientCostValues = Object.values(period.clientCosts || {});
    const zeroCost = numeric(period.costUsd) === 0
      && clientCostValues.every((value) => numeric(value) === 0);
    const resolvedPeriodCost = cost ?? (zeroCost ? 0 : null);
    let memberCount = 0;
    let rowTokens = 0;
    let rowCost = 0;
    let hasRowCost = false;
    let rowUnpriced = 0;
    let anyUnavailable = false;
    for (const row of Array.isArray(rows) ? rows : []) {
      const members = Array.isArray(row?.groupRows) && row.groupRows.length ? row.groupRows : [row];
      for (const member of members) {
        if (!member || member.client !== client) continue;
        memberCount += 1;
        if (member.tokenDataUnavailable === true) {
          anyUnavailable = true;
          continue;
        }
        const memberTokens = numeric(member.totalTokens);
        const memberCost = numeric(member.costUsd);
        if (memberTokens === null) {
          anyUnavailable = true;
          continue;
        }
        rowTokens += memberTokens;
        if (memberCost !== null) {
          hasRowCost = true;
          rowCost += memberCost;
        }
        rowUnpriced += count(member.unpricedTokens);
      }
    }
    const usePeriodOnly = incomplete || client === 'reasonix' || anyUnavailable
      || (tokens !== null && cost !== null && unpriced !== null);
    const finalTokens = usePeriodOnly ? tokens : (tokens ?? (memberCount > 0 ? rowTokens : null));
    const finalCost = usePeriodOnly
      ? resolvedPeriodCost
      : (resolvedPeriodCost ?? (memberCount > 0 && hasRowCost ? Number(rowCost.toFixed(6)) : null));
    const finalUnpriced = usePeriodOnly ? unpriced : (unpriced ?? (memberCount > 0 ? rowUnpriced : null));
    const totalPeriodTokens = numeric(period.totalTokens);
    const sharePct = totalPeriodTokens !== null && totalPeriodTokens > 0 && finalTokens !== null
      ? Math.min(100, (finalTokens / totalPeriodTokens) * 100)
      : null;
    return {
      client,
      tokens: finalTokens,
      cost: finalCost,
      unpriced: finalUnpriced,
      sharePct,
      count: memberCount,
    };
  }
  function filterSessionStatuses(statuses, filter = 'all') {
    const counts = { running: 0, waiting: 0, ended: 0 };
    const indices = [];
    statuses.forEach((status, index) => {
      if (Object.prototype.hasOwnProperty.call(counts, status.state)) counts[status.state]++;
      if (filter === 'all' || status.state === filter) indices.push(index);
    });
    return { counts, indices };
  }
  function deviceKind(value) { return deviceKinds.normalizeDeviceKind(value); }
  function sessionDevices(row, stats, period, deviceId = '') {
    const keys = (row.groupRows || [row]).map(member => member.key);
    // Provenance is display-only. A shared accounting key may have several
    // owners, and a family may span devices; retain all of them without summing.
    return (stats?.devices || []).filter(device => (!deviceId || device.deviceId === deviceId)
      && keys.some(key => Object.prototype.hasOwnProperty.call(device.periods?.[period]?.sessions || {}, key)))
      .map(device => ({ deviceId: device.deviceId, hostname: device.hostname || device.deviceId,
        platform: device.osName || device.platform || '', deviceKind: deviceKind(device.deviceKind), stale: device.stale === true }));
  }
  function sessionDetail(stats, key, options = {}) {
    const device = options.deviceId ? (stats?.devices || []).find((row) => row.deviceId === options.deviceId) : null;
    if (options.deviceId && !device) return null;
    const periods = (device || stats)?.periods;
    const now = options.now ?? Date.now();
    const preferred = options.period && isDerivedPeriod(options.period)
      ? [options.period, 'month', 'today']
      : options.period === 'today'
        ? ['today', 'month']
        : ['month', 'today'];
    for (const period of preferred) {
      if (device && expired(device, period, now)) continue;
      const rows = periods?.[period]?.sessions;
      if (!rows || !Object.prototype.hasOwnProperty.call(rows, key)) continue;
      const row = { ...rows[key], key };
      const owners = (stats.devices || []).filter((source) => (!device || source.deviceId === device.deviceId)
        && Object.prototype.hasOwnProperty.call(source.periods?.[period]?.sessions || {}, key))
        .map((source) => ({ deviceId: source.deviceId, hostname: source.hostname || source.deviceId,
          stale: source.stale === true, platform: source.osName || source.platform || '', deviceKind: deviceKind(source.deviceKind),
          updatedAt: source.updatedAt, receivedAt: source.receivedAt, session: source.periods[period].sessions[key] }));
      const rowParentClient = row.parentClient || row.client;
      const rowHasLocalParent = Boolean(row.parentSessionId)
        && (rowParentClient !== row.client || row.parentSessionId !== row.sessionId);
      let parentKey = rowHasLocalParent ? `${rowParentClient}:${row.parentSessionId}` : '';
      if (!parentKey && row.t3ParentThreadId && row.t3ParentThreadId !== row.t3ThreadId) {
        const delegatedParent = Object.entries(rows)
          .filter(([candidateKey, candidate]) => candidateKey !== key
            && candidate?.t3ThreadId === row.t3ParentThreadId)
          .sort(([a], [b]) => a.localeCompare(b))[0];
        parentKey = delegatedParent ? delegatedParent[0] : '';
      }
      const children = Object.entries(rows).filter(([childKey, child]) => {
        if (childKey === key || !child) return false;
        const childParentClient = child.parentClient || child.client;
        const childHasLocalParent = Boolean(child.parentSessionId)
          && (childParentClient !== child.client || child.parentSessionId !== child.sessionId);
        if (childHasLocalParent) {
          return child.parentSessionId === row.sessionId && childParentClient === row.client;
        }
        return Boolean(row.t3ThreadId && child.t3ParentThreadId === row.t3ThreadId && child.t3ThreadId !== row.t3ThreadId);
      })
        .map(([childKey, child]) => ({ key: childKey, label: child.title || child.projectLabel || child.sessionId || childKey }));
      const duration = numeric(row.timedDurationMs);
      const timedOutput = numeric(row.timedOutputTokens);
      return {
        row, period, owners, children, parentKey,
        models: breakdown({ models: row.models, modelCosts: row.modelCosts }, 'models').map(model => (
          row.modelTokenComponents?.[model.id] ? { ...model, components: row.modelTokenComponents[model.id] } : model
        )),
        providers: Object.entries(row.providers || {}).map(([label, tokens]) => ({ label, tokens: count(tokens) })),
        context: sessionLive.sessionContextWindow(row),
        promptCache: sessionLive.sessionPromptCacheForRow(row, now),
        tokensPerSecond: duration > 0 && timedOutput !== null ? timedOutput / duration * 1000 : null,
      };
    }
    return null;
  }
  function sessionStatus(session, options = {}) {
    if (session.groupRows?.length) {
      const statuses = session.groupRows.map(row => sessionStatus(row, options));
      const reading = statuses.find(status => status.state === 'running')
        || statuses.find(status => status.state === 'waiting')
        || statuses.find(status => status.state !== 'archived') || statuses[0];
      const deadlines = statuses.map(status => status.nextChangeAt).filter(at => at > (options.now ?? Date.now()));
      return { ...reading, nextChangeAt: deadlines.length ? Math.min(...deadlines) : 0 };
    }
    const now = Number(options.now ?? Date.now());
    const unknown = (label, detail) => ({ state: 'unknown', label, detail, source: 'unknown', observedAt: '', nextChangeAt: 0 });
    if (sessionLive.isArchivedSession(session)) {
      return { state: 'archived', label: '已归档', detail: '会话来源已归档或删除', source: 'archive', observedAt: '', nextChangeAt: 0 };
    }
    if (options.foreground === false) return unknown('已暂停', '应用在后台，状态刷新已暂停');
    if (!options.connected) return unknown('状态未知', '未连接到 Hub，无法确认当前状态');
    const fetchedAt = numeric(options.fetchedAt);
    if (!fetchedAt || fetchedAt > now || now - fetchedAt >= REMOTE_STATUS_MAX_AGE_MS) {
      return unknown('状态已过期', '已超过 30 秒未成功读取 Hub');
    }
    const liveExpiry = sessionLive.liveActivityExpiryAt(session, now);
    const last = Date.parse(session.lastUsedAt || '');
    // The aggregate may take live evidence from a different device than its
    // accounting timestamp. Check the owners of the evidence actually shown.
    const owners = (options.stats?.devices || []).filter((device) => {
      if (options.deviceId && device.deviceId !== options.deviceId) return false;
      if (expired(device, options.period, now)) return false;
      const row = device.periods?.[options.period]?.sessions?.[session.key];
      if (!row || sessionLive.isArchivedSession(row)) return false;
      return liveExpiry
        ? row.liveActivity?.state === session.liveActivity.state
          && Date.parse(row.liveActivity?.observedAt || '') === Date.parse(session.liveActivity.observedAt)
        : Date.parse(row.lastUsedAt || '') === last;
    });
    if (!owners.some((device) => device.stale !== true)) {
      return unknown('状态未知', owners.length ? '状态来源设备的上报已过期' : '无法确认此状态的来源设备');
    }
    // The shared desktop rule tolerates future local transcript clocks. A
    // remote viewer cannot verify that clock, so do not infer activity from it.
    if (!liveExpiry && (!Number.isFinite(last) || last > now)) {
      return unknown('状态未知', last > now ? '来源设备时间超前，无法推断当前状态' : '采集端未提供会话活动时间');
    }
    const state = sessionLive.sessionActivityState(session, now);
    const inferred = state === 'running' && !liveExpiry && session.turnEnded !== false;
    const label = ({ running: '运行中', waiting: '等待中', ended: '本轮已结束', idle: '空闲' })[state];
    const source = liveExpiry ? 'native' : inferred ? 'inferred' : 'transcript';
    const next = sessionLive.nextSessionStatusChangeAt([session], now);
    return {
      state, label, source,
      detail: liveExpiry ? '采集端原生状态' : inferred ? '按最近会话活动推断，未确认当前正在运行' : '按会话记录与本轮结束标记判断',
      observedAt: liveExpiry ? session.liveActivity.observedAt : session.lastUsedAt,
      nextChangeAt: Math.min(fetchedAt + REMOTE_STATUS_MAX_AGE_MS, next > now ? next : Infinity),
    };
  }
  function limitSelectionKey(provider) {
    const accountKey = String(provider?.accountKey || '').trim();
    if (!accountKey) return '';
    if (provider?.provider === 'alibaba') return `${accountKey}:${String(provider.region || '').trim() || 'cn'}`;
    return accountKey;
  }
  function limitPresentationOrderRank(provider, order) {
    if (!Array.isArray(order) || !order.length || !provider) return -1;
    const region = String(provider.region || '').trim() || 'cn';
    const selKey = limitSelectionKey(provider);
    if (selKey) {
      const idx = order.indexOf(selKey);
      if (idx >= 0) return idx;
    }
    const aliases = Array.isArray(provider.accountKeyAliases) ? provider.accountKeyAliases : [];
    for (const rawAlias of aliases) {
      const alias = String(rawAlias || '').trim();
      if (!alias) continue;
      const key = provider.provider === 'alibaba' ? `${alias}:${region}` : alias;
      const idx = order.indexOf(key);
      if (idx >= 0) return idx;
    }
    return -1;
  }
  function applyLimitPresentationOrder(providers, presentation) {
    if (!Array.isArray(providers) || !providers.length || !presentation || typeof presentation !== 'object') return providers;
    const result = providers.slice();
    for (const providerId of Object.keys(presentation)) {
      const order = presentation[providerId]?.order;
      if (!Array.isArray(order) || !order.length) continue;
      const positions = [];
      for (let i = 0; i < result.length; i++) {
        if (result[i]?.provider === providerId) positions.push(i);
      }
      if (positions.length < 2) continue;
      const ordered = positions
        .map((pos, originalIdx) => {
          const row = result[pos];
          const rank = limitPresentationOrderRank(row, order);
          return { row, rank: rank >= 0 ? rank : order.length + originalIdx, originalIdx };
        })
        .sort((a, b) => a.rank - b.rank || a.originalIdx - b.originalIdx);
      positions.forEach((pos, idx) => { result[pos] = ordered[idx].row; });
    }
    return result;
  }
  function limitAccount(provider, stats, deviceId = '', presentation = null) {
    const museSource = provider.provider === 'muse' ? provider.source === 'web' ? 'web' : 'cli' : '';
    const minimaxSource = provider.provider === 'minimax' ? provider.source || '' : '';
    const sourceId = deviceId || provider.sourceDeviceId || '';
    const device = (stats?.devices || []).find((row) => row.deviceId === sourceId);
    const sourceLabel = sourceId
      ? device?.hostname && device.hostname !== sourceId ? `${device.hostname} · ${sourceId}` : sourceId
      : provider.provider === 'muse' ? '来源设备未知' : '';
    // Claude organizations can share an email. Muse CLI is device-scoped;
    // its independent web reading keeps one identity across winning devices.
    // Qoder migration's provisional default slot key is also device-scoped.
    const qoderDefaultSlot = provider.provider === 'qoder' && provider.accountKey === QODER_DEFAULT_SLOT_KEY;
    const key = JSON.stringify([
      provider.provider, provider.accountKey || provider.accountEmail || provider.accountName || '',
      provider.profileName || '', provider.workspaceKind || '',
      museSource === 'cli' || (!provider.accountKey && museSource !== 'web') || qoderDefaultSlot ? sourceId : '',
      museSource,
      provider.adapterId || '', provider.region || '',
      minimaxSource,
    ]);
    const mimoProduct = provider.provider === 'mimo' ? windowLabels?.mimoProductLabel(provider) : '';
    const productLabel = museSource ? museSource === 'web' ? 'Muse' : 'Muse Code'
      : mimoProduct ? mimoProduct === 'Console' ? 'MiMo Console' : 'MiMo Desktop'
      : provider.provider === 'minimax' ? minimaxSource === 'oauth' ? 'MiniMax Code'
        : provider.accountLabel === 'Pay-as-you-go' ? 'MiniMax API' : provider.accountLabel === 'Token Plan' ? 'MiniMax Token Plan' : 'MiniMax' : '';
    const regionLabel = provider.provider === 'minimax'
      ? ({ cn: '中国', en: '国际' })[provider.region] || ''
      : provider.provider === 'qoder'
        ? ({ global: '国际站', cn: '中国站' })[provider.region] || ''
      : provider.provider === 'alibaba'
        ? ({ cn: '中国站 · 团队版', intl: '国际站 · 团队版', 'cn-personal': '中国站 · 个人版', 'intl-personal': '国际站 · 个人版' })[provider.region] || ''
        : '';
    const presLabels = presentation && typeof presentation === 'object' ? presentation[provider.provider]?.labels : null;
    const region = String(provider.region || '').trim() || 'cn';
    const lookupKeys = [
      limitSelectionKey(provider),
      ...(Array.isArray(provider.accountKeyAliases) ? provider.accountKeyAliases : [])
        .map(alias => String(alias || '').trim())
        .filter(Boolean)
        .map(alias => provider.provider === 'alibaba' ? `${alias}:${region}` : alias),
    ].filter(Boolean);
    let displayName = '';
    if (presLabels && typeof presLabels === 'object' && lookupKeys.length > 0) {
      const matchedKey = lookupKeys.find(k => Object.prototype.hasOwnProperty.call(presLabels, k));
      if (matchedKey) displayName = String(presLabels[matchedKey] || '').trim();
      else if (typeof provider.accountDisplayName === 'string') displayName = provider.accountDisplayName.trim();
    } else if (typeof provider.accountDisplayName === 'string') {
      displayName = provider.accountDisplayName.trim();
    }
    const rawPlanLabel = typeof provider.planLabel === 'string' ? provider.planLabel.trim() : '';
    const presPlanLabels = provider.provider === 'antigravity' && provider.source === 'cli'
      && presentation && typeof presentation === 'object'
      ? presentation.antigravity?.planLabels
      : null;
    const accKey = String(provider.accountKey || '').trim();
    let planLabel = rawPlanLabel;
    if (presPlanLabels && typeof presPlanLabels === 'object' && accKey
      && Object.prototype.hasOwnProperty.call(presPlanLabels, accKey)) {
      planLabel = String(presPlanLabels[accKey] || '').trim();
    } else if (provider.provider === 'muse' && provider.source === 'web' && planLabel) {
      planLabel = planLabel.replace(/^Muse\s+/iu, '').trim() || planLabel;
    } else if (provider.provider === 'zai') {
      const zaiSeed = planLabel || (typeof provider.accountLabel === 'string' ? provider.accountLabel.trim() : '');
      if (zaiSeed) planLabel = zaiSeed.replace(/^GLM\s+Coding\s+/iu, '').trim() || zaiSeed;
    }
    return { key, sourceLabel, ...(displayName ? { displayName } : {}), ...(planLabel ? { planLabel } : {}), ...(productLabel ? { productLabel } : {}), ...(regionLabel ? { regionLabel } : {}) };
  }
  function soleAccountTitle(provider, account = null) {
    if (provider?.provider !== 'thirdparty') return '';
    const chosen = String(account?.displayName ?? provider.accountDisplayName ?? '').trim();
    if (chosen) return chosen;
    const name = String(provider.accountName || '').trim();
    return provider.adapterId === 'custom' && name.toLowerCase() !== 'environment' ? name : '';
  }
  function limitGroups(providers, stats, deviceId = '', presentation = null) {
    const orderedProviders = applyLimitPresentationOrder(filterLimitProviders(providers), presentation);
    const groups = new Map();
    const individuals = new Map();
    for (const provider of orderedProviders) {
      // A verified API -> Code link groups headings only. Each original row,
      // quota, status, currency and history identity remains independent.
      const code = provider.provider === 'minimax' && provider.source === 'api'
        && provider.accountKey && provider.accountKey !== provider.relatedAccountKey
        && /^sha256:[a-f0-9]{64}$/.test(provider.relatedAccountKey || '')
        && orderedProviders.find(row => row.provider === 'minimax' && row.source === 'oauth'
          && row.accountKey === provider.relatedAccountKey && row.region && row.region === provider.region);
      const owner = code || provider;
      const ownerAccount = limitAccount(owner, stats, deviceId, presentation);
      let key;
      if (owner.provider === 'minimax' && owner.source === 'oauth' && owner.accountKey) {
        key = JSON.stringify(['minimax-group', owner.region || '', owner.accountKey]);
      } else {
        const identity = limitAccount(provider, stats, deviceId, presentation).key;
        const duplicate = individuals.get(identity) || 0;
        individuals.set(identity, duplicate + 1);
        key = JSON.stringify(['card', identity, duplicate]);
      }
      if (!groups.has(key)) groups.set(key, { key, label: ownerAccount.displayName || owner.accountName || owner.accountEmail || 'MiniMax 账户', providers: [] });
      groups.get(key).providers.push(provider);
    }
    return [...groups.values()].map(group => ({ ...group,
      linked: group.providers.some(row => row.source === 'oauth') && group.providers.some(row => row.source === 'api'),
      providers: group.providers.slice().sort((a, b) => Number(b.source === 'oauth') - Number(a.source === 'oauth')),
    }));
  }
  function limitSpend(provider) {
    const bal = provider?.balance;
    if (!bal || typeof bal !== 'object') return [];
    const currency = bal.currency;
    if (provider.provider === 'minimax') {
      if (provider.source !== 'api' || provider.accountLabel !== 'Pay-as-you-go') return [];
      if (!['CNY', 'USD'].includes(currency)) return [];
      const fields = [['todaySpend', '今日'], ['weekSpend', '近7天'], ['monthSpend', '本月'], ['allTimeSpend', '累计']];
      if (!fields.some(([key]) => Object.prototype.hasOwnProperty.call(bal, key))) return [];
      return fields.map(([key, label]) => ({ key, label, value: money(numeric(bal[key]), currency) }));
    }
    if (!currency || currency === 'CREDITS') return [];
    const fields = [['todaySpend', '今日'], ['weekSpend', '近7天'], ['monthSpend', '本月'], ['allTimeSpend', '累计']];
    const rows = fields
      .filter(([key]) => numeric(bal[key]) !== null)
      .map(([key, label]) => ({ key, label, value: money(numeric(bal[key]), currency) }));
    if (numeric(bal.searchSpend) > 0) rows.push({ key: 'searchSpend', label: 'Search 搜索', value: money(numeric(bal.searchSpend), currency) });
    if (numeric(bal.fetchSpend) > 0) rows.push({ key: 'fetchSpend', label: 'Fetch 抓取', value: money(numeric(bal.fetchSpend), currency) });
    return rows;
  }
  function limitBalanceDetails(provider) {
    if (provider.provider !== 'mimo') return [];
    const currency = provider.balance?.currency;
    if (!currency) return [];
    return [['giftBalance', '赠送余额'], ['cashBalance', '现金余额']]
      .filter(([key]) => numeric(provider.balance?.[key]) !== null)
      .map(([key, label]) => ({ key, label, value: money(provider.balance[key], currency) }));
  }
  function quotaTrendBounds(provider, window, now = Date.now()) {
    // Video is an interval count pool. Its wire kind does not prove a weekly
    // duration. Only an explicit duration can establish its cycle start.
    const video = provider.provider === 'minimax' && window.label === 'Video' && !(numeric(window.windowMinutes) > 0);
    return historyModel.trendBounds(video ? { ...window, kind: '' } : window, now, provider.provider);
  }
  function sessionReasoningEffort(row) {
    return sessionLive.isSessionReasoningEffortClient(row?.client) ? sessionLive.normalizeReasoningEffort(row.reasoningEffort) : null;
  }
  // The latest main continuation owns this snapshot; a newer child or a large
  // historical model bucket cannot establish the parent's last-used model.
  function sessionLatestModel(row) {
    const value = (row?.groupRows?.[0] || row)?.latestModel;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }
  function sessionModelLabel(row) {
    const models = Object.entries(row?.models || {}).filter(([, tokens]) => count(tokens) > 0).map(([model]) => model);
    const latest = sessionLatestModel(row);
    if (latest) {
      const others = models.filter(model => model !== latest).length;
      return `${latest}${others ? ` +${others}` : ''}`;
    }
    return models.length > 1 ? `${models.length} 个模型` : models[0] || '模型未知';
  }
  function sessionMainModelLabel(row) {
    if (!Array.isArray(row?.groupRows) || !row.groupRows.length) return sessionModelLabel(row);
    const mainRows = row.groupRows.filter(member => member?.groupRole === 'main');
    if (!mainRows.length) return sessionModelLabel(row);
    const models = {};
    for (const member of mainRows) {
      for (const [model, tokens] of Object.entries(member.models || {})) {
        models[model] = count(models[model]) + count(tokens);
      }
    }
    return sessionModelLabel({ latestModel: sessionLatestModel(row), models });
  }
  function sessionAgeShort(value, now = Date.now()) {
    const ms = typeof value === 'number' ? value : Date.parse(value || '');
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const minutes = Math.round(Math.max(0, now - ms) / 60000);
    if (minutes < 1) return '<1m';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.round(hours / 24)}d`;
  }
  function sessionAgeText(value, now = Date.now()) {
    const ms = typeof value === 'number' ? value : Date.parse(value || '');
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const minutes = Math.round(Math.max(0, now - ms) / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes} 分钟前`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} 小时前`;
    return `${Math.round(hours / 24)} 天前`;
  }
  function sessionListPresentation(row) {
    const title = typeof row?.title === 'string' ? row.title.trim() : '';
    const projectLabel = typeof row?.projectLabel === 'string' ? row.projectLabel.trim() : '';
    const isGroup = Array.isArray(row?.groupRows) && row.groupRows.length > 0;
    const toolModelHeading = `${clientLabel(row?.client)} · ${sessionModelLabel(row)}`;
    if (title) {
      return {
        heading: title,
        detailHeading: title,
        titled: true,
        usesProjectHeading: false,
        showInlineSessionId: false,
      };
    }
    // Standalone untitled sessions use the project name on the list while
    // retaining tool · model for Session Details and keeping the ID visible.
    if (!isGroup && projectLabel) {
      return {
        heading: projectLabel,
        detailHeading: toolModelHeading,
        titled: false,
        usesProjectHeading: true,
        showInlineSessionId: true,
      };
    }
    return {
      heading: toolModelHeading,
      detailHeading: toolModelHeading,
      titled: false,
      usesProjectHeading: false,
      showInlineSessionId: !isGroup,
    };
  }
  function quota(provider, window, options = {}) {
    const showUsed = options.showUsed !== false;
    const rawLabel = String(window?.label || '').trim();
    let resolvedWindowLabel = rawLabel
      ? (windowLabels?.limitWindowLabel ? windowLabels.limitWindowLabel(provider?.provider, window) : rawLabel)
      : (({ session: '当前会话', weekly: '每周额度', daily: '每日额度', monthly: '每月额度', billing: '账期额度' })[window?.kind] || window?.kind || '额度');
    if (provider?.provider === 'antigravity' && resolvedWindowLabel) {
      const antigravityClaudeLabelMatch = resolvedWindowLabel.match(/^claude(?:\s*(?:and|&|\/)\s*(?:gpt|3p))?(?:\s+models)?(\s+(?:5-hour|weekly))$/i);
      if (antigravityClaudeLabelMatch) {
        resolvedWindowLabel = `Claude${antigravityClaudeLabelMatch[1]}`;
      }
    }

    if (String(window?.detail || '').trim().toLowerCase() === 'unlimited') {
      return { label: resolvedWindowLabel || '额度', value: '无限额', percent: null, remaining: false };
    }
    if (window && balance.isCreditsWindow(window)) {
      if (provider?.provider === 'muse' && provider?.source === 'web' && window.resetDescription?.endsWith(' tokens left')) {
        return { label: '额外 Tokens', value: `${window.resetDescription.slice(0, -' tokens left'.length)} Tokens`,
          percent: null, remaining: true, description: '' };
      }
      const currency = balance.creditsCurrency(provider, window);
      const limit = numeric(window.limit);
      const used = numeric(window.used);
      const amount = balance.creditsAmount(provider, window);
      return {
        label: rawLabel ? resolvedWindowLabel : '账户余额',
        value: amount !== null && currency === 'CREDITS' ? `${money(amount, currency)} 积分` : money(amount, currency),
        percent: window.showMeter === false ? null : balance.creditsMeterPercent(provider, window, { respectDisplay: true }),
        remaining: true,
        ...(limit > 0 ? { detail: `${used === null ? '' : `已用 ${money(used, currency)} / `}总额 ${money(limit, currency)}` } : {}),
      };
    }
    if (window?.metric === 'spend' || (!window?.metric && window?.kind === 'billing' && window?.label === 'Usage credits')) {
      const curr = window?.currency || provider?.balance?.currency;
      const usedText = money(window?.used, curr);
      const limit = numeric(window?.limit);
      return {
        label: rawLabel ? resolvedWindowLabel : '已用金额',
        value: limit > 0 && numeric(window?.used) !== null ? `${usedText} / ${money(limit, curr)}` : usedText,
        percent: null,
      };
    }
    const used = numeric(window?.usedPercent);
    const remaining = numeric(window?.remainingPercent);
    const usedPercent = used ?? (remaining === null ? null : 100 - remaining);
    const remainingPercent = remaining ?? (used === null ? null : 100 - used);
    const shownPercent = showUsed ? usedPercent : remainingPercent;
    const wt = window ? windowText?.limitWindowText(provider, window, { showLimitUsed: showUsed, formatCompact: compact }) : null;
    const detail = wt?.detail || '';
    const overrideValue = shownPercent === null && wt?.value ? wt.value : null;
    return {
      label: resolvedWindowLabel,
      value: overrideValue || (shownPercent === null ? '暂无读数' : `${Math.round(shownPercent * 10) / 10}% ${showUsed ? '已用' : '剩余'}`),
      percent: shownPercent === null || window?.showMeter === false ? null : Math.max(0, Math.min(100, shownPercent)),
      remaining: !showUsed && shownPercent !== null,
      ...(detail ? { detail: provider?.provider === 'minimax' ? `${detail} 次` : detail } : {}),
    };
  }
  function limitWarning(input) {
    let remainingPercent = null;
    if (typeof input === 'number') {
      remainingPercent = Number.isFinite(input) ? input : null;
    } else if (input && typeof input === 'object') {
      const pct = numeric(input.percent);
      if (pct !== null) {
        remainingPercent = input.remaining === false ? 100 - pct : pct;
      }
    }
    if (remainingPercent === null || !Number.isFinite(remainingPercent)) return null;
    if (remainingPercent <= 0) return 'exhausted';
    if (remainingPercent < 20) return 'low';
    return null;
  }
  function limitWindows(provider) {
    let windows = provider.windows || [];
    if (provider.provider === 'antigravity' && windows.length > 0) {
      const candidates = windows.filter(window => window.kind === 'session' || window.kind === 'weekly');
      const parsed = candidates.map(antigravityGroupedWindow);
      if (parsed.length > 0 && parsed.every(Boolean)) {
        const groups = new Map();
        const others = [];
        for (const window of windows) {
          const meta = antigravityGroupedWindow(window);
          if (!meta) {
            others.push(window);
            continue;
          }
          const key = meta.group.toLowerCase();
          if (!groups.has(key)) groups.set(key, { session: [], weekly: [] });
          groups.get(key)[meta.kind].push(window);
        }
        const orderedKeys = [...groups.keys()].sort((a, b) => {
          const rankA = ANTIGRAVITY_GROUP_ORDER.indexOf(a);
          const rankB = ANTIGRAVITY_GROUP_ORDER.indexOf(b);
          const normA = rankA < 0 ? ANTIGRAVITY_GROUP_ORDER.length : rankA;
          const normB = rankB < 0 ? ANTIGRAVITY_GROUP_ORDER.length : rankB;
          return normA - normB;
        });
        windows = [
          ...orderedKeys.flatMap((key) => {
            const group = groups.get(key);
            const weeklyExhausted = group.weekly.some(window => (
              window.showMeter !== false && numeric(window.usedPercent) === 100
            ));
            const sessionWindows = weeklyExhausted
              ? group.session.map((window) => (
                window.showMeter === false
                  && typeof window.resetDescription === 'string'
                  && window.resetDescription.startsWith('You have hit your weekly limit, the 5-hour limit does not currently apply.')
                  ? { ...window, showMeter: true, remainingPercent: 0, usedPercent: 100, resetDescription: '' }
                  : window
              ))
              : group.session;
            return [...sessionWindows, ...group.weekly];
          }),
          ...others,
        ];
      } else {
        // Legacy flat model pools without a finite percentage are hidden; real 0% exhausted pools stay visible.
        windows = windows.filter(window => numeric(window?.remainingPercent) !== null || numeric(window?.usedPercent) !== null);
      }
    }
    // Older Hub snapshots can carry a wallet solely on the account. Display
    // the actual amount without inventing a quota denominator or history.
    if (numeric(provider.balance?.amount) === null || windows.some(window => balance.isCreditsWindow(window))) return windows;
    return [...windows, { kind: 'credits', metric: 'credits', label: '账户余额', remaining: numeric(provider.balance.amount),
      currency: provider.balance.currency, showMeter: false }];
  }
  function limitHasHistory(provider) {
    if (!provider || typeof provider !== 'object') return false;
    const hasValidReading = (val) => Boolean(val) && val !== '暂无读数' && !String(val).startsWith('—');
    for (const win of limitWindows(provider)) {
      const q = quota(provider, win);
      if (q.percent !== null || hasValidReading(q.value)) return true;
    }
    if (limitSpend(provider).length > 0) return true;
    if (limitBalanceDetails(provider).length > 0) return true;
    return provider.status === 'ok';
  }
  function daily(stats) {
    const byDate = new Map();
    for (const row of stats?.historyPreview?.daily || []) {
      if (!isCalendarDayKey(row?.date)) continue;
      byDate.set(row.date, row);
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  }
  function activityDays(stats) {
    const summary = stats?.historyPreview?.summary;
    const lifetime = numeric(summary?.activeDays);
    if (summary?.activeDaysComplete === true && lifetime !== null && lifetime >= 0) {
      return { count: Math.round(lifetime), complete: true };
    }
    const rows = daily(stats);
    if (!rows.length) return null;
    return { count: new Set(rows.filter(row => count(row.tokens) > 0).map(row => row.date)).size, complete: false };
  }
  function widgetHistory(stats, fetchedAt) {
    const empty = { recentDays: 0, sevenDayDays: 0, sevenDayTokens: null, peakDayTokens: null };
    if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return empty;
    const date = new Date(fetchedAt);
    if (!Number.isFinite(date.getTime())) return empty;
    // Hub day keys are local calendar dates. Use the phone's snapshot date,
    // and UTC arithmetic only to subtract calendar days without DST drift.
    const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const end = Date.parse(`${today}T00:00:00Z`);
    const days = new Map();
    for (const row of stats?.historyPreview?.daily || []) {
      if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
      const at = Date.parse(`${row.date}T00:00:00Z`);
      if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== row.date
        || at < end - 13 * 86400000 || at > end
        || typeof row.tokens !== 'number' || !Number.isFinite(row.tokens) || row.tokens < 0) continue;
      days.set(row.date, Math.max(days.get(row.date) ?? 0, row.tokens));
    }
    const recent = [...days.entries()];
    const week = recent.filter(([key]) => Date.parse(`${key}T00:00:00Z`) >= end - 6 * 86400000);
    return { recentDays: recent.length, sevenDayDays: week.length,
      sevenDayTokens: week.length ? week.reduce((sum, [, tokens]) => sum + tokens, 0) : null,
      peakDayTokens: recent.length ? Math.max(...recent.map(([, tokens]) => tokens)) : null };
  }
  function widgetTrend(stats, fetchedAt) {
    const dayNames = ['日', '一', '二', '三', '四', '五', '六'];
    const emptyBars = Array.from({ length: 7 }, (_, i) => ({
      dayLabel: i === 6 ? '今' : '—', recorded: false, heightPct: 0, tokens: null, isToday: i === 6,
    }));
    const empty = {
      recentDays: 0, sevenDayDays: 0, sevenDayTokens: null,
      peakDayTokens: null, sevenDayPeakTokens: null, sevenDayAvgTokens: null, bars: emptyBars,
    };
    if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return empty;
    const date = new Date(fetchedAt);
    if (!Number.isFinite(date.getTime())) return empty;
    const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const end = Date.parse(`${today}T00:00:00Z`);
    const days = new Map();
    for (const row of stats?.historyPreview?.daily || []) {
      if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
      const at = Date.parse(`${row.date}T00:00:00Z`);
      if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== row.date
        || at < end - 13 * 86400000 || at > end
        || typeof row.tokens !== 'number' || !Number.isFinite(row.tokens) || row.tokens < 0) continue;
      days.set(row.date, Math.max(days.get(row.date) ?? 0, row.tokens));
    }
    const recent = [...days.entries()];
    const week = recent.filter(([key]) => Date.parse(`${key}T00:00:00Z`) >= end - 6 * 86400000);
    const sevenDayTokens = week.length ? week.reduce((sum, [, tokens]) => sum + tokens, 0) : null;
    const peakDayTokens = recent.length ? Math.max(...recent.map(([, tokens]) => tokens)) : null;
    const sevenDayPeakTokens = week.length ? Math.max(...week.map(([, tokens]) => tokens)) : null;
    const sevenDayAvgTokens = week.length ? sevenDayTokens / week.length : null;
    const bars = [];
    for (let offset = 6; offset >= 0; offset--) {
      const slotMs = end - offset * 86400000;
      const slotDate = new Date(slotMs);
      const key = slotDate.toISOString().slice(0, 10);
      const isToday = offset === 0;
      const recorded = days.has(key);
      const tokens = recorded ? days.get(key) : null;
      const heightPct = recorded && tokens > 0 && sevenDayPeakTokens > 0
        ? Math.max(8, Math.min(100, Math.round((tokens / sevenDayPeakTokens) * 100)))
        : 0;
      bars.push({
        dayLabel: isToday ? '今' : dayNames[slotDate.getUTCDay()],
        recorded, heightPct, tokens, isToday,
      });
    }
    return {
      recentDays: recent.length, sevenDayDays: week.length,
      sevenDayTokens, peakDayTokens, sevenDayPeakTokens, sevenDayAvgTokens, bars,
    };
  }
  function components(period) {
    if (period?.capabilities?.tokenComponents !== true) return null;
    const total = count(period.totalTokens);
    const cached = count(period.cacheReadTokens);
    const cachePercent = total > 0 ? Math.min(100, (cached / total) * 100) : 0;
    return { cached, output: count(period.outputTokens), cachePercent: cachePercent.toFixed(1) };
  }
  function sessionCacheEfficiency(row) {
    const hit = count(row?.cacheReadTokens), miss = count(row?.inputTokens) + count(row?.cacheWriteTokens);
    if (hit + count(row?.cacheWriteTokens) <= 0 && row?.cacheReported !== true) return null;
    return hit + miss > 0 ? { hit, miss, percent: hit / (hit + miss) * 100 } : null;
  }
  function cacheEfficiency(period) {
    if (!period) return null;
    const total = count(period.totalTokens);
    const unknown = numeric(period.unclassifiedTokens);
    // Match upstream fixedPeriodRanges.tokenComponentBreakdown for normalized
    // periods. Old responses without a coverage marker only prove cache input
    // when they actually report cache traffic, like the session helper.
    if (unknown === null && period.capabilities?.tokenComponents !== true) return sessionCacheEfficiency(period);
    const classified = total - Math.min(total, count(unknown));
    const hit = Math.min(classified, count(period.cacheReadTokens));
    const output = Math.min(classified - hit, count(period.outputTokens));
    const miss = Math.max(0, classified - hit - output);
    return hit + miss > 0 ? { hit, miss, percent: hit / (hit + miss) * 100 } : null;
  }
  function cacheSessions(period) {
    return Object.entries(period?.sessions || {}).filter(([, row]) => row.sessionKind !== 'background-review')
      .flatMap(([key, row]) => {
        const reading = sessionCacheEfficiency(row);
        return reading ? [{ key, client: row.client, title: row.title || row.projectLabel || row.sessionId || key, ...reading }] : [];
      }).sort((a, b) => (b.hit + b.miss) - (a.hit + a.miss) || a.key.localeCompare(b.key));
  }
  const SUB_CUSTOM_ICON_PREFIX = 'data:image/png;base64,';
  const SUB_CUSTOM_ICON_PNG_HEADER = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABA';
  const SUB_MAX_CUSTOM_ICON_LENGTH = 24 * 1024;
  function safeSubscriptionColor(value) {
    const color = String(value || '').trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(color) ? color : '';
  }
  function safeSubscriptionIcon(value) {
    if (typeof value !== 'string') return '';
    if (value.length > SUB_MAX_CUSTOM_ICON_LENGTH
      || !value.startsWith(SUB_CUSTOM_ICON_PREFIX + SUB_CUSTOM_ICON_PNG_HEADER)) return '';
    const encoded = value.slice(SUB_CUSTOM_ICON_PREFIX.length);
    if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return '';
    try {
      const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
      const data = new DataView(bytes.buffer);
      let hasImageData = false;
      for (let offset = 33; offset + 12 <= bytes.length;) {
        const length = data.getUint32(offset);
        const type = data.getUint32(offset + 4);
        offset += length + 12;
        if (offset > bytes.length) return '';
        if (type === 0x49444154 && length > 0) hasImageData = true;
        if (type === 0x49454e44) return hasImageData && length === 0 && offset === bytes.length ? value : '';
      }
    } catch (_) {
      return '';
    }
    return '';
  }
  function normalizeSubscriptionPeriods(row) {
    if (!row || row.kind === 'topup' || !Array.isArray(row.periods)) return [];
    return row.periods
      .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
      .map((entry, idx) => ({
        id: String(entry.id || `per_${idx + 1}`).trim(),
        planName: String(entry.planName || '').trim(),
        amountMinor: numeric(entry.amountMinor),
        currency: String(entry.currency || row.currency || 'USD').trim().toUpperCase() || 'USD',
        interval: String(entry.interval || row.interval || 'month').trim().toLowerCase() || 'month',
        intervalCount: Math.max(1, Math.round(numeric(entry.intervalCount) ?? 1)),
        startDate: String(entry.startDate || '').trim(),
        endDate: String(entry.endDate || '').trim(),
        autoRenew: entry.autoRenew !== false,
        nextRenewalOverride: String(entry.nextRenewalOverride || '').trim(),
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }
  function subscriptionPresentation(row) {
    const providerId = String(row?.provider || '').trim().toLowerCase();
    const isCustom = providerId === 'custom';
    const customName = isCustom ? String(row?.customName || '').trim() : '';
    const customColor = isCustom ? safeSubscriptionColor(row?.customColor) : '';
    const customIcon = isCustom ? safeSubscriptionIcon(row?.customIcon) : '';
    const customIconMonochrome = Boolean(customIcon && row?.customIconMonochrome === true);
    const bindingMode = isCustom
      ? 'none'
      : String(row?.bindingMode || '').trim().toLowerCase() === 'none'
        ? 'none'
        : 'account';
    const customAccountName = bindingMode === 'none' ? String(row?.customAccountName || '').trim() : '';
    const accountLabel = bindingMode === 'none'
      ? (customAccountName || '未绑定账户')
      : (String(row?.binding?.accountEmail || row?.binding?.profileName || '').trim() || '未绑定账户');
    const periods = normalizeSubscriptionPeriods(row);
    const latest = periods.length > 0 ? periods[periods.length - 1] : null;
    const planName = (latest?.planName || String(row?.planName || '').trim());
    const currency = (latest?.currency || String(row?.currency || 'USD').trim().toUpperCase() || 'USD');
    const interval = (latest?.interval || String(row?.interval || 'month').trim().toLowerCase() || 'month');
    const intervalCount = latest ? latest.intervalCount : Math.max(1, Math.round(numeric(row?.intervalCount) ?? 1));
    const autoRenew = latest ? latest.autoRenew : row?.autoRenew !== false;
    const startDate = latest ? latest.startDate : String(row?.startDate || '').trim();
    const endDate = latest ? latest.endDate : String(row?.endDate || '').trim();
    const nextRenewalOverride = latest ? latest.nextRenewalOverride : String(row?.nextRenewalOverride || '').trim();
    const topUps = row?.kind === 'topup' && Array.isArray(row?.topUps)
      ? row.topUps
        .filter((entry) => entry && typeof entry === 'object')
        .map((entry, idx) => {
          const creditRaw = numeric(entry.creditAmountMinor);
          const creditAmountMinor = creditRaw !== null && creditRaw > 0 ? Math.round(creditRaw) : null;
          const creditCurrency = creditAmountMinor !== null
            ? String(entry.creditCurrency || '').trim().toUpperCase()
            : '';
          return {
            id: String(entry.id || `top_${idx + 1}`).trim(),
            date: String(entry.date || '').trim(),
            amountMinor: numeric(entry.amountMinor),
            creditAmountMinor,
            creditCurrency,
          };
        })
      : [];
    return {
      isCustom,
      customName,
      customColor,
      customIcon,
      customIconMonochrome,
      bindingMode,
      customAccountName,
      accountLabel,
      periods,
      planName,
      currency,
      interval,
      intervalCount,
      autoRenew,
      startDate,
      endDate,
      nextRenewalOverride,
      topUps,
    };
  }
  function subscriptionAmount(row) {
    if (!row || typeof row !== 'object') return null;
    if (row.kind === 'topup') {
      return (row.topUps || []).reduce((sum, entry) => sum + count(entry.amountMinor), 0) / 100;
    }
    const periods = normalizeSubscriptionPeriods(row);
    const latestMinor = periods.length > 0 ? periods[periods.length - 1].amountMinor : null;
    const minor = latestMinor !== null ? latestMinor : numeric(row.amountMinor);
    return minor === null ? null : minor / 100;
  }
  return { numeric, count, clientLabel, compact, money, escape, isDerivedPeriod, normalizePeriodTabOrder, resolveFixedRange, resolveAllTimeProjects, expired, select, breakdown, deviceBreakdown, sessions, sessionUsageDisplay, sessionListPresentation, sessionAgeShort, sessionAgeText, filterSessionTools, sessionToolSubtotal, filterSessionStatuses, deviceKind, sessionDevices, sessionDetail, sessionStatus, sessionReasoningEffort, sessionLatestModel, sessionModelLabel, sessionMainModelLabel, sessionCacheEfficiency, cacheEfficiency, cacheSessions, limitSelectionKey, limitAccount, soleAccountTitle, limitGroups, limitSpend, limitBalanceDetails, limitWindows, limitHasHistory, quota, limitWarning, quotaTrendBounds, daily, activityDays, widgetHistory, widgetTrend, components, subscriptionAmount, subscriptionPresentation };
});
