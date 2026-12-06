const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const nativeStateModule = import('../../ui/src/nativeState.js');

test('v0.106.0: docs/upstream-files.json pins v0.106.0 and verifies SHA-256 across all shared modules', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/upstream-files.json'), 'utf8'));
  assert.equal(meta.upstreamVersion, '0.106.0');
  assert.equal(meta.upstreamCommit, '21ef1f474176f690d6178853687f6a6dc0cadc0f');

  for (const entry of meta.files) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, entry.path))).digest('hex');
    assert.equal(actual, entry.sha256, `sha256 mismatch for ${entry.path}`);
  }
});

test('v0.106.0: sanitizeHistoryWindows bounds provider keys and window keys safely (#1803)', async () => {
  const { sanitizeHistoryWindows } = await nativeStateModule;
  const oversized = 'x'.repeat(401);
  const input = {
    ' Antigravity ': '  ["weekly"]  ',
    __proto__: 'pollute',
    constructor: 'pollute',
    prototype: 'pollute',
    'bad/key': '["session"]',
    empty: '   ',
    tooLong: oversized,
    ctrl: 'bad\nkey',
    num: 42,
  };
  for (let i = 0; i < 80; i++) input[`prov${i}`] = `["w${i}"]`;

  const clean = sanitizeHistoryWindows(input);
  assert.equal(clean.antigravity, '["weekly"]');
  assert.equal(Object.hasOwn(clean, 'constructor'), false);
  assert.equal(Object.hasOwn(clean, 'prototype'), false);
  assert.equal(Object.hasOwn(clean, 'bad/key'), false);
  assert.equal(Object.hasOwn(clean, 'empty'), false);
  assert.equal(Object.hasOwn(clean, 'tooLong'), false);
  assert.equal(Object.hasOwn(clean, 'ctrl'), false);
  assert.equal(Object.hasOwn(clean, 'num'), false);
  assert.equal(Object.keys(clean).length, 64);
});

test('v0.106.0: LimitsView, QuotaHistoryPreview, and MainActivity wire historyWindows persistence (#1803, #1844)', () => {
  const previewSrc = fs.readFileSync(
    path.join(ROOT, 'ui/src/components/QuotaHistoryPreview.tsx'),
    'utf8',
  );
  assert.match(previewSrc, /preferredWindow\?: string/);
  assert.match(previewSrc, /onSelectWindow\?: \(windowKey: string\) => void/);
  assert.match(previewSrc, /data\?\.windows\.find\(\(row\) => row\.key === preferredWindow\)/);
  assert.match(previewSrc, /onSelectWindow\?\.\(row\.key\)/);

  const limitsSrc = fs.readFileSync(
    path.join(ROOT, 'ui/src/components/LimitsView.tsx'),
    'utf8',
  );
  assert.match(limitsSrc, /preferredWindow=\{preferredHistoryWindow\}/);
  assert.match(limitsSrc, /onSelectWindow=\{\(windowKey\) =>/);

  const mainActivity = fs.readFileSync(
    path.join(ROOT, 'app/src/main/java/com/tokenmonitor/android/MainActivity.java'),
    'utf8',
  );
  assert.match(mainActivity, /sanitizeHistoryWindows\(/);
  assert.match(mainActivity, /\.put\("historyWindows",\s*sanitizeHistoryWindows\(/);
});
