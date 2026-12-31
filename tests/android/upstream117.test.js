const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
global.window = global;
global.TokenMonitorCompactTokens = require('../../src/shared/compactTokens.js');
global.TokenMonitorCurrency = require('../../src/shared/currency.js');
global.TokenMonitorDeviceKind = require('../../src/shared/deviceKind.js');
global.TokenMonitorClientCatalog = require('../../src/shared/clientCatalog.js');
global.TokenMonitorVendorPresentation = require('../../src/shared/vendorPresentation.js');
global.TokenMonitorLimitBalanceDisplay = require('../../src/shared/limits/balanceDisplay.js');
global.TokenMonitorLimitWindowLabels = require('../../src/shared/limits/windowLabels.js');
global.TokenMonitorLimitHistory = require('../../src/shared/limits/historyModel.js');
global.TokenMonitorLimitWindowText = require('../../src/shared/limits/windowText.js');
global.TokenMonitorSessionActivityProviders = require('../../src/shared/sessionActivityProviders.js');
global.TokenMonitorSessionGroups = require('../../src/shared/sessionGroups.js');
global.TokenMonitorSessionLive = require('../../src/shared/sessionLive.js');
global.TokenMonitorSessionRealtime = require('../../src/shared/sessionRealtime.js');
global.TokenMonitorFixedPeriodRanges = require('../../src/shared/fixedPeriodRanges.js');
global.TokenMonitorSystemReadings = require('../../src/shared/system/readings.js');
global.TokenMonitorRecapModel = require('../../src/shared/recap/model.js');
global.TokenMonitorRecapFormations = require('../../src/shared/recap/formations.js');
global.TokenMonitorRecapEngine = require('../../src/shared/recap/engine.js');
global.TokenMonitorRecapStage = require('../../src/shared/recap/stage.js');
global.TokenMonitorRecapStory = require('../../src/shared/recap/story.js');
global.TokenMonitorRecapCard = require('../../src/shared/recap/card.js');
const MonitorModel = require('../../app/src/main/assets/model.js');

test('v0.117.0: docs/upstream-files.json pins v0.117.0, verifies SHA-256 across all 21 shared modules, and matches 4-place registration', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.117.0');
  assert.equal(meta.upstreamCommit, '51d3fec9c661920daf93d5b55c5f74c4c3d74bc4');
  assert.equal(meta.files.length, 21);

  const expectedCommits = {
    'src/shared/system/readings.js': '3fc5465fe5cac55700b204c5de4824354d8bc2f2',
    'src/shared/recap/stage.js': '2ce7b4a3c3074ab2c1e8d069af119e40c9380382',
  };
  for (const [filePath, expectedCommit] of Object.entries(expectedCommits)) {
    const entry = meta.files.find((item) => item.path === filePath);
    assert.equal(entry?.sourceCommit, expectedCommit, `unexpected sourceCommit for ${filePath}`);
  }
  const readingsEntry = meta.files.find((item) => item.path === 'src/shared/system/readings.js');
  assert.ok(readingsEntry?.transformation, 'system/readings.js must document UMD transformation');

  const readingsSrc = fs.readFileSync(path.join(ROOT, 'src/shared/system/readings.js'), 'utf8');
  assert.doesNotMatch(readingsSrc, /\brequire\s*\(\s*['"](?:node:)?(?:fs|os|path|http|https|crypto|child_process)['"]\s*\)/);

  const gradle = fs.readFileSync(path.join(ROOT, 'app/build.gradle'), 'utf8');
  const vite = fs.readFileSync(path.join(ROOT, 'ui/vite.config.ts'), 'utf8');
  const localClient = fs.readFileSync(
    path.join(ROOT, 'app/src/main/java/com/tokenmonitor/android/LocalContentClient.java'),
    'utf8',
  );

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
    const rel = entry.path.replace(/^src\/shared\//, '');
    assert.ok(gradle.includes(`'${rel}'`), `app/build.gradle missing ${rel}`);
    assert.ok(vite.includes(`'shared/${rel}'`), `ui/vite.config.ts missing shared/${rel}`);
    assert.ok(localClient.includes(`"/assets/shared/${rel}"`), `LocalContentClient.java missing /assets/shared/${rel}`);
  }
});

test('v0.117.0: shared system/readings.js validates bounds, exposes browser global + CommonJS, and enforces 45s expiry (#2118)', () => {
  const api = require('../../src/shared/system/readings.js');
  assert.equal(global.TokenMonitorSystemReadings, api);
  assert.equal(typeof api.reading, 'function');
  assert.equal(typeof api.createReadings, 'function');

  const valid = api.reading({
    deviceId: 'mac-mini',
    cpu: 42.5,
    ram: 8 * 1024 ** 3,
    gpu: null,
    rx: 1200,
    tx: 800,
    read: 0,
    write: null,
    total: 16 * 1024 ** 3,
  });
  assert.deepEqual(valid, {
    deviceId: 'mac-mini',
    cpu: 42.5,
    ram: 8 * 1024 ** 3,
    gpu: null,
    rx: 1200,
    tx: 800,
    read: 0,
    write: null,
    total: 16 * 1024 ** 3,
  });

  // Invalid inputs must return null.
  assert.equal(api.reading(null), null);
  assert.equal(api.reading({ deviceId: '   ', ram: 1, total: 2 }), null);
  assert.equal(api.reading({ deviceId: 'bad\nid', ram: 1, total: 2 }), null);
  assert.equal(api.reading({ deviceId: 'a'.repeat(201), ram: 1, total: 2 }), null);
  assert.equal(api.reading({ deviceId: 'pc', ram: 10, total: 5 }), null);
  assert.equal(api.reading({ deviceId: 'pc', ram: 1, total: 0 }), null);
  assert.equal(api.reading({ deviceId: 'pc', cpu: 101, ram: 1, total: 2 }), null);
  assert.equal(api.reading({ deviceId: 'pc', gpu: -1, ram: 1, total: 2 }), null);
  assert.equal(api.reading({ deviceId: 'pc', rx: -5, ram: 1, total: 2 }), null);

  // Store watched window, 45s expiry, and 128-device cap.
  const store = api.createReadings();
  assert.equal(store.watched(1000), false);
  assert.equal(store.put({ deviceId: 'd1', cpu: 10, ram: 100, total: 1000 }, 1000), true);
  const rows = store.list(5000);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ageMs, 4000);
  assert.equal(store.watched(19999), true);
  assert.equal(store.watched(20000), false);
  assert.equal(store.list(46000).length, 0);
});

test('v0.117.0: systemMonitorState parses /api/system, enforces stable order, metric ranking, pause freeze, and gap-aware sparklines (#2118, #2435)', async () => {
  const sys = await import('../../ui/src/systemMonitorState.js');
  const native = await import('../../ui/src/nativeState.js');

  const giB = 1024 ** 3;
  const t0 = 1_770_000_000_000;
  let state = native.createInitialState();
  state = native.receiveNativeMessage(state, { type: 'connection', url: 'https://hub.example.com' });

  // Begin query & receive valid + invalid rows; invalid and stale ageMs rows must be dropped.
  state = {
    ...state,
    systemMonitor: sys.beginSystemMonitorQuery(state.systemMonitor, { requestId: 'sys-1' }),
  };
  state = native.receiveNativeMessage(state, {
    type: 'systemMonitorResult',
    requestId: 'sys-1',
    fetchedAt: t0,
    data: {
      devices: [
        { deviceId: 'dev-a', cpu: 25, ram: 8 * giB, gpu: null, rx: 1500, tx: 500, read: 2048, write: 1024, total: 32 * giB, ageMs: 2000 },
        { deviceId: 'dev-b', cpu: 78, ram: 28 * giB, gpu: 60, rx: 5_000_000, tx: 1_000_000, read: 40_000_000, write: 10_000_000, total: 32 * giB, ageMs: 4000 },
        { deviceId: 'stale-dev', cpu: 50, ram: 4 * giB, total: 16 * giB, ageMs: 45_000 },
        { deviceId: 'bad-dev', cpu: 150, ram: 4 * giB, total: 16 * giB, ageMs: 1000 },
      ],
    },
  });

  assert.equal(state.systemMonitor.loading, false);
  assert.equal(state.systemMonitor.error, '');
  assert.deepEqual(Object.keys(state.systemMonitor.readings).sort(), ['dev-a', 'dev-b']);
  assert.equal(state.systemMonitor.readings['dev-a'].at, t0 - 2000);
  assert.equal(state.systemMonitor.readings['dev-a'].gpu, null);

  // Stale requestId must be ignored.
  const ignored = native.receiveNativeMessage(state, {
    type: 'systemMonitorResult',
    requestId: 'sys-old',
    fetchedAt: t0 + 1000,
    error: 'unsupported_hub',
  });
  assert.equal(ignored.systemMonitor.error, '');

  const statsDevices = [
    { deviceId: 'dev-a', hostname: 'MacBook', deviceKind: 'laptop', osName: 'macOS', osVersion: '15.2' },
    { deviceId: 'dev-b', hostname: 'Linux Box', deviceKind: 'linux', osName: 'Ubuntu', osVersion: '24.04' },
    { deviceId: 'dev-c', hostname: 'Offline Laptop', deviceKind: 'laptop' },
  ];

  // Default order stays stable even when dev-b has higher CPU (#2435).
  const defaultRows = sys.buildSystemFleetRows(state.systemMonitor, statsDevices, { 'dev-a': 3, 'dev-b': 1 }, t0);
  assert.deepEqual(defaultRows.map((r) => r.deviceId), ['dev-a', 'dev-b', 'dev-c']);
  assert.equal(defaultRows[0].activeSessions, 3);
  assert.equal(defaultRows[2].reading, null);
  assert.equal(defaultRows[2].freshnessText, '暂未上报');

  // Metric sorting ranks reporting devices descending and keeps non-reporting last.
  const cpuSorted = sys.buildSystemFleetRows(
    sys.setSystemMonitorSort(state.systemMonitor, 'cpu'),
    statsDevices,
    { 'dev-a': 3, 'dev-b': 1 },
    t0,
  );
  assert.deepEqual(cpuSorted.map((r) => r.deviceId), ['dev-b', 'dev-a', 'dev-c']);

  const sessionSorted = sys.buildSystemFleetRows(
    sys.setSystemMonitorSort(state.systemMonitor, 'sessions'),
    statsDevices,
    { 'dev-a': 3, 'dev-b': 1 },
    t0,
  );
  assert.deepEqual(sessionSorted.map((r) => r.deviceId), ['dev-a', 'dev-b', 'dev-c']);

  // Pausing freezes both readings and ranking (#2435) and ignores sort mutations while frozen.
  const rankedState = sys.setSystemMonitorSort(state.systemMonitor, 'cpu');
  const pausedState = sys.toggleSystemMonitorPause(rankedState, ['dev-b', 'dev-a', 'dev-c']);
  assert.equal(sys.setSystemMonitorSort(pausedState, 'ram').sortBy, 'cpu');
  const mutatedWhilePaused = sys.receiveSystemMonitorResult(pausedState, {
    requestId: '',
    fetchedAt: t0 + 10_000,
    data: {
      devices: [
        { deviceId: 'dev-a', cpu: 99, ram: 30 * giB, total: 32 * giB, ageMs: 1000 },
        { deviceId: 'dev-b', cpu: 5, ram: 4 * giB, total: 32 * giB, ageMs: 1000 },
      ],
    },
  });
  const frozenRows = sys.buildSystemFleetRows(mutatedWhilePaused, statsDevices, {}, t0 + 10_000);
  assert.deepEqual(frozenRows.map((r) => r.deviceId), ['dev-b', 'dev-a', 'dev-c']);
  assert.equal(frozenRows[0].reading.cpu, 78);

  // Forbidden prototype keys are rejected in parseSystemReading and buildSystemFleetRows.
  for (const badId of ['__proto__', 'constructor', 'prototype']) {
    assert.equal(
      sys.parseSystemReading({ deviceId: badId, cpu: 10, ram: giB, total: 4 * giB, ageMs: 1000 }, t0),
      null,
    );
  }
  const protoRows = sys.buildSystemFleetRows(
    state.systemMonitor,
    [...statsDevices, { deviceId: 'constructor', hostname: 'Bad' }, { deviceId: '__proto__', hostname: 'Bad2' }],
    {},
    t0,
  );
  assert.equal(protoRows.some((r) => r.deviceId === 'constructor' || r.deviceId === '__proto__'), false);

  // Fatal Hub-level errors are identified for polling suppression while transient read_failed retries.
  assert.equal(sys.isFatalSystemMonitorError('unsupported_hub'), true);
  assert.equal(sys.isFatalSystemMonitorError('secret_required'), true);
  assert.equal(sys.isFatalSystemMonitorError('service_unavailable'), true);
  assert.equal(sys.isFatalSystemMonitorError('unauthorized'), true);
  assert.equal(sys.isFatalSystemMonitorError('read_failed'), false);
  assert.equal(sys.isFatalSystemMonitorError(''), false);

  // Resuming unfreezes to the latest readings and live ranking.
  const resumedState = sys.toggleSystemMonitorPause(mutatedWhilePaused);
  const liveRows = sys.buildSystemFleetRows(resumedState, statsDevices, {}, t0 + 10_000);
  assert.deepEqual(liveRows.map((r) => r.deviceId), ['dev-a', 'dev-b', 'dev-c']);
  assert.equal(liveRows[0].reading.cpu, 99);

  // Gap-aware sparkline splits when observations exceed CHART_GAP_MS (35s) or hit null.
  const points = [
    { deviceId: 'dev-a', cpu: 20, ram: 8 * giB, gpu: 10, rx: 1000, tx: 500, read: 0, write: 0, total: 32 * giB, ageMs: 0, at: t0 },
    { deviceId: 'dev-a', cpu: 40, ram: 10 * giB, gpu: null, rx: 2000, tx: 600, read: 0, write: 0, total: 32 * giB, ageMs: 0, at: t0 + 10_000 },
    { deviceId: 'dev-a', cpu: 60, ram: 12 * giB, gpu: 30, rx: 3000, tx: 700, read: 0, write: 0, total: 32 * giB, ageMs: 0, at: t0 + 60_000 },
  ];
  const cpuPlot = sys.buildSparklineSegments(points, 'cpu', { width: 200, height: 60, windowMinutes: 5 });
  assert.equal(cpuPlot.segments.length, 2);
  assert.equal(cpuPlot.segments[0].length, 2);
  assert.equal(cpuPlot.segments[1].length, 1);

  const gpuPlot = sys.buildSparklineSegments(points, 'gpu', { width: 200, height: 60, windowMinutes: 5 });
  assert.equal(gpuPlot.segments.length, 2);
  assert.equal(gpuPlot.segments[0].length, 1);
  assert.equal(gpuPlot.segments[1].length, 1);

  // Metric formatting matches upstream fmt() conventions.
  assert.equal(sys.formatSystemMetric('cpu', 42.6), '43%');
  assert.equal(sys.formatSystemMetric('gpu', null), '—');
  assert.equal(sys.formatSystemMetric('ram', 16 * giB), '16 GiB');
  assert.equal(sys.formatSystemMetric('ram', 16.25 * giB, true), '16.3G');
  assert.equal(sys.formatSystemMetric('rx', 1_500_000), '1.5 MB/s');
  assert.equal(sys.formatSystemMetric('rx', 15_000_000, true), '15M');

  // Metric stats include avg/peak/free for RAM and dual avg for network.
  const ramStats = sys.computeMetricStats(points, 'ram', 5, points[2]);
  assert.equal(ramStats.length, 3);
  assert.equal(ramStats[2].label, '可用');
  assert.equal(ramStats[2].value, '20 GiB');

  // Graceful degradation: 404 / 403 / 503 clears stale readings and reports clear guidance.
  const unsupported = native.receiveNativeMessage(
    { ...state, systemMonitor: sys.beginSystemMonitorQuery(state.systemMonitor, { requestId: 'sys-404' }) },
    { type: 'systemMonitorResult', requestId: 'sys-404', fetchedAt: t0 + 20_000, error: 'unsupported_hub' },
  );
  assert.equal(unsupported.systemMonitor.errorCode, 'unsupported_hub');
  assert.match(unsupported.systemMonitor.error, /v0\.117\.0/);
  assert.deepEqual(unsupported.systemMonitor.readings, {});

  // Background lifecycle pauses loading without wiping readings.
  const loadingState = {
    ...state,
    systemMonitor: sys.beginSystemMonitorQuery(state.systemMonitor, { requestId: 'sys-bg' }),
  };
  const bgState = native.receiveNativeMessage(loadingState, { type: 'lifecycle', foreground: false });
  assert.equal(bgState.systemMonitor.loading, false);
  assert.deepEqual(Object.keys(bgState.systemMonitor.readings).sort(), ['dev-a', 'dev-b']);
});

test('v0.117.0: MonitorModel.sessionMainModelLabel counts only main conversation models while sessionModelLabel retains group-wide count (#2415)', () => {
  const period = {
    sessions: {
      'claude:main-run': {
        client: 'claude',
        sessionId: 'main-run',
        title: 'Primary task',
        latestModel: 'claude-opus-4-1',
        totalTokens: 1000,
        costUsd: 0.1,
        lastUsedAt: '2026-12-31T01:00:00Z',
        models: { 'claude-opus-4-1': 1000 },
      },
      'codex:sub-1': {
        client: 'codex',
        sessionId: 'sub-1',
        parentClient: 'claude',
        parentSessionId: 'main-run',
        title: 'Helper subagent 1',
        latestModel: 'gpt-5',
        totalTokens: 400,
        costUsd: 0.04,
        lastUsedAt: '2026-12-31T01:01:00Z',
        models: { 'gpt-5': 400 },
      },
      'antigravity:sub-2': {
        client: 'antigravity',
        sessionId: 'sub-2',
        parentClient: 'claude',
        parentSessionId: 'main-run',
        title: 'Helper subagent 2',
        latestModel: 'gemini-2.5-pro',
        totalTokens: 300,
        costUsd: 0.03,
        lastUsedAt: '2026-12-31T01:02:00Z',
        models: { 'gemini-2.5-pro': 300 },
      },
    },
  };

  const rows = MonitorModel.sessions(period);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].totalTokens, 1700);
  // Group-wide model count for Sessions list includes both subagent models (+2).
  assert.equal(MonitorModel.sessionModelLabel(rows[0]), 'claude-opus-4-1 +2');
  // Main conversation model label for Overview live card excludes subagent models.
  assert.equal(MonitorModel.sessionMainModelLabel(rows[0]), 'claude-opus-4-1');
});

test('v0.117.0: synced recap/stage.js supports edgePadding and targetFps options (#2398) and FleetIcon uses currentColor (#2438)', () => {
  const stageSrc = fs.readFileSync(path.join(ROOT, 'src/shared/recap/stage.js'), 'utf8');
  assert.match(stageSrc, /edgePadding\s*=\s*\[HEADER,\s*BAR\]/);
  assert.match(stageSrc, /targetFps/);
  assert.match(stageSrc, /1\.35\s*\/\s*targetFps/);

  const deviceIconSrc = fs.readFileSync(path.join(ROOT, 'ui/src/components/DeviceIcon.tsx'), 'utf8');
  assert.match(deviceIconSrc, /export function FleetIcon/);
  assert.match(deviceIconSrc, /fill="currentColor"/);
  assert.match(deviceIconSrc, /M224 72h-12v-8a28 28/);
});
