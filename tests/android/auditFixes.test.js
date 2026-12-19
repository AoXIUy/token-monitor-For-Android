'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const { CLIENT_CATALOG } = require('../../src/shared/clientCatalog');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function extractSwitchMap(source, methodSignature) {
  const start = source.indexOf(methodSignature);
  assert.ok(start >= 0, `Missing method ${methodSignature}`);
  const switchStart = source.indexOf('return switch', start);
  assert.ok(switchStart >= 0, `Missing switch in ${methodSignature}`);
  const open = source.indexOf('{', switchStart);
  let depth = 0;
  let end = -1;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  assert.ok(end > open, `Unterminated switch in ${methodSignature}`);
  const body = source.slice(open + 1, end);
  const map = new Map();
  const caseRegex = /case\s+((?:"[^"]*"(?:\s*,\s*)?)+)\s*->\s*([^;]+);/g;
  let match;
  while ((match = caseRegex.exec(body)) !== null) {
    const keys = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const expr = match[2].trim();
    const literal = expr.match(/^"([^"]+)"$/);
    const value = literal ? literal[1] : expr;
    for (const key of keys) map.set(key, value);
  }
  return map;
}

test('F01: WebView CSP allows validated PNG data URIs while blocking remote images and scripts', () => {
  const html = read('ui/index.html');
  const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
  assert.ok(cspMatch, 'ui/index.html must declare Content-Security-Policy');
  const csp = cspMatch[1];
  assert.match(csp, /(?:^|;\s*)default-src 'none'(?:;|$)/);
  assert.match(csp, /(?:^|;\s*)script-src 'self'(?:;|$)/);
  assert.match(csp, /(?:^|;\s*)img-src data:(?:;|$)/);
  assert.match(csp, /(?:^|;\s*)connect-src 'none'(?:;|$)/);
  assert.match(csp, /(?:^|;\s*)frame-src 'none'(?:;|$)/);
  assert.doesNotMatch(csp, /img-src[^;]*(https?:|\*)/);
});

test('F04: Tailwind dark variant is bound to [data-color-mode="dark"] instead of OS prefers-color-scheme', () => {
  const css = read('ui/src/index.css');
  assert.match(
    css,
    /@custom-variant\s+dark\s+\(&:where\(\[data-color-mode="dark"\],\s*\[data-color-mode="dark"\]\s*\*\)\);/,
    'ui/src/index.css must bind @custom-variant dark to [data-color-mode="dark"]'
  );
});

test('F02 & F07: every clientCatalog entry maps identically in WidgetLayoutPolicy.clientLabel and has a clientTone', () => {
  const policyJava = read('app/src/main/java/com/tokenmonitor/android/WidgetLayoutPolicy.java');
  const formattersTs = read('ui/src/utils/formatters.ts');

  const clientMap = extractSwitchMap(policyJava, 'static String clientLabel(String client)');
  const providerMap = extractSwitchMap(policyJava, 'static String providerLabel(String provider, String source)');

  assert.ok(CLIENT_CATALOG.length >= 45, 'Expected full client catalog');
  for (const { id, label } of CLIENT_CATALOG) {
    let resolved = clientMap.get(id);
    if (resolved === undefined) {
      resolved = providerMap.get(id);
      // muse returns `"web".equalsIgnoreCase(source) ? "Muse (Meta)" : "Muse Code"`, where source="" yields "Muse Code".
      if (id === 'muse' && typeof resolved === 'string' && resolved.includes('"Muse Code"')) {
        resolved = 'Muse Code';
      }
    }
    assert.equal(
      resolved,
      label,
      `WidgetLayoutPolicy.clientLabel("${id}") must equal "${label}" instead of falling back or drifting`
    );

    const toneIdx = formattersTs.indexOf('export function clientTone(');
    assert.ok(toneIdx >= 0);
    const toneSection = formattersTs.slice(toneIdx, formattersTs.indexOf('const LIMIT_STATUS_LABELS', toneIdx));
    assert.match(
      toneSection,
      new RegExp(`case\\s+'${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':`),
      `formatters.ts clientTone() is missing explicit brand tone for client "${id}"`
    );
  }

  // Verify every PROVIDER_LABELS entry is covered by WidgetLayoutPolicy.providerLabel.
  const providerBlockMatch = formattersTs.match(/export const PROVIDER_LABELS:\s*Record<string,\s*string>\s*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(providerBlockMatch, 'Missing PROVIDER_LABELS in formatters.ts');
  const providerIds = [...providerBlockMatch[1].matchAll(/^\s*'?([a-z0-9-]+)'?\s*:/gm)].map((m) => m[1]);
  assert.ok(providerIds.length >= 37);
  for (const providerId of providerIds) {
    assert.ok(
      providerMap.has(providerId),
      `WidgetLayoutPolicy.providerLabel() is missing provider "${providerId}"`
    );
  }
});

test('F02 & F05: WidgetGalleryCard and native widgets share quota warning (>80%) and exhausted (>=100%) thresholds and window overrides', () => {
  const gallery = read('ui/src/components/WidgetGalleryCard.tsx');
  assert.match(gallery, /function widgetWindowLabel\(/);
  assert.match(gallery, /provider === 'minimax' && label === 'Video'/);
  assert.match(gallery, /provider === 'notion'/);
  assert.match(gallery, /provider === 'hermes'/);
  assert.match(gallery, /usedPct > 80/);
  assert.match(gallery, /qRow\.pct >= 100/);
  assert.doesNotMatch(gallery, /usedPct >= 85/);
  assert.doesNotMatch(gallery, /qRow\.pct >= 95/);

  const snapshot = read('app/src/main/java/com/tokenmonitor/android/UsageWidgetSnapshot.java');
  assert.match(snapshot, /WidgetLayoutPolicy\.isQuotaWarning\(pct\)/);
  assert.doesNotMatch(snapshot, /pct >= 85/);

  const provider = read('app/src/main/java/com/tokenmonitor/android/UsageWidgetProvider.java');
  assert.match(provider, /WidgetLayoutPolicy\.isQuotaExhausted\(pct\)/);
  assert.match(provider, /WidgetLayoutPolicy\.isQuotaWarning\(pct\)/);
  assert.doesNotMatch(provider, /pct >= 95/);
});

test('F03, F06 & F07: manifest configChanges, dynamic predictive back, static ApprovalStore lock, and foreground/service coordination are wired', () => {
  const manifest = read('app/src/main/AndroidManifest.xml');
  assert.match(
    manifest,
    /android:configChanges="orientation\|screenSize\|smallestScreenSize\|screenLayout\|keyboardHidden\|uiMode"/
  );
  assert.match(manifest, /android:enableOnBackInvokedCallback="true"/);

  const activity = read('app/src/main/java/com/tokenmonitor/android/MainActivity.java');
  assert.match(activity, /public void onConfigurationChanged\(Configuration newConfig\)/);
  assert.match(activity, /public void setBackInterceptEnabled\(boolean enabled\)/);
  assert.match(activity, /unregisterOnBackInvokedCallback/);
  assert.match(activity, /SessionMonitorService\.setForegroundActive\(true\)/);
  assert.match(activity, /SessionMonitorService\.setForegroundActive\(false\)/);
  assert.match(activity, /SessionMonitorService\.ingestForegroundSnapshot\(/);
  assert.doesNotMatch(activity, /getSharedPreferences\("limits-prefs", MODE_PRIVATE\)\.edit\(\)\.putString\("prefs", clean\.toString\(\)\)\.commit\(\)/);

  const approvalStore = read('app/src/main/java/com/tokenmonitor/android/ApprovalStore.java');
  assert.match(approvalStore, /private static final Object LOCK = new Object\(\);/);
  assert.match(approvalStore, /synchronized \(LOCK\)/);
  assert.match(approvalStore, /catch \(Exception ignored\)\s*\{[\s\S]*?return false;/);

  const monitorService = read('app/src/main/java/com/tokenmonitor/android/SessionMonitorService.java');
  assert.match(monitorService, /FOREGROUND_FRESH_MS/);
  assert.match(monitorService, /static void setForegroundActive\(boolean active\)/);
  assert.match(monitorService, /static void ingestForegroundSnapshot\(/);
});
