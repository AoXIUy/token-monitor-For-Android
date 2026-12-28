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

test('v0.115.0: docs/upstream-files.json pins v0.115.0, verifies SHA-256 across all 20 shared modules, and matches 4-place registration', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.115.0');
  assert.equal(meta.upstreamCommit, '1544f4b311ba9b39c7d5f9ad854a8037cfa73289');

  const expectedCommits = {
    'src/shared/compactTokens.js': 'e53bc1968f237ff6517c24fa010cba4593d5c200',
    'src/shared/limits/balanceDisplay.js': '19786492d2c4702ff21a4b007f3c70d781ce1141',
    'src/shared/recap/model.js': '567912d80cfafa63c7aa29b9caa5b8eb109f119d',
    'src/shared/recap/formations.js': '567912d80cfafa63c7aa29b9caa5b8eb109f119d',
    'src/shared/recap/engine.js': '7c71bc335e51be324f3a368f514cde51def20ece',
    'src/shared/recap/stage.js': '567912d80cfafa63c7aa29b9caa5b8eb109f119d',
    'src/shared/recap/card.js': '567912d80cfafa63c7aa29b9caa5b8eb109f119d',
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

test('v0.115.0: compactTokens formats trillion counts across Western and CJK locales', () => {
  const { formatCompactTokens } = global.TokenMonitorCompactTokens;
  assert.equal(formatCompactTokens(1_500_000_000_000, 'western', 'en'), '1.5T');
  assert.equal(formatCompactTokens(1_250_000_000_000, 'western', 'en', { style: 'tray' }), '1.25T');
  assert.equal(formatCompactTokens(1_500_000_000_000, 'localized', 'zh-CN'), '1.5万亿');
  assert.equal(formatCompactTokens(1_500_000_000_000, 'localized', 'zh-TW'), '1.5兆');
  assert.equal(formatCompactTokens(1_500_000_000_000, 'localized', 'ja'), '1.5兆');
  assert.equal(formatCompactTokens(1_500_000_000_000, 'localized', 'ko'), '1.5조');
});

test('v0.115.0: OpenAI API Credits and plugin credits windows honor creditsDisplay percent vs balance (#2339)', () => {
  const provider = {
    provider: 'openai-api',
    status: 'ok',
    balance: { currency: 'USD', amount: 25, monthSpend: 0 },
  };
  const percentWindow = {
    kind: 'credits',
    metric: 'credits',
    label: 'OpenAI API Credits',
    remaining: 25,
    limit: 100,
    currency: 'USD',
    creditsDisplay: 'percent',
  };
  const qPercent = MonitorModel.quota(provider, percentWindow);
  assert.equal(qPercent.percent, 25);
  assert.equal(qPercent.remaining, true);
  assert.equal(qPercent.value, '$25.00');

  const balanceOnlyWindow = { ...percentWindow, creditsDisplay: 'balance' };
  const qBalance = MonitorModel.quota(provider, balanceOnlyWindow);
  assert.equal(qBalance.percent, null);
  assert.equal(qBalance.value, '$25.00');

  const outOfRangePercent = { ...percentWindow, remaining: 120, limit: 100 };
  assert.equal(MonitorModel.quota(provider, outOfRangePercent).percent, null);

  // Without creditsDisplay, existing inferred balance meter remains intact.
  const legacyWindow = { kind: 'credits', metric: 'credits', remaining: 25, currency: 'USD' };
  assert.equal(MonitorModel.quota({ ...provider, balance: { currency: 'USD', amount: 25, monthSpend: 75 } }, legacyWindow).percent, 25);
});

test('v0.115.0: resolveFixedRange isolates healthy scanned and History-backed devices when a synced peer is unready (#2305)', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const stats = {
    devices: [
      {
        deviceId: 'scan-pc',
        hostname: 'Scan PC',
        updatedAt: '2026-12-28T11:55:00Z',
        periodWindows: { today: { key: '2026-12-28', timeZone: 'UTC', endsAt: '2026-12-29T00:00:00Z' } },
      },
      {
        deviceId: 'hist-pc',
        hostname: 'History PC',
        updatedAt: '2026-12-28T11:50:00Z',
        periodWindows: { today: { key: '2026-12-28', timeZone: 'UTC', endsAt: '2026-12-29T00:00:00Z' } },
      },
      {
        deviceId: 'unready-pc',
        hostname: 'Unready PC',
        updatedAt: '2026-12-28T11:45:00Z',
        periodWindows: { today: { key: '2026-12-28', timeZone: 'UTC', endsAt: '2026-12-29T00:00:00Z' } },
      },
    ],
    fixedRangeRevisions: { 'scan-pc': 'rev-scan-1' },
    periods: {},
  };

  // Case 1: mixed scanned + History-ready + unready peer
  const mixedRes = MonitorModel.resolveFixedRange(stats, 'yesterday', {
    loading: false,
    scanned: {
      'scan-pc': {
        revision: 'rev-scan-1',
        start: '2026-12-27',
        end: '2026-12-27',
        period: {
          totalTokens: 3000,
          costUsd: 1.5,
          clients: { codex: 3000 },
          sessions: {
            'codex:s1': { client: 'codex', sessionId: 's1', title: 'Scanned task', totalTokens: 3000, costUsd: 1.5, lastUsedAt: '2026-12-27T18:00:00Z' },
          },
        },
      },
    },
    deviceHistories: [
      {
        deviceId: 'hist-pc',
        updatedAt: '2026-12-28T11:50:00Z',
        historyAvailable: true,
        history: {
          daily: [
            { date: '2026-12-27', tokens: 900, cost: 0.45, clients: { claude: 900 } },
            { date: '2026-12-28', tokens: 100, cost: 0.05, clients: { claude: 100 } },
          ],
        },
      },
      {
        deviceId: 'unready-pc',
        updatedAt: '2026-12-28T11:45:00Z',
        historyAvailable: false,
        history: null,
      },
    ],
  }, now);

  assert.equal(mixedRes.status, 'partial');
  assert.equal(mixedRes.detailsAvailable, false);
  // Fleet total must stay null (never leak a partial subtotal across an unready peer).
  assert.equal(mixedRes.projectedStats.periods.yesterday, null);
  assert.equal(MonitorModel.select(mixedRes.projectedStats, '', 'yesterday', now).period, null);

  // Scanned healthy device retains exact totals and session details.
  assert.equal(mixedRes.deviceDetailsAvailable['scan-pc'], true);
  const scanSel = MonitorModel.select(mixedRes.projectedStats, 'scan-pc', 'yesterday', now);
  assert.equal(scanSel.period.totalTokens, 3000);
  assert.equal(MonitorModel.sessions(scanSel.period).length, 1);

  // History-backed healthy device is ALSO isolated and retains its own History totals!
  assert.equal(mixedRes.deviceDetailsAvailable['hist-pc'], false);
  const histSel = MonitorModel.select(mixedRes.projectedStats, 'hist-pc', 'yesterday', now);
  assert.equal(histSel.period.totalTokens, 900);
  assert.equal(histSel.period.derivedFixedRange, true);

  // Unready device remains null.
  assert.equal(mixedRes.deviceDetailsAvailable['unready-pc'], false);
  assert.equal(MonitorModel.select(mixedRes.projectedStats, 'unready-pc', 'yesterday', now).period, null);

  // Case 2: pure History mode (0 scanned devices) with one healthy History device and one unready device
  const pureHistoryRes = MonitorModel.resolveFixedRange(
    { ...stats, devices: stats.devices.slice(1), fixedRangeRevisions: {} },
    'yesterday',
    {
      loading: false,
      scanned: {},
      deviceHistories: [
        {
          deviceId: 'hist-pc',
          updatedAt: '2026-12-28T11:50:00Z',
          historyAvailable: true,
          history: {
            daily: [{ date: '2026-12-27', tokens: 900, cost: 0.45, clients: { claude: 900 } }],
          },
        },
        {
          deviceId: 'unready-pc',
          updatedAt: '2026-12-28T11:45:00Z',
          historyAvailable: false,
          history: null,
        },
      ],
    },
    now,
  );
  assert.equal(pureHistoryRes.status, 'partial');
  assert.equal(pureHistoryRes.projectedStats.periods.yesterday, null);
  assert.equal(MonitorModel.select(pureHistoryRes.projectedStats, 'hist-pc', 'yesterday', now).period.totalTokens, 900);
  assert.equal(MonitorModel.select(pureHistoryRes.projectedStats, 'unready-pc', 'yesterday', now).period, null);
});

test('v0.115.0: WorkBuddy subagent sessions group under parent conversations and resolve independent details (#2323)', () => {
  const period = {
    sessions: {
      'workbuddy:parent-conv': {
        client: 'workbuddy',
        sessionId: 'parent-conv',
        title: 'Main WorkBuddy task',
        totalTokens: 1200,
        costUsd: 0.12,
        lastUsedAt: '2026-12-28T10:00:00Z',
        models: { 'gpt-5': 1200 },
      },
      'workbuddy:sub-1': {
        client: 'workbuddy',
        sessionId: 'sub-1',
        parentSessionId: 'parent-conv',
        title: 'Subagent research',
        totalTokens: 400,
        costUsd: 0.04,
        lastUsedAt: '2026-12-28T10:05:00Z',
        models: { 'gpt-5-mini': 400 },
      },
    },
  };
  const grouped = MonitorModel.sessions(period);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].subagentCount, 1);
  assert.equal(grouped[0].totalTokens, 1600);
  assert.equal(grouped[0].groupRows.length, 2);
  assert.equal(grouped[0].groupRows[1].groupRole, 'subagent');

  const stats = {
    devices: [{ deviceId: 'wb-pc', hostname: 'WB', periods: { today: period }, updatedAt: '2026-12-28T10:06:00Z' }],
    periods: { today: period },
  };
  const subDetail = MonitorModel.sessionDetail(stats, 'workbuddy:sub-1', { period: 'today', now: Date.parse('2026-12-28T10:06:00Z') });
  assert.ok(subDetail);
  assert.equal(subDetail.row.title, 'Subagent research');
  assert.equal(subDetail.parentKey, 'workbuddy:parent-conv');
});

test('v0.115.0: synced recap formations/stage/card expose v0.115.0 performance helpers (#2293)', () => {
  const formations = global.TokenMonitorRecapFormations;
  const stage = global.TokenMonitorRecapStage;
  const card = global.TokenMonitorRecapCard;
  assert.equal(typeof stage.drawStill, 'function');
  assert.equal(typeof card.artOptions, 'function');
  assert.equal(typeof card.prepareArt, 'function');
  const openBeat = formations.BEATS.open[0];
  assert.equal(typeof openBeat, 'function');
  assert.equal(typeof openBeat.layout, 'function');
  assert.equal(typeof openBeat.animate, 'function');
});
