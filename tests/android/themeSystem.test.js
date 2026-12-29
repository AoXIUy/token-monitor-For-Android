'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const stateModule = import('../../ui/src/nativeState.js');

const EXPECTED_THEMES = {
  obsidian: { isLight: false, canvas: '#090C10', navRgb: '9, 12, 16' },
  daylight: { isLight: true, canvas: '#F4F6F9', navRgb: '255, 255, 255' },
  amber: { isLight: false, canvas: '#0D0B09', navRgb: '18, 15, 12' },
  emerald: { isLight: false, canvas: '#060E0C', navRgb: '9, 19, 16' },
  nebula: { isLight: false, canvas: '#090914', navRgb: '13, 13, 29' },
  frost: { isLight: true, canvas: '#EBF1F8', navRgb: '248, 251, 255' },
};

const REQUIRED_TOKENS = [
  '--tm-bg-canvas',
  '--tm-bg-surface',
  '--tm-bg-surface-elevated',
  '--tm-bg-inset',
  '--tm-bg-chrome',
  '--tm-bg-nav',
  '--tm-bg-pill',
  '--tm-bg-dialog',
  '--tm-bg-hero',
  '--tm-border-subtle',
  '--tm-border-default',
  '--tm-border-strong',
  '--tm-border-accent',
  '--tm-text-primary',
  '--tm-text-secondary',
  '--tm-text-muted',
  '--tm-text-subtle',
  '--tm-text-inverse',
  '--tm-accent',
  '--tm-accent-text',
  '--tm-accent-secondary',
  '--tm-focus-ring',
  '--tm-nav-active-bg',
  '--tm-nav-active-text',
  '--tm-success',
  '--tm-warning',
  '--tm-danger',
  '--tm-info',
  '--tm-violet',
  '--tm-chart-grid',
  '--tm-chart-axis',
  '--tm-chart-primary',
  '--tm-chart-input',
  '--tm-chart-input-text',
  '--tm-chart-tooltip-bg',
];

function extractCssBlock(css, selectorPattern) {
  const match = css.match(selectorPattern);
  assert.ok(match, `Missing CSS block matching ${selectorPattern}`);
  const openBrace = css.indexOf('{', match.index);
  assert.ok(openBrace >= 0);
  let depth = 0;
  for (let i = openBrace; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(openBrace + 1, i);
    }
  }
  throw new Error(`Unterminated CSS block for ${selectorPattern}`);
}

test('theme allowlist, sanitization, polarity, and auto resolution stay consistent', async () => {
  const {
    THEME_IDS,
    THEME_PREFERENCES,
    DEFAULT_THEME_PREFERENCE,
    sanitizeThemePreference,
    resolveThemeId,
    isLightTheme,
  } = await stateModule;

  assert.equal(DEFAULT_THEME_PREFERENCE, 'obsidian');
  assert.deepEqual([...THEME_IDS], Object.keys(EXPECTED_THEMES));
  assert.deepEqual([...THEME_PREFERENCES], [...Object.keys(EXPECTED_THEMES), 'auto']);

  for (const [id, spec] of Object.entries(EXPECTED_THEMES)) {
    assert.equal(sanitizeThemePreference(id), id);
    assert.equal(sanitizeThemePreference(`  ${id.toUpperCase()}  `), id);
    assert.equal(resolveThemeId(id, true), id);
    assert.equal(resolveThemeId(id, false), id);
    assert.equal(isLightTheme(id), spec.isLight);
  }

  assert.equal(sanitizeThemePreference('auto'), 'auto');
  assert.equal(sanitizeThemePreference(' AUTO '), 'auto');
  assert.equal(resolveThemeId('auto', true), 'obsidian');
  assert.equal(resolveThemeId('auto', false), 'daylight');

  for (const invalid of [null, undefined, '', 'dark', 'light', 'midnight', 42, {}, []]) {
    assert.equal(sanitizeThemePreference(invalid), 'obsidian');
    assert.equal(resolveThemeId(invalid, false), 'obsidian');
  }

  // Verify themes.ts catalog defines all 6 presets with matching canvas hexes & polarity
  const themesTs = fs.readFileSync(path.join(ROOT, 'ui/src/utils/themes.ts'), 'utf8');
  for (const [id, spec] of Object.entries(EXPECTED_THEMES)) {
    assert.match(themesTs, new RegExp(`id:\\s*'${id}'`), `themes.ts missing catalog entry for ${id}`);
    assert.match(themesTs, new RegExp(`canvas:\\s*'${spec.canvas}'`, 'i'), `themes.ts canvas mismatch for ${id}`);
  }
  assert.match(themesTs, /dataset\.theme\s*=\s*resolvedId/);
  assert.match(themesTs, /dataset\.colorMode\s*=\s*colorMode/);
  assert.match(themesTs, /tm-color-scheme/);
});

test('index.css defines all 6 theme blocks, required tokens, literal ::backdrop rules, and WebView guards', () => {
  const css = fs.readFileSync(path.join(ROOT, 'ui/src/index.css'), 'utf8');

  for (const [id, spec] of Object.entries(EXPECTED_THEMES)) {
    const themeBlock = extractCssBlock(css, new RegExp(`:root\\[data-theme="${id}"\\]\\s*\\{`));
    const expectedScheme = spec.isLight ? 'light' : 'dark';
    assert.match(themeBlock, new RegExp(`color-scheme:\\s*${expectedScheme};`), `${id} must set color-scheme: ${expectedScheme}`);
    assert.match(
      themeBlock,
      new RegExp(`--tm-bg-canvas:\\s*${spec.canvas};`, 'i'),
      `${id} canvas hex must match native ThemePolicy`,
    );
    assert.match(
      themeBlock,
      new RegExp(`--tm-bg-nav:\\s*rgba\\(${spec.navRgb},`),
      `${id} --tm-bg-nav RGB must match native ThemePolicy navBarColor`,
    );
    for (const token of REQUIRED_TOKENS) {
      assert.ok(themeBlock.includes(`${token}:`), `${id} is missing CSS token ${token}`);
    }

    const backdropBlock = extractCssBlock(
      css,
      new RegExp(`:root\\[data-theme="${id}"\\]\\s+\\.tm-dialog::backdrop\\s*\\{`),
    );
    assert.match(backdropBlock, /background:\s*rgba\(/, `${id} ::backdrop must define a literal rgba background`);
    assert.equal(backdropBlock.includes('var('), false, `${id} ::backdrop must not use var() (Chromium 111-121 bug)`);
  }

  // Zero-FOUC startup rule & search clear button guard
  assert.match(css, /html:not\(\[data-theme\]\)\s+body\s*\{[^}]*background-color:\s*transparent;/);
  assert.match(css, /::-webkit-search-cancel-button/);

  // No nested backdrop-filter on .glass-pill-bar (used inside .tm-chrome-bar)
  const pillBarBlock = extractCssBlock(css, /\.glass-pill-bar\s*\{/);
  assert.equal(pillBarBlock.includes('backdrop-filter'), false, '.glass-pill-bar must not apply nested backdrop-filter');

  // Desktop Whisper-Glass primitives must remain defined
  for (const selector of [
    /\.tm-brand-sigma\s*\{/,
    /\.tm-feathered-list\s*>\s*\*\s*\+\s*\*\s*\{/,
    /\.tm-kpi-capsule\s*\{/,
    /\.tm-seg-track\s*\{/,
    /\.tm-seg-indicator\s*\{/,
    /\.tm-meter-track\s*\{/,
    /\.tm-meter-fill\s*\{/,
    /\.font-display-tabular\s*\{/,
    /\.bottom-nav\s*\{[^}]*background-color:\s*var\(--tm-bg-nav\);/,
  ]) {
    assert.match(css, selector, `index.css must define desktop Whisper-Glass rule ${selector}`);
  }

  // Tabular numerals also use lining-nums to prevent vertical baseline jitter
  assert.match(css, /\.font-mono-tabular\s*\{[^}]*font-variant-numeric:\s*tabular-nums lining-nums;/);
  assert.match(css, /\.font-display-tabular\s*\{[^}]*font-variant-numeric:\s*tabular-nums lining-nums;/);

  // Frost hierarchy guard (--tm-text-subtle must be lighter than --tm-text-muted)
  // and daylight active nav text must maintain >= 6:1 contrast on --tm-nav-active-bg
  const hexLuminance = (hex) => {
    const clean = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(clean.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const frostBlock = extractCssBlock(css, /:root\[data-theme="frost"\]\s*\{/);
  const frostMuted = frostBlock.match(/--tm-text-muted:\s*(#[0-9a-fA-F]{6});/)?.[1];
  const frostSubtle = frostBlock.match(/--tm-text-subtle:\s*(#[0-9a-fA-F]{6});/)?.[1];
  assert.ok(frostMuted && frostSubtle, 'frost must define hex --tm-text-muted and --tm-text-subtle');
  assert.ok(
    hexLuminance(frostSubtle) > hexLuminance(frostMuted),
    `frost --tm-text-subtle (${frostSubtle}) must be lighter than --tm-text-muted (${frostMuted})`,
  );

  const daylightBlock = extractCssBlock(css, /:root\[data-theme="daylight"\]\s*\{/);
  const daylightNavText = daylightBlock.match(/--tm-nav-active-text:\s*(#[0-9a-fA-F]{6});/)?.[1];
  assert.ok(daylightNavText, 'daylight must define hex --tm-nav-active-text');
  const navBgLum = hexLuminance('#DFE9F4'); // rgba(29,99,176,0.14) over #FFFFFF
  const navRatio = (navBgLum + 0.05) / (hexLuminance(daylightNavText) + 0.05);
  assert.ok(navRatio >= 6.0, `daylight --tm-nav-active-text contrast (${navRatio.toFixed(2)}) must be >= 6.0`);

  // Polarity-aware client tone rules for light mode
  assert.match(css, /:root\[data-color-mode="light"\]\s+\.tm-tone-sky\s*\{/);
  assert.match(css, /:root\[data-color-mode="light"\]\s+\.tm-tone-emerald\s*\{/);
});

test('index.html preserves strict CSP and exposes #tm-color-scheme meta', () => {
  const html = fs.readFileSync(path.join(ROOT, 'ui/index.html'), 'utf8');
  assert.match(html, /<meta\s+id="tm-color-scheme"\s+name="color-scheme"\s+content="dark">/);
  assert.match(html, /script-src 'self'/);
  assert.equal(/<script(?![^>]*\bsrc=)/i.test(html), false, 'index.html must not contain inline scripts under strict CSP');
});

test('nativeState accepts all 6 themes plus auto, ignores invalid themes, and tracks imeVisibility', async () => {
  const { createInitialState, receiveNativeMessage } = await stateModule;
  let state = createInitialState();

  for (const pref of [...Object.keys(EXPECTED_THEMES), 'auto']) {
    state = receiveNativeMessage(state, { type: 'displayPrefs', theme: pref });
    assert.equal(state.displayPrefs.theme, pref);
  }

  state = receiveNativeMessage(state, { type: 'displayPrefs', theme: 'bogus', systemDark: false });
  assert.equal(state.displayPrefs.theme, 'auto');
  assert.equal(state.systemDark, false);

  state = receiveNativeMessage(state, { type: 'imeVisibility', visible: true });
  assert.equal(state.imeVisible, true);
  state = receiveNativeMessage(state, { type: 'imeVisibility', visible: false });
  assert.equal(state.imeVisible, false);
});

test('AntigravityManagerView avoids hardcoded dark-only sky color overrides', () => {
  const agm = fs.readFileSync(
    path.join(ROOT, 'ui/src/components/AntigravityManagerView.tsx'),
    'utf8',
  );
  assert.equal(/\btext-sky-300\b/.test(agm), false, 'AntigravityManagerView.tsx must use semantic --tm-accent-text instead of text-sky-300');
});

test('theme transition duration is unified at 260ms across index.css and themes.ts without altering base motion duration', () => {
  const css = fs.readFileSync(path.join(ROOT, 'ui/src/index.css'), 'utf8');
  const themesTs = fs.readFileSync(path.join(ROOT, 'ui/src/utils/themes.ts'), 'utf8');

  const rootMotionBlock = extractCssBlock(css, /:root\s*\{/);
  assert.match(rootMotionBlock, /--tm-dur-base:\s*240ms;/, 'Ordinary base motion duration must remain 240ms');
  assert.match(rootMotionBlock, /--tm-dur-theme:\s*260ms;/, 'Theme transition token must be 260ms');

  const themeTransitionBlock = extractCssBlock(
    css,
    /\.tm-theme-transitioning\s+body[\s\S]*?\.tm-theme-transitioning\s+\.tm-meter-track\s*\{/,
  );
  for (const prop of ['background-color', 'border-color', 'color', 'box-shadow']) {
    assert.match(
      themeTransitionBlock,
      new RegExp(`${prop}\\s+var\\(--tm-dur-theme\\)`),
      `.tm-theme-transitioning must transition ${prop} with var(--tm-dur-theme)`,
    );
  }
  assert.equal(
    themeTransitionBlock.includes('var(--tm-dur-base)'),
    false,
    '.tm-theme-transitioning surface colors must not fall back to --tm-dur-base',
  );

  const indicatorTransitionBlock = extractCssBlock(
    css,
    /\.tm-theme-transitioning\s+\.tm-seg-indicator,\s*\.tm-theme-transitioning\s+\.tm-nav-indicator\s*\{/,
  );
  for (const prop of ['background-color', 'border-color', 'color', 'box-shadow']) {
    assert.match(
      indicatorTransitionBlock,
      new RegExp(`${prop}\\s+var\\(--tm-dur-theme\\)`),
      `Indicator theme transition must use var(--tm-dur-theme) for ${prop}`,
    );
  }

  const bottomNavTransitionBlock = extractCssBlock(
    css,
    /\.tm-theme-transitioning\s+\.bottom-nav\s*\{/,
  );
  for (const prop of ['background-color', 'border-color', 'color', 'box-shadow']) {
    assert.match(
      bottomNavTransitionBlock,
      new RegExp(`${prop}\\s+var\\(--tm-dur-theme\\)`),
      `.tm-theme-transitioning .bottom-nav must transition ${prop} with var(--tm-dur-theme)`,
    );
  }

  assert.match(themesTs, /export\s+const\s+THEME_TRANSITION_MS\s*=\s*260;/);
  assert.match(themesTs, /getPropertyValue\('--tm-dur-theme'\)/);
  assert.match(themesTs, /clearThemeTransition/);
  assert.match(themesTs, /else if \(changed \|\| prefersReducedMotion\(\)\)/);
});
