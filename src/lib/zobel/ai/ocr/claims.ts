import { openDB, type DBSchema } from 'idb';
import { bytesToBase64 } from '../errors.js';

interface Claims extends DBSchema {
  claims: { key: string; value: true };
}

/**
 * Reserve a potentially billable operation before sending. Keep this marker even after
 * cancellation, a lost response, or removal of the corresponding search index entry.
 */
export async function claimAutomatic(owner: string, key: string): Promise<boolean> {
  if (!owner || !key) throw new Error('Missing OCR claim identity');
  const bytes = new TextEncoder().encode(JSON.stringify([owner, key]));
  const id = bytesToBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
  const db = await openDB<Claims>('zobel-ocr-claims-v1', 1, {
    upgrade(database) {
      database.createObjectStore('claims');
    },
  });
  try {
    // One read/write transaction serializes contenders across tabs. Wait for the
    // commit as well as the request so a failed write cannot authorize an upload.
    const tx = db.transaction('claims', 'readwrite', { durability: 'strict' });
    const insert = async () => {
      if ((await tx.store.getKey(id)) !== undefined) return false;
      await tx.store.add(true, id);
      return true;
    };
    const [claimed] = await Promise.all([insert(), tx.done]);
    return claimed;
  } finally {
    db.close();
  }
}
