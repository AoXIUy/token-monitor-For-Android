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
global.TokenMonitorLimitBalanceDisplay = require('../../src/shared/limits/balanceDisplay.js');
global.TokenMonitorLimitWindowLabels = require('../../src/shared/limits/windowLabels.js');
global.TokenMonitorLimitHistory = require('../../src/shared/limits/historyModel.js');
global.TokenMonitorLimitWindowText = require('../../src/shared/limits/windowText.js');
global.TokenMonitorSessionActivityProviders = require('../../src/shared/sessionActivityProviders.js');
global.TokenMonitorSessionGroups = require('../../src/shared/sessionGroups.js');
global.TokenMonitorSessionLive = require('../../src/shared/sessionLive.js');
global.TokenMonitorSessionRealtime = require('../../src/shared/sessionRealtime.js');
global.TokenMonitorFixedPeriodRanges = require('../../src/shared/fixedPeriodRanges.js');
const MonitorModel = require('../../app/src/main/assets/model.js');

test('v0.111.0: docs/upstream-files.json pins v0.111.0 and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.111.0');
  assert.equal(meta.upstreamCommit, 'b260a6546c6abc75343c4a231e85f17b01216620');

  const currencyEntry = meta.files.find((entry) => entry.path === 'src/shared/currency.js');
  assert.equal(currencyEntry?.sourceCommit, 'ad59a707584094aea4733595e6f5f079bc349113');

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

test('v0.111.0: currency formatter rounds consistently using each currency default precision (#2167)', () => {
  const { formatCurrencyAmount, formatCurrencyFromUsd } = global.TokenMonitorCurrency;
  assert.equal(formatCurrencyAmount(0.125, 'USD'), '$0.13');
  assert.equal(formatCurrencyAmount(0.005, 'USD'), '$0.01');
  assert.equal(formatCurrencyAmount(-0, 'USD'), '$0.00');
  assert.equal(formatCurrencyAmount(0.125, 'USD', 4), '$0.1250');
  assert.equal(formatCurrencyAmount(29291.6, 'JPY'), 'JP¥29,292');
  assert.equal(formatCurrencyFromUsd(0.125, 'USD'), '$0.13');

  assert.equal(MonitorModel.money(0.125, 'USD'), '$0.13');
  assert.equal(MonitorModel.money(0.005, 'USD'), '$0.01');
  assert.equal(MonitorModel.money(-0, 'USD'), '$0.00');
  assert.equal(MonitorModel.money(1234.567, 'USD'), '$1,234.57');
  assert.equal(MonitorModel.money(29291.6, 'JPY'), 'JP¥29,292');
  assert.equal(MonitorModel.money(29000.4, 'KRW'), '₩29,000');
});

test('v0.111.0: Antigravity blocked 5-hour lane converts to exhausted reading while keeping its own reset time (#2193)', () => {
  const blockNote = 'You have hit your weekly limit, the 5-hour limit does not currently apply. Your weekly limit will fully refresh in 20 hours, 50 minutes.';
  const sessionReset = '2026-12-22T18:30:00.000Z';
  const weeklyReset = '2026-12-23T11:20:00.000Z';

  const blockedWithReset = {
    provider: 'antigravity',
    source: 'cli',
    accountKey: 'sha256:ag-blocked',
    status: 'ok',
    windows: [
      { kind: 'session', label: 'Gemini 5-hour', usedPercent: 4 },
      { kind: 'weekly', label: 'Gemini weekly', usedPercent: 12 },
      {
        kind: 'session',
        label: 'Claude/GPT 5-hour',
        usedPercent: null,
        showMeter: false,
        resetsAt: sessionReset,
        resetDescription: blockNote,
      },
      {
        kind: 'weekly',
        label: 'Claude/GPT weekly',
        usedPercent: 100,
        resetsAt: weeklyReset,
      },
    ],
  };
  const snapshotBefore = JSON.stringify(blockedWithReset);

  const windows = MonitorModel.limitWindows(blockedWithReset);
  assert.equal(JSON.stringify(blockedWithReset), snapshotBefore, 'input snapshot must stay immutable');
  assert.equal(windows.length, 4);

  const blockedSession = windows[2];
  assert.equal(blockedSession.label, 'Claude/GPT 5-hour');
  assert.equal(blockedSession.showMeter, true);
  assert.equal(blockedSession.usedPercent, 100);
  assert.equal(blockedSession.remainingPercent, 0);
  assert.equal(blockedSession.resetsAt, sessionReset, 'blocked 5-hour lane must keep its own reset timestamp');
  assert.equal(blockedSession.resetDescription, '');

  const qUsed = MonitorModel.quota(blockedWithReset, blockedSession, { showUsed: true });
  assert.deepEqual(qUsed, {
    label: 'Claude 5-hour',
    value: '100% 已用',
    percent: 100,
    remaining: false,
  });
  assert.equal(MonitorModel.limitWarning(qUsed), 'exhausted');

  const qRem = MonitorModel.quota(blockedWithReset, blockedSession, { showUsed: false });
  assert.deepEqual(qRem, {
    label: 'Claude 5-hour',
    value: '0% 剩余',
    percent: 0,
    remaining: true,
  });
  assert.equal(MonitorModel.limitWarning(qRem), 'exhausted');

  // When weekly is not exhausted, a disabled 5-hour bucket with a reset time remains un-metered.
  const notBlocked = {
    ...blockedWithReset,
    windows: [
      {
        kind: 'session',
        label: 'Claude/GPT 5-hour',
        usedPercent: null,
        showMeter: false,
        resetsAt: sessionReset,
        resetDescription: 'No five-hour reading.',
      },
      {
        kind: 'weekly',
        label: 'Claude/GPT weekly',
        usedPercent: 75,
        resetsAt: weeklyReset,
      },
    ],
  };
  const unblockedSession = MonitorModel.limitWindows(notBlocked)[0];
  assert.equal(unblockedSession.showMeter, false);
  assert.equal(unblockedSession.resetDescription, 'No five-hour reading.');
  assert.equal(MonitorModel.quota(notBlocked, unblockedSession).percent, null);
  assert.equal(MonitorModel.quota(notBlocked, unblockedSession).value, '暂无读数');
});

test('v0.111.0: Muse aligns provider/account titles and hides empty unconfigured Muse Code placeholder when Muse Web has a reading (#2182)', () => {
  const museWebLive = {
    provider: 'muse',
    source: 'web',
    sourceDeviceId: 'pc-1',
    planLabel: 'Muse Pro',
    status: 'ok',
    windows: [{ kind: 'weekly', usedPercent: 15, resetDescription: '2.4B tokens left' }],
  };
  const museCodeEmptyPlaceholder = {
    provider: 'muse',
    source: 'cli',
    sourceDeviceId: 'pc-1',
    status: 'notConfigured',
    windows: [],
  };
  const museCodeStaleRetained = {
    provider: 'muse',
    source: 'cli',
    sourceDeviceId: 'pc-2',
    status: 'notConfigured',
    stale: true,
    windows: [{ kind: 'session', usedPercent: 40 }],
  };

  const webAccount = MonitorModel.limitAccount(museWebLive);
  const cliAccount = MonitorModel.limitAccount(museCodeStaleRetained);
  assert.equal(webAccount.productLabel, 'Muse');
  assert.equal(webAccount.planLabel, 'Pro');
  assert.equal(cliAccount.productLabel, 'Muse Code');
  assert.notEqual(webAccount.key, cliAccount.key);

  const statsWithLiveWeb = {
    devices: [
      {
        deviceId: 'pc-1',
        periods: { today: { totalTokens: 100 } },
        limits: { providers: [museWebLive, museCodeEmptyPlaceholder] },
      },
    ],
    periods: { today: { totalTokens: 100 } },
    limits: { providers: [museWebLive, museCodeEmptyPlaceholder, museCodeStaleRetained] },
  };
  const rawBefore = JSON.stringify(statsWithLiveWeb);

  // Fleet selection hides the empty unconfigured CLI placeholder while keeping live Web and stale CLI readings.
  const fleetSelected = MonitorModel.select(statsWithLiveWeb, '', 'today');
  assert.equal(fleetSelected.providers.length, 2);
  assert.deepEqual(
    fleetSelected.providers.map((p) => [p.source, Boolean(p.stale)]),
    [['web', false], ['cli', true]],
  );

  // Device selection also filters the empty unconfigured CLI placeholder.
  const deviceSelected = MonitorModel.select(statsWithLiveWeb, 'pc-1', 'today');
  assert.equal(deviceSelected.providers.length, 1);
  assert.equal(deviceSelected.providers[0].source, 'web');

  // Direct limitGroups call applies the same placeholder filter, including when Web is retained stale.
  const staleWebOnly = { ...museWebLive, status: 'unavailable', stale: true };
  const groupsFromStaleWeb = MonitorModel.limitGroups([staleWebOnly, museCodeEmptyPlaceholder], statsWithLiveWeb);
  assert.equal(groupsFromStaleWeb.length, 1);
  assert.equal(groupsFromStaleWeb[0].providers[0].source, 'web');

  // Without a live or retained Web reading, the unconfigured CLI row remains visible.
  const unconfiguredWeb = { ...museWebLive, status: 'notConfigured', windows: [] };
  const groupsWithoutLiveWeb = MonitorModel.limitGroups([unconfiguredWeb, museCodeEmptyPlaceholder], statsWithLiveWeb);
  assert.equal(groupsWithoutLiveWeb.length, 2);
  assert.equal(JSON.stringify(statsWithLiveWeb), rawBefore);
});
