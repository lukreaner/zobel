import { deleteDB, openDB } from 'idb';
import { afterEach, expect, test } from 'vitest';
import { pictureKey } from '../vision/vectors';
import { claimAutomatic } from './claims';

const database = 'zobel-ocr-claims-v1';
const owner = '@me:example.org';
const attachment = (position: number | null) =>
  pictureKey('!room:example.org', '$event', position, 'mxc://example.org/photo');

afterEach(async () => {
  await deleteDB(database);
});

test('one concurrent claimant wins across independent IndexedDB connections', async () => {
  const key = await attachment(null);
  const claims = await Promise.all(Array.from({ length: 12 }, () => claimAutomatic(owner, key)));
  expect(claims.filter(Boolean)).toHaveLength(1);
  expect(claims.filter((claimed) => !claimed)).toHaveLength(11);
  // No OCR result was recorded. Even an interrupted upload must not be repeated.
  expect(await claimAutomatic(owner, key)).toBe(false);
});

test('separate accounts and separate positions in the same gallery can each claim once', async () => {
  const first = await attachment(0);
  const second = await attachment(1);
  const claimAll = () =>
    Promise.all([
      claimAutomatic(owner, first),
      claimAutomatic(owner, second),
      claimAutomatic('@other:example.org', first),
    ]);
  expect(await claimAll()).toEqual([true, true, true]);
  expect(await claimAll()).toEqual([false, false, false]);
});

test('only an opaque account-specific digest and a marker survive reopening', async () => {
  const key = await attachment(null);
  expect(await claimAutomatic(owner, key)).toBe(true);
  const db = await openDB(database);
  try {
    expect([...db.objectStoreNames]).toEqual(['claims']);
    const ids: unknown[] = await db.getAllKeys('claims');
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^[a-zA-Z0-9+/]{43}=$/u);
    expect(ids[0]).not.toBe(key);
    expect(await db.getAll('claims')).toEqual([true]);
  } finally {
    db.close();
  }
  expect(await claimAutomatic(owner, key)).toBe(false);
});

test('storage failures propagate instead of granting permission or reporting a duplicate', async () => {
  // A newer incompatible database makes the browser reject the version-1 open.
  const newer = await openDB(database, 2);
  newer.close();
  await expect(claimAutomatic(owner, await attachment(null))).rejects.toMatchObject({
    name: 'VersionError',
  });
});
