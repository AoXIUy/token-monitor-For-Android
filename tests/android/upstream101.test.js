const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const MonitorModel = require('../../app/src/main/assets/model.js');
const fixedPeriodRanges = require('../../src/shared/fixedPeriodRanges.js');
const plain = (value) => JSON.parse(JSON.stringify(value));

function loadBrowserBundle() {
  const window = {};
  const context = vm.createContext({
    window,
    globalThis: window,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    RegExp,
    JSON,
    Intl,
    Infinity,
    NaN,
    isFinite,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
  });
  window.window = window;
  const scripts = [
    'src/shared/clientCatalog.js',
    'src/shared/compactTokens.js',
    'src/shared/currency.js',
    'src/shared/limits/balanceDisplay.js',
    'src/shared/limits/windowLabels.js',
    'src/shared/limits/windowText.js',
    'src/shared/limits/historyModel.js',
    'src/shared/sessionActivityProviders.js',
    'src/shared/sessionLive.js',
    'src/shared/sessionRealtime.js',
    'src/shared/deviceKind.js',
    'src/shared/fixedPeriodRanges.js',
    'src/shared/sessionGroups.js',
    'app/src/main/assets/model.js',
  ];
  for (const relPath of scripts) {
    const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    vm.runInContext(code, context, { filename: relPath });
  }
  return window;
}

test('v0.101.0: docs/upstream-files.json records valid upstream metadata and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.match(String(meta.upstreamVersion), /^\d+\.\d+\.\d+$/);
  assert.match(String(meta.upstreamCommit), /^[0-9a-f]{40}$/);

  const catalogEntry = meta.files.find((entry) => entry.path === 'src/shared/clientCatalog.js');
  assert.ok(catalogEntry);
  assert.equal(catalogEntry.sourceCommit, '6d13b00bd59c944471620e9bb26a7e2b83baefcb');

  const fixedRangeEntry = meta.files.find((entry) => entry.path === 'src/shared/fixedPeriodRanges.js');
  assert.ok(fixedRangeEntry);
  assert.equal(fixedRangeEntry.sourceCommit, '61032c03ae283bc09e393624b9046a747d91c403');
  assert.equal(fixedRangeEntry.sourcePath, 'src/electron/renderer/fixedPeriodRanges.js');

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

for (const [label, getApis] of [
  ['CommonJS', () => ({ M: MonitorModel, fpr: fixedPeriodRanges })],
  ['Browser VM', () => {
    const win = loadBrowserBundle();
    return {
      M: win.MonitorModel,
      fpr: win.TokenMonitorFixedPeriodRanges,
    };
  }],
]) {
  test(`v0.101.0 (${label}): nextDeviceDayBoundary handles explicit endsAt and timezone DST boundaries`, () => {
    const { fpr } = getApis();
    const now = Date.parse('2026-11-01T10:00:00Z');
    assert.equal(
      fpr.nextDeviceDayBoundary({ periodWindows: { today: { endsAt: '2026-11-02T05:00:00Z' } } }, now),
      Date.parse('2026-11-02T05:00:00Z'),
    );
    const dstBoundary = fpr.nextDeviceDayBoundary({
      periodWindows: { timeZone: 'America/New_York' },
    }, Date.parse('2026-11-01T06:00:00Z'));
    // 2026-11-01 is fall-back day in America/New_York (EDT->EST); next midnight is 2026-11-02T05:00:00Z.
    assert.equal(dstBoundary, Date.parse('2026-11-02T05:00:00Z'));
  });

  test(`v0.101.0 (${label}): resolveAllTimeProjects merges recovered projects and preserves incomplete guards (#1726)`, () => {
    const { M } = getApis();
    const revA = 'a'.repeat(64);
    const revB = 'b'.repeat(64);
    const stats = {
      allTimeProjectRevisions: { 'dev-a': revA, 'dev-b': revB },
      projectsIncomplete: true,
      periods: {
        allTime: {
          totalTokens: 1500,
          projects: {
            '/repo/shared': { label: 'shared', tokens: 100, costUsd: 0.1, clients: { codex: 100 }, models: { 'gpt-5': 100 } },
          },
        },
      },
      devices: [
        {
          deviceId: 'dev-a',
          projectsEnabled: true,
          allTimeProjectsOmitted: true,
          periods: { allTime: { totalTokens: 900 } },
        },
        {
          deviceId: 'dev-b',
          projectsEnabled: true,
          allTimeProjectsOmitted: true,
          periods: { allTime: { totalTokens: 500 } },
        },
      ],
    };

    const loadingRes = plain(M.resolveAllTimeProjects(stats, { loading: true, devices: null }));
    assert.equal(loadingRes.status, 'loading');
    assert.equal(loadingRes.pendingCount, 2);
    assert.equal(loadingRes.projectedStats.projectsIncomplete, true);

    const readyRes = plain(M.resolveAllTimeProjects(stats, {
      loading: false,
      devices: {
        'dev-a': {
          revision: revA,
          projects: {
            '/repo/shared': { label: 'shared', tokens: 600, costUsd: 0.6, unpricedTokens: 50, clients: { claude: 600 }, models: { 'claude-4': 600 } },
            __proto__: { tokens: 999999 },
          },
        },
        'dev-b': {
          revision: revB,
          projects: {
            '/repo/solo': { label: 'solo', tokens: 500, costUsd: 0.5 },
          },
        },
      },
    }));
    assert.equal(readyRes.status, 'ready');
    assert.equal(readyRes.recoveredCount, 2);
    assert.equal(readyRes.projectedStats.projectsIncomplete, false);
    assert.equal(readyRes.projectedStats.periods.allTime.projects['/repo/shared'].tokens, 700);
    assert.equal(readyRes.projectedStats.periods.allTime.projects['/repo/shared'].costUsd, 0.7);
    assert.equal(readyRes.projectedStats.periods.allTime.projects['/repo/solo'].tokens, 500);
    assert.equal(Object.hasOwn(readyRes.projectedStats.periods.allTime.projects, '__proto__'), false);
    assert.equal(readyRes.projectedStats.devices[0].allTimeProjectsOmitted, false);

    // Device with projectsEnabled: false and >0 tokens keeps projectsIncomplete true
    const partialStats = {
      ...stats,
      devices: [
        stats.devices[0],
        { deviceId: 'dev-disabled', projectsEnabled: false, periods: { allTime: { totalTokens: 200 } } },
      ],
    };
    const partialRes = plain(M.resolveAllTimeProjects(partialStats, {
      loading: false,
      devices: {
        'dev-a': {
          revision: revA,
          projects: { '/repo/shared': { label: 'shared', tokens: 600, costUsd: 0.6 } },
        },
      },
    }));
    assert.equal(partialRes.status, 'ready');
    assert.equal(partialRes.projectedStats.projectsIncomplete, true);
  });

  test(`v0.101.0 (${label}): sessionToolSubtotal calculates share, sparse costs, and Reasonix subtotal guard (#1710, #1739, #1661)`, () => {
    const { M } = getApis();
    const period = {
      totalTokens: 1000,
      costUsd: 2.0,
      clients: { codex: 250, claude: 750 },
      clientCosts: { codex: 0.5, claude: 1.5 },
      clientUnpricedTokens: { codex: 10 },
    };
    const rows = [
      { kind: 'session', client: 'codex', totalTokens: 250, costUsd: 0.5, unpricedTokens: 10 },
      { kind: 'session', client: 'reasonix', totalTokens: 400, costUsd: 0.8 },
    ];

    const codexSub = plain(M.sessionToolSubtotal(period, rows, 'codex', { incomplete: false }));
    assert.deepEqual(codexSub, {
      client: 'codex',
      tokens: 250,
      cost: 0.5,
      unpriced: 10,
      sharePct: 25,
      count: 1,
    });

    // Reasonix must never sum session rows when missing from period.clients (#1661)
    const reasonixSub = plain(M.sessionToolSubtotal(period, rows, 'reasonix', { incomplete: false }));
    assert.equal(reasonixSub.tokens, null);
    assert.equal(reasonixSub.cost, null);
    assert.equal(reasonixSub.sharePct, null);
    assert.equal(reasonixSub.count, 1);

    // Sparse period fallback sums non-reasonix complete rows when incomplete === false
    const sparsePeriod = { totalTokens: 500, costUsd: 0, clients: {}, clientCosts: {} };
    const sparseRows = [{ client: 'opencode', totalTokens: 125, costUsd: 0 }];
    const openCodeSub = plain(M.sessionToolSubtotal(sparsePeriod, sparseRows, 'opencode', { incomplete: false }));
    assert.equal(openCodeSub.tokens, 125);
    assert.equal(openCodeSub.cost, 0);
    assert.equal(openCodeSub.sharePct, 25);

    // Incomplete session list skips row summing
    const incompleteSub = plain(M.sessionToolSubtotal(sparsePeriod, sparseRows, 'opencode', { incomplete: true }));
    assert.equal(incompleteSub.tokens, null);
    assert.equal(incompleteSub.cost, 0);
  });

  test(`v0.101.0 (${label}): limitWarning separates exhausted (<=0%) from low (<20%) and normal (>=20%) (#1716)`, () => {
    const { M } = getApis();
    assert.equal(M.limitWarning(0), 'exhausted');
    assert.equal(M.limitWarning(-5), 'exhausted');
    assert.equal(M.limitWarning({ percent: 0, remaining: true }), 'exhausted');
    assert.equal(M.limitWarning({ percent: 100, remaining: false }), 'exhausted');
    assert.equal(M.limitWarning(19.9), 'low');
    assert.equal(M.limitWarning({ percent: 18, remaining: true }), 'low');
    assert.equal(M.limitWarning({ percent: 85, remaining: false }), 'low');
    assert.equal(M.limitWarning(20), null);
    assert.equal(M.limitWarning({ percent: 80, remaining: false }), null);
    assert.equal(M.limitWarning({ percent: null, remaining: true }), null);
  });

  test(`v0.101.0 (${label}): Antigravity CLI/ACP context (#1697) & Hermes subagent timing/grouping (#1731)`, () => {
    const { M } = getApis();
    const now = Date.parse('2026-11-30T10:00:00Z');
    const period = {
      sessions: {
        'antigravity:acp-cli': {
          client: 'antigravity',
          sessionId: 'acp-cli',
          title: 'AG CLI ACP Run',
          totalTokens: 5000,
          contextTokens: 48_000,
          contextWindow: 1_000_000,
          lastUsedAt: '2026-11-30T09:59:30Z',
          turnEnded: false,
        },
        'hermes:parent-1': {
          client: 'hermes',
          sessionId: 'parent-1',
          title: 'Hermes Orchestrator',
          totalTokens: 4000,
          costUsd: 0.4,
          lastUsedAt: '2026-11-30T09:58:00Z',
        },
        'hermes:child-1': {
          client: 'hermes',
          sessionId: 'child-1',
          parentClient: 'hermes',
          parentSessionId: 'parent-1',
          title: 'Hermes Worker',
          totalTokens: 1200,
          costUsd: 0.12,
          lastUsedAt: '2026-11-30T09:59:00Z',
        },
      },
    };
    const rows = plain(M.sessions(period, '', { sortBy: 'recent' }));
    assert.equal(rows.length, 2);
    const hermesGroup = rows.find((r) => r.client === 'hermes');
    assert.equal(hermesGroup.totalTokens, 5200);
    assert.equal(hermesGroup.subagentCount, 1);
    assert.equal(hermesGroup.lastUsedAt, '2026-11-30T09:59:00Z');

    const stats = { periods: { today: period }, devices: [{ deviceId: 'pc', periods: { today: period } }] };
    const detail = plain(M.sessionDetail(stats, 'antigravity:acp-cli', { period: 'today', now }));
    assert.equal(detail.context.contextTokens, 48_000);
    assert.equal(detail.context.contextWindow, 1_000_000);
  });
}

test('v0.101.0: allTimeProjectsState reducer tracks revisions, stale requestIds, and lifecycle pause', async () => {
  const {
    needsAllTimeProjects,
    allTimeProjectsStatsSignature,
    createInitialAllTimeProjectsState,
    beginAllTimeProjectsQuery,
    receiveAllTimeProjectsResult,
    pauseAllTimeProjectsLoading,
  } = await import('../../ui/src/allTimeProjectsState.js');

  const rev = 'c'.repeat(64);
  const stats = {
    allTimeProjectRevisions: { pc1: rev },
    devices: [{ deviceId: 'pc1', allTimeProjectsOmitted: true, projectsEnabled: true }],
  };
  assert.equal(needsAllTimeProjects(stats), true);
  const sig = allTimeProjectsStatsSignature(stats);
  assert.ok(sig.includes(rev));

  let state = createInitialAllTimeProjectsState();
  state = beginAllTimeProjectsQuery(state, {
    requestId: 'atp-1',
    signature: sig,
    revisions: stats.allTimeProjectRevisions,
  });
  assert.equal(state.loading, true);

  const ignored = receiveAllTimeProjectsResult(state, {
    requestId: 'atp-stale',
    devices: { pc1: { revision: rev, projects: { a: { tokens: 1 } } } },
  });
  assert.equal(ignored.loading, true);

  state = receiveAllTimeProjectsResult(state, {
    requestId: 'atp-1',
    devices: { pc1: { revision: rev, projects: { a: { label: 'a', tokens: 10 }, __proto__: { tokens: 9 } } } },
  });
  assert.equal(state.loading, false);
  assert.equal(state.devices.pc1.projects.a.tokens, 10);
  assert.equal(Object.hasOwn(state.devices.pc1.projects, '__proto__'), false);

  const restarted = beginAllTimeProjectsQuery(state, { requestId: 'atp-2', signature: sig });
  assert.equal(pauseAllTimeProjectsLoading(restarted).loading, false);
});
