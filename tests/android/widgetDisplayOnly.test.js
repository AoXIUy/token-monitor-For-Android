'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function listWidgetLayouts() {
  const dir = path.join(ROOT, 'app/src/main/res/layout');
  return fs.readdirSync(dir)
    .filter(name => /widget.*\.xml$/i.test(name))
    .sort()
    .map(name => `app/src/main/res/layout/${name}`);
}

test('all Android widget and preview layouts are strictly display-only with zero buttons', () => {
  const layouts = listWidgetLayouts();
  assert.ok(layouts.length >= 21, `Expected at least 15 prod + 6 preview widget layouts, found ${layouts.length}`);

  for (const rel of layouts) {
    const xml = read(rel);
    assert.doesNotMatch(xml, /<(?:Image)?Button\b/, `${rel} must not contain Button or ImageButton`);
    assert.doesNotMatch(xml, /widget_refresh/, `${rel} must not contain widget_refresh`);
    assert.doesNotMatch(xml, /widget_button|widget_icon_button/, `${rel} must not use button drawables`);
    assert.doesNotMatch(xml, /preview_.*refresh/, `${rel} must not contain preview refresh controls`);
  }
});

test('removed widget button drawables and refresh broadcast actions do not exist', () => {
  const removedDrawables = [
    'app/src/main/res/drawable/widget_button.xml',
    'app/src/main/res/drawable-v31/widget_button.xml',
    'app/src/main/res/drawable/widget_icon_button.xml',
    'app/src/main/res/drawable-v31/widget_icon_button.xml',
    'app/src/main/res/drawable/widget_refresh.xml',
  ];
  for (const rel of removedDrawables) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `${rel} must be deleted`);
  }

  const provider = read('app/src/main/java/com/tokenmonitor/android/UsageWidgetProvider.java');
  assert.doesNotMatch(provider, /REFRESH_USAGE_WIDGET/);
  assert.doesNotMatch(provider, /R\.id\.widget_refresh/);
  assert.doesNotMatch(provider, /getBroadcast/);

  const strings = read('app/src/main/res/values/strings.xml');
  assert.doesNotMatch(strings, /name="widget_refresh"/);
  assert.doesNotMatch(strings, /name="widget_refresh_description"/);
  assert.doesNotMatch(strings, /轻触刷新/);

  const gallery = read('ui/src/components/WidgetGalleryCard.tsx');
  assert.doesNotMatch(gallery, /WidgetRefreshBadge/);
  assert.doesNotMatch(gallery, /RefreshCw/);
  assert.match(gallery, /grid-cols-2 sm:grid-cols-3/);
  assert.match(gallery, /'trend'/);
  assert.match(gallery, /'tools'/);
});

test('all 6 widget providers are registered in AndroidManifest and UsageWidgetProvider', () => {
  const manifest = read('app/src/main/AndroidManifest.xml');
  const provider = read('app/src/main/java/com/tokenmonitor/android/UsageWidgetProvider.java');
  const providers = [
    'UsageWidgetProvider',
    'CompactUsageWidgetProvider',
    'PeriodOverviewWidgetProvider',
    'QuotaWidgetProvider',
    'TrendWidgetProvider',
    'ToolsWidgetProvider',
  ];
  for (const name of providers) {
    assert.match(manifest, new RegExp(`android:name="\\.${name}"`), `AndroidManifest missing ${name}`);
    assert.match(provider, new RegExp(`${name}\\.class`), `UsageWidgetProvider missing ${name}.class wiring`);
  }
});
