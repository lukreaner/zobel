import { openDB, type DBSchema } from 'idb';
interface Storage extends DBSchema {
  keys: { key: string; value: CryptoKey };
  files: {
    key: [string, string, number];
    value: { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
  };
}

// An explicit download is kept on this device only. The encrypted account document
// carries the reference to the original, never a copy of the binary.
export async function deviceFiles(owner: string) {
  const db = await openDB<Storage>('zobel-collection-files', 1, {
    upgrade(d) {
      d.createObjectStore('keys');
      d.createObjectStore('files');
    },
  });
  const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const tx = db.transaction('keys', 'readwrite');
  const stored = await tx.store.get(owner);
  if (!stored) await tx.store.put(generated, owner);
  await tx.done;
  const key = stored ?? generated;
  function params(id: string, index: number, iv: Uint8Array<ArrayBuffer>) {
    return {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(JSON.stringify([owner, id, index])),
    };
  }
  return {
    close: () => {
      db.close();
    },
    async list() {
      return db.getAllKeys('files', IDBKeyRange.bound([owner], [owner, []]));
    },
    async save(id: string, index: number, bytes: Uint8Array<ArrayBuffer>) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(params(id, index, iv), key, bytes);
      await db.put('files', { iv, data }, [owner, id, index]);
    },
    async read(id: string, index: number) {
      const value = await db.get('files', [owner, id, index]);
      if (!value) throw new Error('Missing local file');
      return new Uint8Array(
        await crypto.subtle.decrypt(params(id, index, value.iv), key, value.data)
      );
    },
    async remove(id: string, index: number) {
      await db.delete('files', [owner, id, index]);
    },
  };
}
