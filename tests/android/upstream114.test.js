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

test('v0.114.0: docs/upstream-files.json pins v0.114.0, verifies SHA-256 across all 20 shared modules, and matches 4-place registration', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.114.0');
  assert.equal(meta.upstreamCommit, 'cac270ee22f9eb05eaf0a7a5612773624da51dd7');

  const catalogEntry = meta.files.find((entry) => entry.path === 'src/shared/clientCatalog.js');
  assert.equal(catalogEntry?.sourceCommit, 'bf4a4c47edf8992b4b8b47c4278b67772d541fca');
  const vendorEntry = meta.files.find((entry) => entry.path === 'src/shared/vendorPresentation.js');
  assert.equal(vendorEntry?.sourceCommit, 'abdce5cd1d50901a33e6ab59f86920f4b850c9c4');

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

test('v0.114.0: clientCatalog and vendorPresentation include Raven, Augment Code, LongCat, and aligned Gemini color (#2203, #2226, #2242)', () => {
  assert.equal(MonitorModel.clientLabel('raven'), 'Raven');
  assert.equal(MonitorModel.clientLabel('augment'), 'Augment Code');

  const colors = global.TokenMonitorVendorPresentation.vendorColors();
  assert.equal(colors.raven, '#D99400');
  assert.equal(colors.augment, '#1AA049');
  assert.equal(colors.longcat, '#29E154');
  assert.equal(colors.gemini, '#4285f4');
  assert.equal(global.TokenMonitorVendorPresentation.modelVendorFor('longcat-flash-chat'), 'longcat');
});

test('v0.114.0: soleAccountTitle resolves renamed label or Custom profile name for a single third-party account (#2215)', () => {
  const customProfile = {
    provider: 'thirdparty',
    adapterId: 'custom',
    accountName: 'My Relay Gateway',
    accountKey: 'sha256:tp-custom',
  };
  assert.equal(MonitorModel.soleAccountTitle(customProfile), 'My Relay Gateway');

  const renamedCustom = { ...customProfile, accountDisplayName: 'Work Gateway' };
  assert.equal(MonitorModel.soleAccountTitle(renamedCustom), 'Work Gateway');
  assert.equal(
    MonitorModel.soleAccountTitle(customProfile, { displayName: 'Synced Rename' }),
    'Synced Rename',
  );

  const envCustom = {
    provider: 'thirdparty',
    adapterId: 'custom',
    accountName: 'Environment',
  };
  assert.equal(MonitorModel.soleAccountTitle(envCustom), '');

  const unnamedNewApi = {
    provider: 'thirdparty',
    adapterId: 'newapi',
    accountName: 'personal',
  };
  assert.equal(MonitorModel.soleAccountTitle(unnamedNewApi), '');
  assert.equal(
    MonitorModel.soleAccountTitle(unnamedNewApi, { displayName: 'Team Relay' }),
    'Team Relay',
  );

  const claudeAccount = {
    provider: 'claude',
    accountDisplayName: 'Alice',
  };
  assert.equal(MonitorModel.soleAccountTitle(claudeAccount), '');
});

test('v0.114.0: Antigravity CLI with portable Google accountKey and device alias resolves presentation cleanly (#2195)', () => {
  const agCli = {
    provider: 'antigravity',
    source: 'cli',
    sourceDeviceId: 'linux-dev',
    accountKey: 'sha256:google-account-portable',
    accountKeyAliases: ['sha256:legacy-cli-device-key'],
    accountEmail: 'dev@gmail.com',
    planLabel: 'Pro',
    status: 'ok',
    windows: [{ kind: 'weekly', label: 'Gemini weekly', usedPercent: 20 }],
  };
  const presentation = {
    antigravity: {
      labels: { 'sha256:legacy-cli-device-key': 'Personal Google' },
      order: [],
      planLabels: { 'sha256:google-account-portable': 'Ultra' },
    },
  };
  const account = MonitorModel.limitAccount(agCli, null, '', presentation);
  assert.equal(account.displayName, 'Personal Google');
  assert.equal(account.planLabel, 'Ultra');
  assert.ok(!account.key.includes('linux-dev'), 'portable Google accountKey must not be scoped to device');
});

test('v0.114.0: yearly recap modules build complete chapters, formations, story copy, and lifetime notes (#2197, #2275)', () => {
  const daily = [];
  const dailyTotals = [];
  for (let i = 0; i < 16; i += 1) {
    const day = String(i + 1).padStart(2, '0');
    const date = `2026-12-${day}`;
    const tokens = i === 12 ? 9_000_000 : 1_200_000 + i * 50_000;
    const cost = Number((tokens * 0.000004).toFixed(2));
    dailyTotals.push({ date, tokens, cost, activeTimeMs: 3_600_000 });
    daily.push({
      date,
      tokens,
      cost,
      unpricedTokens: 0,
      activeTimeMs: 3_600_000,
      cacheReadTokens: Math.round(tokens * 0.65),
      cacheWriteTokens: Math.round(tokens * 0.1),
      outputTokens: Math.round(tokens * 0.12),
      unclassifiedTokens: 0,
      tokenComponentsAvailable: true,
      perClient: {
        claude: { tokens: Math.round(tokens * 0.6), cost: Number((cost * 0.6).toFixed(2)) },
        raven: { tokens: Math.round(tokens * 0.25), cost: Number((cost * 0.25).toFixed(2)) },
        augment: { tokens: Math.round(tokens * 0.15), cost: Number((cost * 0.15).toFixed(2)) },
      },
      perModel: {
        'claude-sonnet-4': { tokens: Math.round(tokens * 0.7), cost: Number((cost * 0.7).toFixed(2)) },
        'gpt-5': { tokens: Math.round(tokens * 0.3), cost: Number((cost * 0.3).toFixed(2)) },
      },
    });
  }
  const history = {
    daily,
    dailyTotals,
    monthly: [
      {
        month: '2026-12',
        tokens: daily.reduce((s, d) => s + d.tokens, 0),
        cost: daily.reduce((s, d) => s + d.cost, 0),
        unpricedTokens: 0,
      },
    ],
    summary: { activeDays: 16, activeDaysComplete: true },
    deviceHistories: [
      {
        deviceId: 'pc-1',
        displayName: 'Workstation',
        history: {
          dailyTotals,
          summary: {
            activeDays: 16,
            activeDaysComplete: true,
            timeMetrics: { maxConcurrentSessions: 5, longestContinuousMs: 7_200_000 },
          },
        },
      },
    ],
  };

  const noted = global.TokenMonitorRecapModel.noteYear(history, {});
  assert.equal(noted['2026']?.maxConcurrent, 5);
  assert.equal(noted['2026']?.longestMs, 7_200_000);

  const snap = global.TokenMonitorRecapModel.buildRecapSnapshot(history, {
    todayKey: '2026-12-25',
    values: { '2026': { multiple: 4.5, paidUsd: 240, usageUsd: 1080 } },
    yearNotes: noted,
    clientLabel: (id) => MonitorModel.clientLabel(id),
  });
  assert.equal(snap.hasData, true);
  assert.equal(snap.rangeId, '2026');
  assert.equal(snap.activeDays, 16);
  assert.equal(snap.agent.maxConcurrent, 5);
  assert.equal(snap.agent.longestMs, 7_200_000);
  assert.ok(snap.chapterIds.includes('open'));
  assert.ok(snap.chapterIds.includes('year'));
  assert.ok(snap.chapterIds.includes('agent'));
  assert.ok(snap.chapterIds.includes('tools'));
  assert.ok(snap.chapterIds.includes('models'));
  assert.ok(snap.chapterIds.includes('peak'));
  assert.ok(snap.chapterIds.includes('output'));
  assert.ok(snap.chapterIds.includes('value'));
  assert.ok(snap.chapterIds.includes('finale'));

  const field = global.TokenMonitorRecapFormations.dealParticles(snap);
  assert.ok(field.n > 0 && field.unit > 0);
  assert.deepEqual(field.toolIds.slice(0, 3), ['claude', 'raven', 'augment']);

  const fmt = global.TokenMonitorRecapStory.createFormat({
    locale: 'zh-CN',
    formatTokens: (v) => MonitorModel.compact(v),
    formatDuration: () => '2 小时',
    formatMoney: (v) => MonitorModel.money(v),
    formatMoneyInFull: (v) => MonitorModel.money(v),
    clientLabel: (id) => MonitorModel.clientLabel(id),
  });
  const finale = global.TokenMonitorRecapStory.tell('finale', {
    t: (k) => k,
    fmt,
    snap,
    field,
    revealed: true,
    guess: null,
    names: { project: (n) => n, session: (n) => n, device: (n) => n },
  });
  assert.ok(finale.stats.length >= 4);
  assert.equal(finale.cardTitle, 'dashboard.recap.card.titleYear');
});

test('v0.114.0: recapState reducer handles history lifecycle, stale request guards, Hub switch reset, and year-end invite (#2272)', async () => {
  const recapState = await import('../../ui/src/recapState.js');
  const nativeState = await import('../../ui/src/nativeState.js');

  let state = nativeState.createInitialState();
  state = nativeState.receiveNativeMessage(state, {
    type: 'recapPrefs',
    seenYear: '2025',
    laterYear: '2026',
    yearNotes: {
      'https://hub.test:all': {
        '2026': { lastDay: '2026-12-20', maxConcurrent: 4, longestMs: 5_400_000 },
      },
      __proto__: { polluted: true },
    },
  });
  assert.equal(state.recap.prefs.seenYear, '2025');
  assert.equal(state.recap.prefs.yearNotes['https://hub.test:all']['2026'].maxConcurrent, 4);
  assert.equal(Object.prototype.hasOwnProperty.call(state.recap.prefs.yearNotes, '__proto__'), false);

  state = { ...state, recap: recapState.beginRecapHistoryQuery(state.recap, { requestId: 'req-2' }) };
  // Stale response with wrong requestId is ignored
  state = nativeState.receiveNativeMessage(state, {
    type: 'recapHistoryResult',
    requestId: 'req-1',
    data: { daily: [{ date: '2026-01-01', tokens: 10 }] },
  });
  assert.equal(state.recap.loading, true);
  assert.equal(state.recap.history, null);

  // Matching response populates history
  const sampleHistory = {
    daily: Array.from({ length: 10 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      tokens: 500_000,
    })),
    summary: { activeDays: 10, activeDaysComplete: true },
  };
  state = nativeState.receiveNativeMessage(state, {
    type: 'recapHistoryResult',
    requestId: 'req-2',
    historyRevision: 'rev-114',
    data: sampleHistory,
  });
  assert.equal(state.recap.loading, false);
  assert.equal(state.recap.historyRevision, 'rev-114');
  assert.equal(state.recap.history.daily.length, 10);

  // Year-end invite triggers Dec 15 - Jan 31 when >= 7 active days and not yet seen
  const decInvite = recapState.computeRecapInvite({
    history: sampleHistory,
    prefs: state.recap.prefs,
    now: new Date(2026, 11, 25),
    buildRecapSnapshot: global.TokenMonitorRecapModel.buildRecapSnapshot,
  });
  assert.deepEqual(decInvite, { year: '2026' });

  const janInvite = recapState.computeRecapInvite({
    history: sampleHistory,
    prefs: state.recap.prefs,
    now: new Date(2027, 0, 15),
    buildRecapSnapshot: global.TokenMonitorRecapModel.buildRecapSnapshot,
  });
  assert.deepEqual(janInvite, { year: '2026' });

  const julyInvite = recapState.computeRecapInvite({
    history: sampleHistory,
    prefs: state.recap.prefs,
    now: new Date(2026, 6, 15),
    buildRecapSnapshot: global.TokenMonitorRecapModel.buildRecapSnapshot,
  });
  assert.equal(julyInvite, null);

  const dismissedInvite = recapState.computeRecapInvite({
    history: sampleHistory,
    prefs: { ...state.recap.prefs, seenYear: '2026' },
    now: new Date(2026, 11, 25),
    buildRecapSnapshot: global.TokenMonitorRecapModel.buildRecapSnapshot,
  });
  assert.equal(dismissedInvite, null);

  // Switching Hub clears cached history while preserving local recap prefs
  state = nativeState.receiveNativeMessage(state, { type: 'connection', url: 'https://other.hub' });
  assert.equal(state.recap.history, null);
  assert.equal(state.recap.prefs.seenYear, '2025');
});
