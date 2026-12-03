import { describe, expect, test } from 'vitest';

import {
  compileDesign,
  contrast,
  derived,
  designOfTheme,
  newDesign,
  readableOn,
  safeValue,
  themeValues,
} from './design.js';
import { parseThemeFile, themeFileMetadata } from '#lib/settings/theme-file.js';

describe('a design from the editor', () => {
  test('starts as Sable looks: nothing worked out until something changes', () => {
    expect(derived(newDesign('dark', 'Mine'))).toEqual({});
    expect(derived(newDesign('light', 'Mine'))).toEqual({});
  });

  test('a new accent shades the whole accent family', () => {
    const design = newDesign('dark', 'Mine');
    design.base.accent = '#ff8800';
    const values = derived(design);
    expect(values['primary-main']).toBe('#ff8800');
    for (const state of ['main-hover', 'main-active', 'container', 'on-container', 'on-main']) {
      expect(values[`primary-${state}`]).toBeDefined();
    }
    expect(values['bg-container']).toBeUndefined();
  });

  test('a new background works out backgrounds, surfaces and the secondary colour', () => {
    const design = newDesign('light', 'Mine');
    design.base.background = '#fdf6e3';
    const values = derived(design);
    expect(values['bg-container']).toBe('#fdf6e3');
    expect(values['surface-container']).toContain('color-mix');
    expect(values['sec-main']).toBeDefined();
    // The accent is shaded against the new background too.
    expect(values['primary-container']).toContain('#fdf6e3');
  });

  test('text on the accent is whichever reads better', () => {
    expect(readableOn('#ffee00', '#ffffff', '#111111')).toBe('#111111');
    expect(readableOn('#202060', '#ffffff', '#111111')).toBe('#ffffff');
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 0);
  });

  test('values set by hand win over worked-out ones', () => {
    const design = newDesign('dark', 'Mine');
    design.base.accent = '#ff8800';
    design.values['primary-main-hover'] = '#123456';
    expect(themeValues(design)['primary-main-hover']).toBe('#123456');
  });

  test('values that could break out of the theme are left out', () => {
    expect(safeValue('#fff; } body { display: none')).toBe(false);
    expect(safeValue('url(https://example.org/x.png)')).toBe(false);
    expect(safeValue('color-mix(in oklab, #fff 20%, #000)')).toBe(true);
    const design = newDesign('dark', 'Mine');
    design.values['bg-container'] = 'red; } * { color: red';
    expect(compileDesign(design)).not.toContain('* { color');
  });

  test('becomes a Sable theme that opens again in the editor', () => {
    const design = newDesign('dark', 'Abend */ mit Sternen');
    design.base.background = '#101018';
    design.roundness = 1.5;
    design.values['zobel-bubble-own'] = '#ff8800';
    const css = compileDesign(design, 'Max');
    const file = parseThemeFile(css, 'fallback');
    expect(file).not.toBe('header');
    expect(typeof file === 'object' && file.kind).toBe('theme');
    const meta = themeFileMetadata(css);
    expect(meta.kind).toBe('dark');
    expect(meta.name).toBe('Abend * / mit Sternen');
    expect(css).toContain('--zobel-bubble-own: #ff8800;');
    expect(css).toContain('--radius: calc(var(--radii-400) * 1.5);');
    expect(designOfTheme(css)).toEqual(design);
  });

  test('a theme of someone else is no design', () => {
    expect(designOfTheme('/* @sable-theme\nname: X\n*/ :root { --primary-main: red; }')).toBeNull();
    expect(designOfTheme('/* @sable-theme\nzobel-design: !!!\n*/')).toBeNull();
  });
});
