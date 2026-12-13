import { openDB, type DBSchema } from 'idb';
import { unpack, pack, MAX_LOCAL, type ShareLimit, type Index } from './vectors';

interface Database extends DBSchema {
  keys: { key: string; value: CryptoKey };
  vectors: { key: string; value: { iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer } };
}

// Store only hashes, timestamps and vectors. A non-exportable device key protects cached embeddings at rest.
export async function openIndex(owner: string) {
  const db = await openDB<Database>('zobel-clip-v1', 1, {
    upgrade(database) {
      database.createObjectStore('keys');
      database.createObjectStore('vectors');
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
  const additionalData = new TextEncoder().encode(owner);
  const record = await db.get('vectors', owner);
  const snapshot = record
    ? JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: record.iv, additionalData },
            key,
            record.encrypted
          )
        )
      )
    : null;
  let saving = Promise.resolve();
  return {
    ...unpack(owner, snapshot, true),
    save(index: Index, clearedAt: number, share: ShareLimit) {
      const plain = new TextEncoder().encode(
        JSON.stringify(pack(owner, clearedAt, index, share, MAX_LOCAL))
      );
      const write = saving.then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData },
          key,
          plain
        );
        await db.put('vectors', { iv, encrypted }, owner);
      });
      saving = write.catch(() => undefined);
      return write;
    },
    close() {
      void saving.then(() => db.close());
    },
  };
}
