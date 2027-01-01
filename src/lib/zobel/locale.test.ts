import { expect, test } from 'vitest';

import sable from '../../locales/en.json';
import sableGerman from '../../locales/de.json';

import de from './locales/de.json';
import en from './locales/en.json';
import { fillGaps, GAPS, zobelLocale } from './locale.js';

test("a language gets Zobel's own text next to Sable's", () => {
  const bundle = zobelLocale('de', { common: { readReceipts: 'Lesebestätigungen' } });

  expect(bundle).toMatchObject({
    common: { readReceipts: 'Lesebestätigungen' },
    zobel: { seen: 'Gesehen' },
  });
});

test('a language Zobel has no text for is left to fall back to English', () => {
  expect(zobelLocale('fr', { common: { yes: 'Oui' } })).toEqual({ common: { yes: 'Oui' } });
});

test('strings that name the app still use the app name', () => {
  const bundle = zobelLocale('en', { settings: { matrixLinkHandlerAction: 'Use Sable' } });

  expect(bundle.settings.matrixLinkHandlerAction).toBe('Use {{appName}}');
});

test('German has every string English has', () => {
  expect(Object.keys(de.zobel).toSorted()).toEqual(Object.keys(en.zobel).toSorted());
});

test("Zobel's text does not take a name Sable uses", () => {
  expect(Object.keys(en).filter((key) => key in sable)).toEqual([]);
});

test("text Sable's translation lacks is filled in, and only where it lacks it", () => {
  expect(fillGaps({ auth: { welcomeBack: 'Hallo' } }, { auth: { welcome: 'Willkommen' } })).toEqual(
    {
      auth: { welcomeBack: 'Hallo', welcome: 'Willkommen' },
    }
  );
  expect(fillGaps({ auth: { welcome: 'Sables' } }, { auth: { welcome: 'Zobels' } })).toEqual({
    auth: { welcome: 'Sables' },
  });
  const bundle = zobelLocale('de', { calendar: { label: 'Mein Kalender' } });
  expect(bundle.calendar).toMatchObject({ label: 'Mein Kalender', newTitle: 'Neuer Termin' });
});

function leaves(tree: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? leaves(value as Record<string, unknown>, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  );
}

function has(tree: unknown, path: string): boolean {
  let node = tree;
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return true;
}

test('a gap Zobel fills is still one: Sable has the text in English, not yet in German', () => {
  for (const path of leaves(GAPS.de ?? {})) {
    expect(has(sable, path), `${path} is gone from Sable`).toBe(true);
    expect(
      has(sableGerman, path),
      `Sable translates ${path} now: remove it from de-gaps.json`
    ).toBe(false);
  }
});
