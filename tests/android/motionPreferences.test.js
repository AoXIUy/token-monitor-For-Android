'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const motionModule = import('../../ui/src/utils/motion.js');

function createMockWindow(initialMatches) {
  let matches = Boolean(initialMatches);
  const listeners = new Set();
  const mql = {
    get matches() {
      return matches;
    },
    addEventListener(type, fn) {
      if (type === 'change') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'change') listeners.delete(fn);
    },
  };
  return {
    win: {
      matchMedia(query) {
        assert.equal(query, '(prefers-reduced-motion: reduce)');
        return mql;
      },
    },
    setReduced(next) {
      matches = Boolean(next);
      for (const fn of listeners) fn({ matches });
    },
    listenerCount() {
      return listeners.size;
    },
  };
}

test('motion helpers return smooth/auto scroll behavior and notify runtime reduced-motion toggles', async () => {
  const {
    prefersReducedMotion,
    getScrollBehavior,
    scrollElementIntoView,
    scrollContainerTo,
    subscribeReducedMotion,
    parseCssDurationMs,
  } = await motionModule;

  const mock = createMockWindow(false);
  assert.equal(prefersReducedMotion(mock.win), false);
  assert.equal(getScrollBehavior(mock.win), 'smooth');

  const intoViewCalls = [];
  const fakeEl = { scrollIntoView: (opts) => intoViewCalls.push(opts) };
  scrollElementIntoView(fakeEl, { block: 'start' }, mock.win);
  assert.deepEqual(intoViewCalls, [{ block: 'start', behavior: 'smooth' }]);

  const scrollToCalls = [];
  const fakeContainer = { scrollTo: (opts) => scrollToCalls.push(opts) };
  scrollContainerTo(fakeContainer, { top: 120 }, mock.win);
  assert.deepEqual(scrollToCalls, [{ top: 120, behavior: 'smooth' }]);

  // Runtime toggle to reduced motion
  const observed = [];
  const unsubscribe = subscribeReducedMotion((val) => observed.push(val), mock.win);
  assert.equal(mock.listenerCount(), 1);
  mock.setReduced(true);
  assert.deepEqual(observed, [true]);
  assert.equal(prefersReducedMotion(mock.win), true);
  assert.equal(getScrollBehavior(mock.win), 'auto');

  scrollElementIntoView(fakeEl, { block: 'nearest' }, mock.win);
  assert.deepEqual(intoViewCalls[1], { block: 'nearest', behavior: 'auto' });

  scrollContainerTo(fakeContainer, { left: 48 }, mock.win);
  assert.deepEqual(scrollToCalls[1], { left: 48, behavior: 'auto' });

  // Fallback when scrollTo is unavailable
  const fallbackBox = { scrollLeft: 0, scrollTop: 0 };
  scrollContainerTo(fallbackBox, { left: 64, top: 32 }, mock.win);
  assert.equal(fallbackBox.scrollLeft, 64);
  assert.equal(fallbackBox.scrollTop, 32);

  mock.setReduced(false);
  assert.deepEqual(observed, [true, false]);
  unsubscribe();
  assert.equal(mock.listenerCount(), 0);

  // Safe defaults when matchMedia is absent
  assert.equal(prefersReducedMotion(null), false);
  assert.equal(getScrollBehavior(null), 'smooth');

  // CSS duration parser
  assert.equal(parseCssDurationMs('260ms', 100), 260);
  assert.equal(parseCssDurationMs('0.26s', 100), 260);
  assert.equal(parseCssDurationMs('0ms', 100), 0);
  assert.equal(parseCssDurationMs('invalid', 260), 260);
  assert.equal(parseCssDurationMs('', 260), 260);
});

test('UI components have zero hardcoded smooth scroll calls and index.css disables all infinite animations under reduce', () => {
  const uiDir = path.join(ROOT, 'ui/src');
  const walk = (dir) => {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) files.push(...walk(full));
      else if (/\.(ts|tsx|js)$/.test(entry.name)) files.push(full);
    }
    return files;
  };

  for (const file of walk(uiDir)) {
    const rel = path.relative(ROOT, file);
    if (rel === 'ui/src/utils/motion.js') continue;
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      src,
      /behavior:\s*['"]smooth['"]/,
      `${rel} must use getScrollBehavior()/scrollElementIntoView()/scrollContainerTo() instead of hardcoded behavior: 'smooth'`,
    );
  }

  const css = fs.readFileSync(path.join(ROOT, 'ui/src/index.css'), 'utf8');
  const reduceStart = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(reduceStart > 0, 'index.css must contain @media (prefers-reduced-motion: reduce)');
  const sessionSpinIndex = css.indexOf('.tm-session-ring--spin svg');
  assert.ok(
    reduceStart > sessionSpinIndex,
    '@media (prefers-reduced-motion: reduce) must appear after .tm-session-ring--spin to override it',
  );
  const reduceSlice = css.slice(reduceStart);
  assert.doesNotMatch(reduceSlice, /animation-iteration-count:\s*infinite/, 'reduce block must not exempt infinite animations');
  assert.match(reduceSlice, /\.animate-spin[\s\S]*?animation:\s*none\s*!important;/);
  assert.match(reduceSlice, /transition-duration:\s*0s\s*!important;/);
  assert.match(reduceSlice, /scroll-behavior:\s*auto\s*!important;/);

  // Verify delayed unmount helpers skip animation timeout under reduced motion
  for (const rel of ['ui/src/components/SessionsView.tsx', 'ui/src/components/SessionConversation.tsx']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /if\s*\(prefersReducedMotion\(\)\)\s*\{\s*setMounted\(false\);/, `${rel} must skip 240ms close delay in reduced-motion mode`);
  }
});
