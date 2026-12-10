import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import de from '../locales/de.json';
import en from '../locales/en.json';
import { compileDesign, designOfTheme, newDesign } from './design.js';
import { DESIGN_SECTIONS } from './options.js';

const ROOT = resolve(import.meta.dirname, '../../../..');
const stylesheets = [
  'src/styles.css',
  'src/lib/zobel/messenger-look.css',
  'src/lib/zobel/sable-fixes.css',
  'src/lib/zobel/glass-look.css',
  'src/lib/zobel/liquid-glass.css',
].map((path) => readFileSync(resolve(ROOT, path), 'utf8'));

function text(locale: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      (locale as { zobel: { designer: unknown } }).zobel.designer
    );
}

const options = DESIGN_SECTIONS.flatMap((section) => section.options);

describe('everything the design editor offers', () => {
  test('is a lot, and each variable only once', () => {
    expect(options.length).toBeGreaterThan(200);
    expect(new Set(options.map((option) => option.token)).size).toBe(options.length);
  });

  test('is a variable the app really uses', () => {
    const unknown = options.filter(
      (option) => !stylesheets.some((css) => css.includes(`--${option.token}`))
    );
    expect(unknown.map((option) => option.token)).toEqual([]);
  });

  test('has a name in English and German', () => {
    for (const locale of [en, de]) {
      for (const section of DESIGN_SECTIONS) {
        expect(typeof text(locale, section.label), section.label).toBe('string');
        expect(typeof text(locale, section.hint), section.hint).toBe('string');
        for (const option of section.options) {
          expect(typeof text(locale, option.label), option.token).toBe('string');
          if (option.state) expect(typeof text(locale, option.state), option.token).toBe('string');
        }
      }
    }
  });
});

test("CSS of one's own goes along with the design", () => {
  const design = newDesign('light', 'Mine');
  design.css = '.room-row { letter-spacing: 0.02em; }';
  design.values['my-own-gap'] = '3px';
  const css = compileDesign(design);
  expect(css).toContain('.room-row { letter-spacing: 0.02em; }');
  expect(css).toContain('--my-own-gap: 3px;');
  expect(designOfTheme(css)).toEqual(design);
});
