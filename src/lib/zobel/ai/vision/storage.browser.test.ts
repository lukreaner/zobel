import { expect, test } from 'vitest';
import { deleteDB } from 'idb';
import { openIndex } from './storage';
import { pictureKey } from './vectors';

test('encrypted records survive reopening but are not shared across local accounts', async () => {
  const owner = '@vision-' + crypto.randomUUID() + ':example.org';
  const key = await pictureKey('!room', '$photo', null, 'source');
  const db = await openIndex(owner);
  const entry = { at: 123, time: 22, data: new Int8Array(512).fill(5) };
  db.index.set(key, entry);
  await db.save(db.index, 0, { count: 250, updated: 1 });
  db.close();
  const restored = await openIndex(owner);
  expect(restored.index.get(key)).toEqual(entry);
  expect(restored.share.count).toBe(250);
  restored.close();
  const other = await openIndex(owner + 'x');
  expect(other.index.size).toBe(0);
  other.close();
  await deleteDB('zobel-clip-v1');
});
