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

const BLOCK_NOTE = 'You have hit your weekly limit, the 5-hour limit does not currently apply. Your weekly limit will fully refresh in 20 hours, 50 minutes.';

test('v0.108.0: docs/upstream-files.json tracks a valid upstream commit and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.match(meta.upstreamVersion, /^\d+\.\d+\.\d+$/);
  assert.match(meta.upstreamCommit, /^[a-f0-9]{40}$/);

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

test('v0.108.0: Antigravity shows empty 5-hour meter only when weekly cap strictly hits 100% (#1888)', () => {
  const provider = {
    provider: 'antigravity',
    windows: [
      { kind: 'session', label: 'Gemini 5-hour', usedPercent: 12 },
      { kind: 'weekly', label: 'Gemini weekly', usedPercent: 5 },
      { kind: 'session', label: 'Claude 5-hour', showMeter: false, resetDescription: BLOCK_NOTE },
      { kind: 'weekly', label: 'Claude weekly', usedPercent: 100, resetsAt: '2026-12-09T04:00:00Z' },
    ],
  };
  const before = structuredClone(provider);
  const windows = MonitorModel.limitWindows(provider);
  assert.deepEqual(provider, before);

  const claude5h = windows.find((w) => w.label === 'Claude 5-hour');
  assert.equal(claude5h.showMeter, true);
  assert.equal(claude5h.usedPercent, 100);
  assert.equal(claude5h.remainingPercent, 0);
  assert.equal(claude5h.resetDescription, '');

  const qUsed = MonitorModel.quota(provider, claude5h, { showUsed: true });
  assert.equal(qUsed.value, '100% 已用');
  assert.equal(qUsed.percent, 100);
  assert.equal(MonitorModel.limitWarning(qUsed), 'exhausted');

  const qRemaining = MonitorModel.quota(provider, claude5h, { showUsed: false });
  assert.equal(qRemaining.value, '0% 剩余');
  assert.equal(qRemaining.percent, 0);
  assert.equal(MonitorModel.limitWarning(qRemaining), 'exhausted');

  const gemini5h = windows.find((w) => w.label === 'Gemini 5-hour');
  assert.equal(gemini5h.usedPercent, 12);
});

test('v0.108.0: Antigravity preserves 5-hour note when weekly rounds below 100% or reason differs (#1888)', () => {
  for (const [weeklyUsed, description] of [
    [99.9996, BLOCK_NOTE],
    [100, 'No five-hour reading.'],
  ]) {
    const provider = {
      provider: 'antigravity',
      windows: [
        { kind: 'session', label: 'Claude 5-hour', showMeter: false, resetDescription: description },
        { kind: 'weekly', label: 'Claude weekly', usedPercent: weeklyUsed },
      ],
    };
    const [claude5h] = MonitorModel.limitWindows(provider);
    assert.equal(claude5h.showMeter, false);
    assert.equal(claude5h.resetDescription, description);
    const q = MonitorModel.quota(provider, claude5h, { showUsed: true });
    assert.equal(q.percent, null);
    assert.equal(q.value, '暂无读数');
  }

  // Updated in v0.111.0 (#2193): a weekly-blocked 5-hour lane converts to exhausted while retaining its own resetsAt.
  const withResetsAt = {
    provider: 'antigravity',
    windows: [
      { kind: 'session', label: 'Claude 5-hour', showMeter: false, resetsAt: '2026-12-08T08:00:00Z', resetDescription: BLOCK_NOTE },
      { kind: 'weekly', label: 'Claude weekly', usedPercent: 100 },
    ],
  };
  const [sessionWithReset] = MonitorModel.limitWindows(withResetsAt);
  assert.equal(sessionWithReset.showMeter, true);
  assert.equal(sessionWithReset.usedPercent, 100);
  assert.equal(sessionWithReset.remainingPercent, 0);
  assert.equal(sessionWithReset.resetsAt, '2026-12-08T08:00:00Z');
  assert.equal(sessionWithReset.resetDescription, '');
});

test('v0.108.0: Codex top-up Credits windows render positive, zero, and unlimited without meters (#1876)', () => {
  const providerWithBalance = {
    provider: 'codex',
    status: 'ok',
    windows: [
      { kind: 'billing', metric: 'credits', label: 'Credits', currency: 'CREDITS', remaining: 125.5, showMeter: false },
    ],
  };
  const qBalance = MonitorModel.quota(providerWithBalance, providerWithBalance.windows[0]);
  assert.equal(qBalance.label, 'Credits');
  assert.equal(qBalance.value, '125.50 积分');
  assert.equal(qBalance.percent, null);
  assert.equal(MonitorModel.limitHasHistory(providerWithBalance), true);

  const providerZero = {
    provider: 'codex',
    status: 'ok',
    windows: [
      { kind: 'billing', metric: 'credits', label: 'Credits', currency: 'CREDITS', remaining: 0, showMeter: false },
    ],
  };
  const qZero = MonitorModel.quota(providerZero, providerZero.windows[0]);
  assert.equal(qZero.value, '0.00 积分');
  assert.equal(qZero.percent, null);
  assert.equal(MonitorModel.limitHasHistory(providerZero), true);

  const providerUnlimited = {
    provider: 'codex',
    status: 'ok',
    windows: [
      { kind: 'billing', metric: 'credits', label: 'Credits', currency: 'CREDITS', detail: 'Unlimited', showMeter: false },
    ],
  };
  const qUnlimited = MonitorModel.quota(providerUnlimited, providerUnlimited.windows[0]);
  assert.equal(qUnlimited.value, '无限额');
  assert.equal(qUnlimited.percent, null);
  assert.equal(MonitorModel.limitHasHistory(providerUnlimited), true);
});
