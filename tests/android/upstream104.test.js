const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const MonitorModel = require('../../app/src/main/assets/model.js');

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

test('v0.104.0: docs/upstream-files.json records valid upstream metadata and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.match(String(meta.upstreamVersion), /^\d+\.\d+\.\d+$/);
  assert.match(String(meta.upstreamCommit), /^[0-9a-f]{40}$/);

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

for (const [label, getModel] of [
  ['CommonJS', () => MonitorModel],
  ['Browser VM', () => loadBrowserBundle().MonitorModel],
]) {
  test(`v0.104.0 (${label}): limitAccount resolves Antigravity CLI planLabels overrides, clears, fallbacks, and non-CLI isolation (#1800)`, () => {
    const M = getModel();
    const cliRow = {
      provider: 'antigravity',
      source: 'cli',
      accountKey: 'sha256:ag-cli-1',
      planLabel: 'Stale Hub Plan',
    };
    const oauthRow = {
      provider: 'antigravity',
      source: 'oauth',
      accountKey: 'sha256:ag-oauth-1',
      planLabel: 'Google AI Pro',
    };
    const rpcRow = {
      provider: 'antigravity',
      source: 'rpc',
      accountKey: 'sha256:ag-rpc-1',
      planLabel: 'Local RPC Plan',
    };
    const stats = { devices: [{ deviceId: 'pc-1', hostname: 'Workstation' }] };

    // 1. Live presentation.antigravity.planLabels overrides Hub-projected planLabel on CLI rows.
    const overridden = M.limitAccount(cliRow, stats, 'pc-1', {
      antigravity: {
        labels: { 'sha256:ag-cli-1': 'Main CLI' },
        order: ['sha256:ag-cli-1'],
        planLabels: {
          'sha256:ag-cli-1': 'AI Ultra',
          'sha256:ag-oauth-1': 'Should Not Apply',
          'sha256:ag-rpc-1': 'Should Not Apply',
        },
      },
    });
    assert.equal(overridden.displayName, 'Main CLI');
    assert.equal(overridden.planLabel, 'AI Ultra');

    // 2. Explicit empty string clears stale cached provider.planLabel on CLI rows.
    const cleared = M.limitAccount(cliRow, stats, 'pc-1', {
      antigravity: {
        labels: {},
        order: [],
        planLabels: { 'sha256:ag-cli-1': '' },
      },
    });
    assert.equal(cleared.planLabel, undefined);

    // 3. Absent from planLabels falls back to Hub-projected provider.planLabel.
    const fallback = M.limitAccount(cliRow, stats, 'pc-1', {
      antigravity: { labels: {}, order: [] },
    });
    assert.equal(fallback.planLabel, 'Stale Hub Plan');

    // 4. Non-CLI rows ignore presentation.antigravity.planLabels and keep their own provider.planLabel.
    const presentation = {
      antigravity: {
        labels: {},
        order: [],
        planLabels: {
          'sha256:ag-oauth-1': 'Override OAuth',
          'sha256:ag-rpc-1': 'Override RPC',
        },
      },
    };
    assert.equal(M.limitAccount(oauthRow, stats, 'pc-1', presentation).planLabel, 'Google AI Pro');
    assert.equal(M.limitAccount(rpcRow, stats, 'pc-1', presentation).planLabel, 'Local RPC Plan');
  });

  test(`v0.103.0 (${label}): Antigravity rows without reported quota keep empty windows without placeholder bars (#1784)`, () => {
    const M = getModel();
    for (const status of ['notConfigured', 'unavailable']) {
      const emptyRow = { provider: 'antigravity', status, windows: [] };
      assert.deepEqual(M.limitWindows(emptyRow), []);
      assert.equal(M.limitHasHistory(emptyRow), false);
    }
  });
}

test('v0.104.0: LimitsView and OverviewView consume resolved account.planLabel', () => {
  const limitsSrc = fs.readFileSync(path.join(ROOT, 'ui/src/components/LimitsView.tsx'), 'utf8');
  assert.match(limitsSrc, /const planOrAccountLabel =\s*account\.planLabel \|\|/);
  assert.match(limitsSrc, /account\.planLabel,\s*provider\.accountLabel/);

  const overviewSrc = fs.readFileSync(path.join(ROOT, 'ui/src/components/OverviewView.tsx'), 'utf8');
  assert.match(overviewSrc, /account\.planLabel \|\|\s*account\.regionLabel/);
});
