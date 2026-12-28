import { openDB, type DBSchema } from 'idb';
import { unpack, pack, MAX_LOCAL, type ShareLimit, type Index } from './vectors';

interface Database extends DBSchema {
  keys: { key: string; value: CryptoKey };
  vectors: { key: string; value: { iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer } };
}

// On quick account switches, the last encrypted write may outlive the old service.
const closing = new Map<string, Promise<void>>();

// CLIP and OCR keep separate databases. Each uses a non-exportable device key per account.
export async function openEncryptedSnapshot(name: string, owner: string) {
  const identity = JSON.stringify([name, owner]);
  await closing.get(identity);
  const db = await openDB<Database>(name, 1, {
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
  const snapshot: unknown = record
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
    snapshot,
    save(value: unknown) {
      const plain = new TextEncoder().encode(JSON.stringify(value));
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
      closing.set(identity, saving);
      void saving.then(() => {
        if (closing.get(identity) === saving) closing.delete(identity);
        db.close();
      });
    },
  };
}

export async function openIndex(owner: string) {
  const db = await openEncryptedSnapshot('zobel-clip-v1', owner);
  return {
    ...unpack(owner, db.snapshot, true),
    save(index: Index, clearedAt: number, share: ShareLimit) {
      return db.save(pack(owner, clearedAt, index, share, MAX_LOCAL));
    },
    close() {
      db.close();
    },
  };
}
