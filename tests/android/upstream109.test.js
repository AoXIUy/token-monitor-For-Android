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

const VALID_CUSTOM_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAJ0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAAAAAAAAAAIB3A0BAAAGP8slRAAAAAElFTkSuQmCC';

test('v0.109.0: docs/upstream-files.json pins v0.109.0 and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.109.0');
  assert.equal(meta.upstreamCommit, '2d2062ffa11dd8c5b7609eac2f61283a55380fa2');

  const currencyEntry = meta.files.find((entry) => entry.path === 'src/shared/currency.js');
  assert.equal(currencyEntry?.sourceCommit, 'ad3f1881c256bfa7a3f0f3713d487777067801f8');
  const catalogEntry = meta.files.find((entry) => entry.path === 'src/shared/clientCatalog.js');
  assert.equal(catalogEntry?.sourceCommit, '046b02de6b2f9d4bde8189949fb5735575e3679c');
  const fixedRangeEntry = meta.files.find((entry) => entry.path === 'src/shared/fixedPeriodRanges.js');
  assert.equal(fixedRangeEntry?.sourceCommit, 'd1ac436f94363596bee083275300732bac5172bc');

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

test('v0.109.0: supports Turkish lira (TRY) currency formatting (#1898)', () => {
  assert.ok(global.TokenMonitorCurrency.CURRENCY_CODES.includes('TRY'));
  assert.equal(global.TokenMonitorCurrency.CURRENCY_RATES.TRY.symbol, '₺');
  assert.equal(MonitorModel.money(799, 'TRY'), '₺799.00');
  assert.equal(MonitorModel.money(51.03, 'try'), '₺51.03');
});

test('v0.109.0: unifies claude client label to Claude (#1930)', () => {
  assert.equal(global.TokenMonitorClientCatalog.CLIENT_LABELS.claude, 'Claude');
  assert.equal(MonitorModel.clientLabel('claude'), 'Claude');
  const pres = MonitorModel.sessionListPresentation({
    key: 'claude:s1',
    client: 'claude',
    sessionId: 's1',
    latestModel: 'claude-opus-4',
  });
  assert.equal(pres.heading, 'Claude · claude-opus-4');
  assert.equal(pres.detailHeading, 'Claude · claude-opus-4');
});

test('v0.109.0: normalizes Muse web and Z.ai desktop provider plan labels (#1943, #1944)', () => {
  const museWeb = MonitorModel.limitAccount({
    provider: 'muse',
    source: 'web',
    planLabel: 'Muse Pro',
    accountKey: 'muse-web-1',
  });
  assert.equal(museWeb.planLabel, 'Pro');

  const museCli = MonitorModel.limitAccount({
    provider: 'muse',
    source: 'cli',
    planLabel: 'Muse Pro',
    accountKey: 'muse-cli-1',
  });
  assert.equal(museCli.planLabel, 'Muse Pro');

  const zaiPlan = MonitorModel.limitAccount({
    provider: 'zai',
    source: 'api',
    planLabel: 'GLM Coding Max',
    accountKey: 'zai-1',
  });
  assert.equal(zaiPlan.planLabel, 'Max');

  const zaiLegacy = MonitorModel.limitAccount({
    provider: 'zai',
    source: 'api',
    accountLabel: 'GLM Coding Pro',
    accountKey: 'zai-2',
  });
  assert.equal(zaiLegacy.planLabel, 'Pro');
});

test('v0.109.0: fixedPeriodRanges preserves explicit unclassified tokens on combined live+history periods (#1988, #1981)', () => {
  const api = global.TokenMonitorFixedPeriodRanges;
  assert.equal(typeof api.attributionComponents, 'function');
  const combinedPeriod = {
    capabilities: { tokenComponents: true },
    clients: { codex: 1000 },
    clientCacheReads: { codex: 200 },
    clientCacheWrites: { codex: 100 },
    clientOutputs: { codex: 100 },
    clientUnclassifiedTokens: { codex: 250 },
  };
  const components = api.attributionComponents(combinedPeriod, 'client', 'codex', 1000);
  assert.equal(components.unclassifiedTokens, 250);
  assert.equal(components.cacheReadTokens, 200);
  assert.equal(components.outputTokens, 100);
});

test('v0.109.0: subscriptionPresentation handles plan history, custom services, unbound account names, and top-up credits (#1889, #1921, #1954, #1963)', () => {
  const multiPeriod = {
    id: 'sub-1',
    provider: 'claude',
    kind: 'subscription',
    bindingMode: 'account',
    binding: { accountEmail: 'owner@example.com' },
    periods: [
      {
        id: 'per-2',
        planName: 'Claude Max',
        amountMinor: 20000,
        currency: 'USD',
        interval: 'month',
        intervalCount: 1,
        startDate: '2026-06-01',
        autoRenew: true,
      },
      {
        id: 'per-1',
        planName: 'Claude Pro',
        amountMinor: 2000,
        currency: 'USD',
        interval: 'month',
        intervalCount: 1,
        startDate: '2026-01-01',
        endDate: '2026-06-01',
        autoRenew: false,
      },
    ],
  };
  const pres = MonitorModel.subscriptionPresentation(multiPeriod);
  assert.equal(pres.periods.length, 2);
  assert.equal(pres.periods[0].id, 'per-1');
  assert.equal(pres.periods[1].id, 'per-2');
  assert.equal(pres.planName, 'Claude Max');
  assert.equal(pres.startDate, '2026-06-01');
  assert.equal(pres.accountLabel, 'owner@example.com');
  assert.equal(MonitorModel.subscriptionAmount(multiPeriod), 200);

  const customService = {
    id: 'sub-custom',
    provider: 'custom',
    customName: 'Perplexity Pro',
    customColor: '#06B6D4',
    customIcon: VALID_CUSTOM_ICON,
    customIconMonochrome: true,
    bindingMode: 'none',
    customAccountName: '研究主账号',
    kind: 'subscription',
    planName: 'Pro',
    amountMinor: 79900,
    currency: 'TRY',
    interval: 'month',
    intervalCount: 1,
    startDate: '2026-05-01',
  };
  const customPres = MonitorModel.subscriptionPresentation(customService);
  assert.equal(customPres.isCustom, true);
  assert.equal(customPres.customName, 'Perplexity Pro');
  assert.equal(customPres.customColor, '#06b6d4');
  assert.equal(customPres.customIcon, VALID_CUSTOM_ICON);
  assert.equal(customPres.customIconMonochrome, true);
  assert.equal(customPres.bindingMode, 'none');
  assert.equal(customPres.accountLabel, '研究主账号');
  assert.equal(MonitorModel.money(MonitorModel.subscriptionAmount(customService), customPres.currency), '₺799.00');

  // Unsafe color or non-PNG / SVG / remote URL icons must be rejected.
  for (const badIcon of [
    'https://evil.example/icon.png',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:image/png;base64,not-valid!!!',
  ]) {
    const unsafe = MonitorModel.subscriptionPresentation({
      provider: 'custom',
      kind: 'subscription',
      customColor: 'red; background:url(javascript:alert(1))',
      customIcon: badIcon,
      customIconMonochrome: true,
    });
    assert.equal(unsafe.customColor, '');
    assert.equal(unsafe.customIcon, '');
    assert.equal(unsafe.customIconMonochrome, false);
  }

  // Top-up credits conversion
  const topUpRow = {
    id: 'top-1',
    provider: 'openrouter',
    kind: 'topup',
    currency: 'CNY',
    topUps: [
      { id: 't1', date: '2026-12-10', amountMinor: 5000, creditAmountMinor: 1000, creditCurrency: 'USD' },
      { id: 't2', date: '2026-12-01', amountMinor: 2500 },
    ],
  };
  const topUpPres = MonitorModel.subscriptionPresentation(topUpRow);
  assert.equal(MonitorModel.subscriptionAmount(topUpRow), 75);
  assert.equal(topUpPres.topUps.length, 2);
  assert.equal(topUpPres.topUps[0].creditAmountMinor, 1000);
  assert.equal(topUpPres.topUps[0].creditCurrency, 'USD');
  assert.equal(topUpPres.topUps[1].creditAmountMinor, null);
  assert.equal(topUpPres.topUps[1].creditCurrency, '');
});

test('v0.109.0: offline device retained stale quota remains visible (#1926)', () => {
  const staleProvider = {
    provider: 'codex',
    accountKey: 'acct-offline',
    status: 'ok',
    stale: true,
    sourceDeviceId: 'offline-laptop',
    windows: [{ kind: 'session', label: '5-hour', usedPercent: 42 }],
  };
  assert.equal(MonitorModel.limitHasHistory(staleProvider), true);
  const q = MonitorModel.quota(staleProvider, staleProvider.windows[0], { showUsed: true });
  assert.equal(q.value, '42% 已用');
  assert.equal(q.percent, 42);
});
