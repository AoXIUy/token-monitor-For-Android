const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

test('v0.105.0: docs/upstream-files.json records valid upstream metadata and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.match(String(meta.upstreamVersion), /^\d+\.\d+\.\d+$/);
  assert.match(String(meta.upstreamCommit), /^[0-9a-f]{40}$/);

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

test('v0.105.0: native startup theme initialization resolves system scheme before WebView paint (#1831)', () => {
  const mainActivity = fs.readFileSync(
    path.join(ROOT, 'app/src/main/java/com/tokenmonitor/android/MainActivity.java'),
    'utf8',
  );
  assert.match(mainActivity, /ThemePolicy\.Spec\s+initialTheme\s*=\s*ThemePolicy\.resolve\(DisplayPrefs\.theme\(this\),\s*isSystemDark\(\)\)/);
  assert.match(mainActivity, /public String initialDisplayPrefs\(\)/);

  const hookSrc = fs.readFileSync(path.join(ROOT, 'ui/src/hooks/useNativeMonitor.ts'), 'utf8');
  assert.match(hookSrc, /function buildInitialMonitorState\(\)/);
  assert.match(hookSrc, /readInitialNativeDisplayPrefs\(\)/);
  assert.match(hookSrc, /detectBrowserSystemDark\(\)/);
});

test('v0.105.0: App keeps loading wait state while stats are absent instead of reporting unavailable (#1829)', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'ui/src/App.tsx'), 'utf8');
  assert.match(appSrc, /:\s*!stats\s*\?/);
  assert.match(appSrc, /等待 Hub 数据/);
});
