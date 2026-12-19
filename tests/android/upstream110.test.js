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
const stateModule = import('../../ui/src/nativeState.js');

test('v0.110.0: docs/upstream-files.json pins v0.110.0 and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.110.0');
  assert.equal(meta.upstreamCommit, '3a328036ffe32c01ca8d09579b058ad5d0acc9b6');

  const currencyEntry = meta.files.find((entry) => entry.path === 'src/shared/currency.js');
  assert.equal(currencyEntry?.sourceCommit, 'aeb8ff33861825e66ebd694934e7670523794dfc');
  const sessionLiveEntry = meta.files.find((entry) => entry.path === 'src/shared/sessionLive.js');
  assert.equal(sessionLiveEntry?.sourceCommit, '3fd96d3ff51cff0a182a9c332994c456a339bc50');
  const historyEntry = meta.files.find((entry) => entry.path === 'src/shared/limits/historyModel.js');
  assert.equal(historyEntry?.sourceCommit, '795b83f1d9a25a1dbbfb92cedb9faec17c62f2fc');

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

test('v0.110.0: currency digit grouping formats large usage costs and balances consistently (#2161)', () => {
  assert.equal(typeof global.TokenMonitorCurrency.formatCurrencyAmount, 'function');
  assert.equal(global.TokenMonitorCurrency.formatCurrencyAmount(1234.5, 'USD', 2), '$1,234.50');
  assert.equal(global.TokenMonitorCurrency.formatCurrencyAmount(29291, 'JPY'), 'JP¥29,291');

  assert.equal(MonitorModel.money(0, 'USD'), '$0.00');
  assert.equal(MonitorModel.money(2.5, 'USD'), '$2.50');
  assert.equal(MonitorModel.money(1234.5, 'USD'), '$1,234.50');
  assert.equal(MonitorModel.money(1000000.25, 'USD'), '$1,000,000.25');
  assert.equal(MonitorModel.money(29291, 'JPY'), 'JP¥29,291');
  assert.equal(MonitorModel.money(29000, 'KRW'), '₩29,000');
  assert.equal(MonitorModel.money(12500.5, 'CNY'), '¥12,500.50');
  assert.equal(MonitorModel.money(125.5, 'CREDITS'), '125.50');
});

test('v0.110.0: Hermes Agent and Gemini App limits render allowances and credits without inventing meters (#2115, #2135)', () => {
  const hermesGaugeProvider = {
    provider: 'hermes',
    source: 'oauth',
    accountKey: 'sha256:hermes-1',
    accountName: 'Nous Org',
    accountEmail: 'ops@nous.example',
    planLabel: 'Pro',
    status: 'ok',
    windows: [
      { kind: 'daily', label: 'Daily', limitId: 'hermes-day', windowMinutes: 1440, usedPercent: 18 },
      { kind: 'weekly', label: 'Weekly', limitId: 'hermes-week', windowMinutes: 10080, usedPercent: 36 },
      { kind: 'billing', label: 'Monthly', limitId: 'hermes-month', usedPercent: 45 },
      { kind: 'billing', label: 'Large models', limitId: 'hermes-top_tier', usedPercent: 28 },
      { kind: 'billing', metric: 'credits', label: 'Top-up credits', limitId: 'hermes-credits', remaining: 1250.5, currency: 'USD', showMeter: false },
    ],
  };

  assert.equal(MonitorModel.limitHasHistory(hermesGaugeProvider), true);
  const hermesWindows = MonitorModel.limitWindows(hermesGaugeProvider);
  assert.equal(hermesWindows.length, 5);
  assert.deepEqual(
    hermesWindows.map((win) => MonitorModel.quota(hermesGaugeProvider, win, { showUsed: true })),
    [
      { label: 'Daily', value: '18% 已用', percent: 18, remaining: false },
      { label: 'Weekly', value: '36% 已用', percent: 36, remaining: false },
      { label: 'Monthly', value: '45% 已用', percent: 45, remaining: false },
      { label: 'Large models', value: '28% 已用', percent: 28, remaining: false },
      { label: 'Top-up credits', value: '$1,250.50', percent: null, remaining: true },
    ],
  );

  const hermesMonthlyCredits = {
    provider: 'hermes',
    source: 'oauth',
    accountKey: 'sha256:hermes-2',
    status: 'ok',
    windows: [
      { kind: 'billing', label: 'Monthly credits', limitId: 'hermes-monthly-credits', used: 25, limit: 100, remaining: 75, usedPercent: 25, currency: 'USD' },
      { kind: 'billing', metric: 'credits', label: 'Credits', limitId: 'hermes-credits', remaining: 75, currency: 'USD', showMeter: false },
    ],
  };
  const [monthlyQ, creditsQ] = MonitorModel.limitWindows(hermesMonthlyCredits).map((w) =>
    MonitorModel.quota(hermesMonthlyCredits, w, { showUsed: true }),
  );
  assert.equal(monthlyQ.label, 'Monthly credits');
  assert.equal(monthlyQ.value, '25% 已用');
  assert.equal(monthlyQ.percent, 25);
  assert.equal(creditsQ.label, 'Credits');
  assert.equal(creditsQ.value, '$75.00');
  assert.equal(creditsQ.percent, null);

  const geminiProvider = {
    provider: 'gemini',
    source: 'web',
    accountKey: 'sha256:gemini-1',
    planLabel: 'Pro',
    status: 'ok',
    windows: [
      { kind: 'session', label: '5-hour', windowMinutes: 300, usedPercent: 24 },
      { kind: 'weekly', label: 'Weekly', windowMinutes: 10080, usedPercent: 41 },
    ],
  };
  assert.equal(MonitorModel.limitHasHistory(geminiProvider), true);
  assert.equal(MonitorModel.limitAccount(geminiProvider).planLabel, 'Pro');
  assert.deepEqual(
    MonitorModel.limitWindows(geminiProvider).map((w) => MonitorModel.quota(geminiProvider, w, { showUsed: true })),
    [
      { label: '5-hour', value: '24% 已用', percent: 24, remaining: false },
      { label: 'Weekly', value: '41% 已用', percent: 41, remaining: false },
    ],
  );
});

test('v0.110.0: limitAccountPresentation accepts exact email account names up to 64 codepoints while planLabels reject emails (#2165)', async () => {
  const { sanitizeLimitAccountPresentation } = await stateModule;
  const maxEmail = `${'a'.repeat(52)}@example.com`;
  assert.equal([...maxEmail].length, 64);
  const tooLongEmail = `${'a'.repeat(53)}@example.com`;
  assert.equal([...tooLongEmail].length, 65);

  const sanitized = sanitizeLimitAccountPresentation({
    claude: {
      labels: {
        'sha256:acct-1': '  Alice.Dev+work@example.com  ',
        'sha256:acct-max': maxEmail,
        'sha256:acct-long': tooLongEmail,
        'sha256:acct-bad-at': 'bad @ name',
        'sha256:acct-link': 'ftp://files.example/a',
        'sha256:acct-clear': '   ',
      },
      order: ['sha256:acct-1'],
    },
    antigravity: {
      labels: { 'sha256:ag-1': 'ag@example.com' },
      planLabels: {
        'sha256:ag-1': 'ag@example.com',
        'sha256:ag-2': 'AI Ultra',
      },
      order: ['sha256:ag-1'],
    },
  });

  assert.deepEqual(sanitized, {
    claude: {
      labels: {
        'sha256:acct-1': 'Alice.Dev+work@example.com',
        'sha256:acct-max': maxEmail,
        'sha256:acct-clear': '',
      },
      order: ['sha256:acct-1'],
    },
    antigravity: {
      labels: { 'sha256:ag-1': 'ag@example.com' },
      planLabels: { 'sha256:ag-2': 'AI Ultra' },
      order: ['sha256:ag-1'],
    },
  });

  const account = MonitorModel.limitAccount(
    { provider: 'claude', accountKey: 'sha256:acct-1', accountEmail: 'alice.dev+work@example.com' },
    null,
    '',
    sanitized,
  );
  assert.equal(account.displayName, 'Alice.Dev+work@example.com');
});

test('v0.110.0: Muse additional token note clears description and sessionLive exports portable display helpers (#2105, #1995)', () => {
  const museWeb = {
    provider: 'muse',
    source: 'web',
    status: 'ok',
    windows: [
      {
        kind: 'billing',
        metric: 'credits',
        label: 'Additional allowance',
        remaining: 15,
        currency: 'USD',
        showMeter: false,
        resetDescription: '3B tokens left',
      },
    ],
  };
  const q = MonitorModel.quota(museWeb, museWeb.windows[0]);
  assert.equal(q.label, '额外 Tokens');
  assert.equal(q.value, '3B Tokens');
  assert.equal(q.description, '');
  assert.equal(q.percent, null);

  assert.equal(global.TokenMonitorSessionLive.messageLabel({ messageCount: 1 }), '1 call');
  assert.equal(global.TokenMonitorSessionLive.messageLabel({ messageCount: 1200 }), '1,200 calls');
  assert.equal(global.TokenMonitorSessionLive.tokenRateLabel({ outputTokens: 200, timedOutputTokens: 200, timedDurationMs: 4000 }), '50 tok/s');
  assert.equal(global.TokenMonitorSessionLive.cacheHitLabel({ inputTokens: 100, cacheReadTokens: 300, cacheWriteTokens: 0 }), '75%');
});
