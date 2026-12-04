const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const MonitorModel = require('../../app/src/main/assets/model.js');
const sessionLive = require('../../src/shared/sessionLive.js');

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

test('v0.102.1: docs/upstream-files.json records valid upstream metadata and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.match(String(meta.upstreamVersion), /^\d+\.\d+\.\d+$/);
  assert.match(String(meta.upstreamCommit), /^[0-9a-f]{40}$/);

  const liveEntry = meta.files.find((entry) => entry.path === 'src/shared/sessionLive.js');
  assert.ok(liveEntry);
  assert.equal(liveEntry.sourceCommit, 'cf73a06428023d93652ef0b77c327736df34c474');

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

for (const [label, getApis] of [
  ['CommonJS', () => ({ M: MonitorModel, live: sessionLive })],
  ['Browser VM', () => {
    const win = loadBrowserBundle();
    return { M: win.MonitorModel, live: win.TokenMonitorSessionLive };
  }],
]) {
  test(`v0.102.0 (${label}): sessionStateMarkup emits shared ring and check paths (#1749)`, () => {
    const { M, live } = getApis();
    const html = live.sessionStateMarkup({ spin: 'spin', arc: 'arc', check: 'check', idle: 'idle', waiting: 'waiting' });
    assert.match(html, /<span class="spin"><span class="arc"><svg[^>]*><circle cx="12" cy="12" r="9" pathLength="100"\/><\/svg><\/span><svg class="check"[^>]*><path d="m8\.7 12\.2 2\.1 2\.1 4\.5-4\.6" pathLength="1"\/><\/svg><\/span>/);
    assert.match(html, /<svg class="waiting"[^>]*><path d="M8 5v14M16 5v14" pathLength="1"\/><\/svg>/);
    // Interrupt/ended Claude session metadata settles cleanly to ended (#1457).
    const now = Date.parse('2026-12-01T10:00:00Z');
    const interruptedRow = {
      key: 'claude:c1',
      client: 'claude',
      sessionId: 'c1',
      turnEnded: true,
      lastUsedAt: '2026-12-01T09:59:50Z',
    };
    const interrupted = M.sessionStatus(
      interruptedRow,
      {
        now,
        connected: true,
        foreground: true,
        fetchedAt: now,
        period: 'today',
        stats: {
          devices: [{
            deviceId: 'pc',
            updatedAt: '2026-12-01T10:00:00Z',
            stale: false,
            periods: { today: { sessions: { 'claude:c1': interruptedRow } } },
          }],
        },
      },
    );
    assert.equal(interrupted.state, 'ended');
  });
}

test('v0.102.0: OverviewView exposes model filter with empty-state clear (#1750) and SessionsView renders ring glyphs (#1749)', () => {
  const overviewSrc = fs.readFileSync(path.join(ROOT, 'ui/src/components/OverviewView.tsx'), 'utf8');
  assert.match(overviewSrc, /effectiveBreakdownKind === 'models' && totalRawBreakdownCount > 0/);
  assert.match(overviewSrc, /没有匹配的模型/);
  assert.match(overviewSrc, /data-breakdown-search-clear="true"/);

  const sessionsSrc = fs.readFileSync(path.join(ROOT, 'ui/src/components/SessionsView.tsx'), 'utf8');
  assert.match(sessionsSrc, /data-session-glyph="running"/);
  assert.match(sessionsSrc, /data-session-glyph="ended"/);
  assert.match(sessionsSrc, /data-session-glyph="waiting"/);
});
