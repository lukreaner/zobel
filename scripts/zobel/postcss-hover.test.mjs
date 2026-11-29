import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import hoverNeedsAMouse, { withoutHover } from './postcss-hover.mjs';

/** The release workflow runs these tests before it installs anything, so PostCSS may be missing. */
const postcss = (() => {
  try {
    return createRequire(import.meta.url)('postcss');
  } catch {
    return null;
  }
})();
const needsPostcss = { skip: postcss ? false : 'PostCSS is not installed' };

/** Without white space, which PostCSS places as it likes around rules it has moved. */
const squash = (css) => css.replace(/\s+/g, '');

async function run(css) {
  const result = await postcss([hoverNeedsAMouse()]).process(css, { from: undefined });
  return squash(result.css);
}

function same(actual, expected) {
  assert.equal(actual, squash(expected));
}

test('a hover style only applies where the main pointer can hover', needsPostcss, async () => {
  same(
    await run('.btn:hover { background: red; }'),
    '@media (hover: hover) { .btn:hover { background: red; } }'
  );
});

test('other selectors of the same rule keep applying everywhere', needsPostcss, async () => {
  same(
    await run('.btn:hover, .btn:focus-visible { background: red; }'),
    '.btn:focus-visible { background: red; } @media (hover: hover) { .btn:hover { background: red; } }'
  );
});

test('hovering as one way among others leaves the others in place', needsPostcss, async () => {
  assert.equal(
    withoutHover('.row:is(:hover, :focus-within) .more'),
    '.row:is(:focus-within) .more'
  );
  assert.equal(withoutHover('.row:hover .more'), null);
  same(
    await run('.row:is(:hover, :focus-within) { color: red; }'),
    '.row:is(:focus-within) { color: red; } @media (hover: hover) { .row:is(:hover, :focus-within) { color: red; } }'
  );
});

test('a rule that reveals something stays reachable by a tap', needsPostcss, async () => {
  const css = '.media:hover .controls { opacity: 1; }';
  same(await run(css), css);
});

test('rules already guarded for hovering are left as they are', needsPostcss, async () => {
  const css = '@media (any-hover: none) { .btn:hover { scale: 1; } }';
  same(await run(css), css);
});

test('rules without hover are untouched', needsPostcss, async () => {
  const css = '.btn:active { background: red; }';
  same(await run(css), css);
});
