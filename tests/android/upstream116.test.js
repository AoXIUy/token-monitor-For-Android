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
global.TokenMonitorRecapModel = require('../../src/shared/recap/model.js');
global.TokenMonitorRecapFormations = require('../../src/shared/recap/formations.js');
global.TokenMonitorRecapEngine = require('../../src/shared/recap/engine.js');
global.TokenMonitorRecapStage = require('../../src/shared/recap/stage.js');
global.TokenMonitorRecapStory = require('../../src/shared/recap/story.js');
global.TokenMonitorRecapCard = require('../../src/shared/recap/card.js');
const MonitorModel = require('../../app/src/main/assets/model.js');

test('v0.116.0: docs/upstream-files.json pins v0.116.0, verifies SHA-256 across all 20 shared modules, and matches 4-place registration', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.116.0');
  assert.equal(meta.upstreamCommit, 'f47315fa8209b85610f029d57ecad182fd7ad028');

  const expectedCommits = {
    'src/shared/sessionGroups.js': 'aa8c4064f578b15a6076e6bd78b94d914daebc4b',
    'src/shared/recap/model.js': 'aa8c4064f578b15a6076e6bd78b94d914daebc4b',
  };
  for (const [filePath, expectedCommit] of Object.entries(expectedCommits)) {
    const entry = meta.files.find((item) => item.path === filePath);
    assert.equal(entry?.sourceCommit, expectedCommit, `unexpected sourceCommit for ${filePath}`);
  }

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

test('v0.116.0: cross-device T3 delegated subagents fold under their parent thread without double counting (#2385, #2391)', () => {
  const now = Date.parse('2026-12-30T10:05:00Z');
  const parentSession = {
    client: 'claude',
    sessionId: 'parent-run',
    t3ThreadId: 'thread-parent-1',
    title: 'Primary feature work',
    totalTokens: 2000,
    costUsd: 0.2,
    lastUsedAt: '2026-12-30T10:00:00Z',
    turnEnded: true,
    models: { 'claude-sonnet-4': 2000 },
  };
  const helperSubagent = {
    client: 'codex',
    sessionId: 'helper-run',
    t3ThreadId: 'thread-helper-1',
    t3ParentThreadId: 'thread-parent-1',
    title: 'Delegated helper check',
    totalTokens: 750,
    costUsd: 0.05,
    lastUsedAt: '2026-12-30T10:04:30Z',
    turnEnded: false,
    models: { 'gpt-5': 750 },
  };

  const combinedPeriod = {
    sessions: {
      'claude:parent-run': parentSession,
      'codex:helper-run': helperSubagent,
    },
  };
  const stats = {
    devices: [
      {
        deviceId: 'laptop',
        hostname: 'MacBook',
        deviceKind: 'laptop',
        updatedAt: '2026-12-30T10:04:50Z',
        periods: { today: { sessions: { 'claude:parent-run': parentSession } } },
      },
      {
        deviceId: 'build-box',
        hostname: 'Build Box',
        deviceKind: 'desktop',
        updatedAt: '2026-12-30T10:04:55Z',
        periods: { today: { sessions: { 'codex:helper-run': helperSubagent } } },
      },
    ],
    periods: { today: combinedPeriod },
  };

  // All-devices view folds the helper subagent under the delegating thread.
  const allRows = MonitorModel.sessions(combinedPeriod);
  assert.equal(allRows.length, 1);
  assert.equal(allRows[0].subagentCount, 1);
  assert.equal(allRows[0].totalTokens, 2750);
  assert.equal(allRows[0].costUsd, 0.25);
  assert.equal(allRows[0].groupRows.length, 2);
  assert.equal(allRows[0].groupRows[0].groupRole, 'main');
  assert.equal(allRows[0].groupRows[1].groupRole, 'subagent');
  assert.equal(allRows[0].groupRows[1].key, 'codex:helper-run');

  // Provenance includes both the starting device and the helping device.
  const devices = MonitorModel.sessionDevices(allRows[0], stats, 'today');
  assert.deepEqual(devices.map((d) => d.deviceId).sort(), ['build-box', 'laptop']);

  // Running status bubbles from the delegated helper to the family once.
  const status = MonitorModel.sessionStatus(allRows[0], {
    stats,
    period: 'today',
    now,
    fetchedAt: now - 1000,
    connected: true,
    foreground: true,
  });
  assert.equal(status.state, 'running');

  // Single-device view on the helping machine keeps the run standalone when its parent is absent.
  const helperOnly = MonitorModel.sessions(stats.devices[1].periods.today);
  assert.equal(helperOnly.length, 1);
  assert.equal(helperOnly[0].key, 'codex:helper-run');
  assert.equal(helperOnly[0].groupRows, undefined);

  // Detail navigation resolves parent <-> delegated child in all-devices view,
  // and cleanly leaves parentKey empty when inspecting only the helping device.
  const parentDetail = MonitorModel.sessionDetail(stats, 'claude:parent-run', { period: 'today', now });
  assert.ok(parentDetail);
  assert.deepEqual(parentDetail.children.map((c) => c.key), ['codex:helper-run']);

  const childDetail = MonitorModel.sessionDetail(stats, 'codex:helper-run', { period: 'today', now });
  assert.ok(childDetail);
  assert.equal(childDetail.parentKey, 'claude:parent-run');

  const helperDeviceDetail = MonitorModel.sessionDetail(stats, 'codex:helper-run', {
    period: 'today',
    deviceId: 'build-box',
    now,
  });
  assert.ok(helperDeviceDetail);
  assert.equal(helperDeviceDetail.parentKey, '');
  assert.equal(helperDeviceDetail.row.t3ParentThreadId, 'thread-parent-1');
});

test('v0.116.0: local parentSessionId takes precedence over t3ParentThreadId and self-links are ignored', () => {
  const period = {
    sessions: {
      'claude:local-parent': {
        client: 'claude',
        sessionId: 'local-parent',
        t3ThreadId: 'thread-local',
        totalTokens: 500,
        costUsd: 0.05,
        lastUsedAt: '2026-12-30T10:00:00Z',
      },
      'claude:remote-parent': {
        client: 'claude',
        sessionId: 'remote-parent',
        t3ThreadId: 'thread-remote',
        totalTokens: 600,
        costUsd: 0.06,
        lastUsedAt: '2026-12-30T10:01:00Z',
      },
      'codex:child-both': {
        client: 'codex',
        sessionId: 'child-both',
        parentClient: 'claude',
        parentSessionId: 'local-parent',
        t3ThreadId: 'thread-child',
        t3ParentThreadId: 'thread-remote',
        totalTokens: 200,
        costUsd: 0.02,
        lastUsedAt: '2026-12-30T10:02:00Z',
      },
      'codex:self-link': {
        client: 'codex',
        sessionId: 'self-link',
        parentSessionId: 'self-link',
        t3ThreadId: 'thread-self',
        t3ParentThreadId: 'thread-self',
        totalTokens: 100,
        costUsd: 0.01,
        lastUsedAt: '2026-12-30T10:03:00Z',
      },
    },
  };

  const rows = MonitorModel.sessions(period);
  assert.equal(rows.length, 3);
  const localGroup = rows.find((r) => (r.detailKey || r.key) === 'claude:local-parent');
  const remoteRow = rows.find((r) => (r.detailKey || r.key) === 'claude:remote-parent');
  const selfRow = rows.find((r) => (r.detailKey || r.key) === 'codex:self-link');
  assert.equal(localGroup?.subagentCount, 1);
  assert.equal(localGroup?.totalTokens, 700);
  assert.equal(remoteRow?.groupRows, undefined);
  assert.equal(selfRow?.groupRows, undefined);

  const stats = {
    devices: [{ deviceId: 'dev-1', hostname: 'Dev 1', updatedAt: '2026-12-30T10:04:00Z', periods: { today: period } }],
    periods: { today: period },
  };
  const remoteDetail = MonitorModel.sessionDetail(stats, 'claude:remote-parent', { period: 'today', now: Date.parse('2026-12-30T10:04:00Z') });
  assert.deepEqual(remoteDetail.children, []);
  const childDetail = MonitorModel.sessionDetail(stats, 'codex:child-both', { period: 'today', now: Date.parse('2026-12-30T10:04:00Z') });
  assert.equal(childDetail.parentKey, 'claude:local-parent');
});

test('v0.116.0: mergeSessionRow preserves t3ParentThreadId across daily fixed-range slices and drops stale parent on thread change', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const stats = {
    devices: [
      {
        deviceId: 'dev-a',
        hostname: 'Host A',
        updatedAt: '2026-12-30T11:55:00Z',
        periodWindows: { today: { key: '2026-12-30', timeZone: 'UTC', endsAt: '2026-12-31T00:00:00Z' } },
      },
      {
        deviceId: 'dev-b',
        hostname: 'Host B',
        updatedAt: '2026-12-30T11:55:00Z',
        periodWindows: { today: { key: '2026-12-30', timeZone: 'UTC', endsAt: '2026-12-31T00:00:00Z' } },
      },
    ],
    fixedRangeRevisions: { 'dev-a': 'r1', 'dev-b': 'r2' },
    periods: {},
  };

  const resolved = MonitorModel.resolveFixedRange(stats, 'last7', {
    loading: false,
    scanned: {
      'dev-a': {
        revision: 'r1',
        start: '2026-12-24',
        end: '2026-12-30',
        period: {
          totalTokens: 1000,
          costUsd: 0.1,
          sessions: {
            'claude:main-1': {
              client: 'claude',
              sessionId: 'main-1',
              t3ThreadId: 'thread-main',
              totalTokens: 1000,
              costUsd: 0.1,
              lastUsedAt: '2026-12-29T10:00:00Z',
            },
          },
        },
      },
      'dev-b': {
        revision: 'r2',
        start: '2026-12-24',
        end: '2026-12-30',
        period: {
          totalTokens: 500,
          costUsd: 0.05,
          sessions: {
            'codex:sub-1': {
              client: 'codex',
              sessionId: 'sub-1',
              t3ThreadId: 'thread-sub',
              t3ParentThreadId: 'thread-main',
              totalTokens: 500,
              costUsd: 0.05,
              lastUsedAt: '2026-12-29T10:05:00Z',
            },
          },
        },
      },
    },
    deviceHistories: [],
  }, now);

  assert.equal(resolved.status, 'ready');
  const fleetSessions = MonitorModel.sessions(resolved.projectedStats.periods.last7);
  assert.equal(fleetSessions.length, 1);
  assert.equal(fleetSessions[0].subagentCount, 1);
  assert.equal(fleetSessions[0].totalTokens, 1500);
});

test('v0.116.0: TokenMonitorRecapModel.weighSessions excludes t3ParentThreadId subagents from session count while keeping tokens (#2385)', () => {
  const stats = {
    localDeviceId: 'dev-a',
    periods: {
      allTime: {
        sessions: {
          'claude:root': {
            client: 'claude',
            sessionId: 'root',
            t3ThreadId: 'thread-root',
            totalTokens: 1200,
            sourceDevice: { deviceId: 'dev-a' },
          },
          'codex:local-sub': {
            client: 'codex',
            sessionId: 'local-sub',
            parentSessionId: 'root',
            totalTokens: 300,
            sourceDevice: { deviceId: 'dev-a' },
          },
          'codex:remote-sub': {
            client: 'codex',
            sessionId: 'remote-sub',
            t3ThreadId: 'thread-remote-sub',
            t3ParentThreadId: 'thread-root',
            totalTokens: 450,
            sourceDevice: { deviceId: 'dev-b' },
          },
        },
      },
    },
  };

  assert.deepEqual(global.TokenMonitorRecapModel.weighSessions(stats, 'all'), [1, 1950]);
  assert.deepEqual(global.TokenMonitorRecapModel.weighSessions(stats, 'dev-b'), [0, 450]);
});

test('v0.116.0: adaptive folded-sigma launcher icon resources are present (#2345)', () => {
  const launcher = fs.readFileSync(path.join(ROOT, 'app/src/main/res/drawable/ic_launcher.xml'), 'utf8');
  const bg = fs.readFileSync(path.join(ROOT, 'app/src/main/res/drawable/ic_launcher_background.xml'), 'utf8');
  const fg = fs.readFileSync(path.join(ROOT, 'app/src/main/res/drawable/ic_launcher_foreground.xml'), 'utf8');
  const mono = fs.readFileSync(path.join(ROOT, 'app/src/main/res/drawable/ic_launcher_monochrome.xml'), 'utf8');
  assert.match(launcher, /<adaptive-icon\b/);
  assert.match(launcher, /@drawable\/ic_launcher_background/);
  assert.match(launcher, /@drawable\/ic_launcher_foreground/);
  assert.match(launcher, /@drawable\/ic_launcher_monochrome/);
  assert.match(bg, /#FF1DC2FF/);
  assert.match(fg, /M310,202H735/);
  assert.match(mono, /M310,202H735/);
});
