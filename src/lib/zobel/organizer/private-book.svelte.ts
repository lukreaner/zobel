import { fingerprint } from '#lib/settings/fingerprint.js';
import { isRecord } from '#lib/guards.js';
import { readJson, tryWriteJson } from '#lib/platform/local-json.js';
import type { SyncedDocument } from '#lib/settings/account-sync.svelte.js';
import { sealing } from '../sealing.svelte.js';

interface Row<T> {
  id: string;
  revision: number;
  value: T | null;
}

// Each item has its own logical clock. A deletion keeps only the opaque key and revision.
// Deterministic ties also converge after two devices change the same item offline.
function newer<T>(a: Row<T>, b: Row<T>): Row<T> {
  if (a.revision !== b.revision) return a.revision > b.revision ? a : b;
  if (a.value === null || b.value === null) return a.value === null ? a : b;
  return fingerprint(a.value) > fingerprint(b.value) ? a : b;
}

export class PrivateBook<T> {
  owner = $state<string | null>(null);
  storageError = $state(false);
  #rows = $state.raw<Row<T>[]>([]);
  readonly document: SyncedDocument;
  readonly #valid: (input: unknown) => input is T;

  constructor(
    name: string,
    valid: (input: unknown) => input is T,
    private readonly parent?: (value: T) => string | undefined
  ) {
    this.#valid = valid;
    this.document = {
      eventType: 'io.github.lukreaner.zobel.' + name + '.v1',
      sealed: true,
      mergeSealedOnRead: true,
      enabled: () => this.owner !== null && sealing.possible,
      snapshot: () => ({ content: this.#encode(this.#rows) }),
      adopt: (content) => {
        if (content === null) return this.#rows.length === 0;
        const rows = this.#parse(content);
        if (!rows) return false;
        this.#write(this.#merge(this.#rows, rows));
        return true;
      },
      merge: (_base, local, remote) => {
        const a = this.#parse(local);
        const b = this.#parse(remote);
        return a && b ? this.#encode(this.#merge(a, b)) : null;
      },
    };
  }

  #key() {
    return this.document.eventType + ':' + (this.owner ?? '');
  }
  #encode(rows: Row<T>[]) {
    return { v: 1, owner: this.owner, rows };
  }
  #parse(data: unknown): Row<T>[] | null {
    if (
      !this.owner ||
      !isRecord(data) ||
      data.v !== 1 ||
      data.owner !== this.owner ||
      !Array.isArray(data.rows)
    )
      return null;
    const rows: Row<T>[] = [];
    for (const row of data.rows) {
      if (
        !isRecord(row) ||
        typeof row.id !== 'string' ||
        row.id.length > 1500 ||
        typeof row.revision !== 'number' ||
        !Number.isSafeInteger(row.revision) ||
        row.revision < 1 ||
        !(row.value === null || this.#valid(row.value))
      )
        return null;
      rows.push({ id: row.id, revision: row.revision, value: row.value });
    }
    return rows;
  }

  #merge(a: Row<T>[], b: Row<T>[]) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- temporary index for one merge
    const byId = new Map(a.map((r) => [r.id, r]));
    for (const row of b) {
      const known = byId.get(row.id);
      byId.set(row.id, known ? newer(known, row) : row);
    }
    // A concurrent save must not restore the contents of a deleted collection.
    if (this.parent)
      for (const [id, row] of byId) {
        if (!row.value) continue;
        const folder = this.parent(row.value);
        if (folder && byId.get(folder)?.value === null) byId.set(id, { ...row, value: null });
      }
    return [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  }

  #write(rows: Row<T>[]) {
    if (!this.owner) return;
    this.#rows = rows;
    this.storageError = !tryWriteJson(this.#key(), this.#encode(rows));
  }

  use(user: string | null) {
    if (this.owner === user) return;
    this.owner = user;
    this.storageError = false;
    this.#rows = user ? readJson(this.#key(), (data) => this.#parse(data) ?? [], []) : [];
  }

  entries(): { id: string; value: T }[] {
    return this.#rows.flatMap(({ id, value }) => (value === null ? [] : [{ id, value }]));
  }

  get(id: string) {
    return this.#rows.find((r) => r.id === id)?.value ?? undefined;
  }

  update(changes: [string, T | null][]) {
    if (!this.owner) return;
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- temporary revision lookup
    const prior = new Map(this.#rows.map((r) => [r.id, r.revision]));
    const changed = changes.map(([id, value]) => ({
      id,
      value: $state.snapshot(value) as T | null,
      revision: (prior.get(id) ?? 0) + 1,
    }));
    if (this.#parse(this.#encode(changed))) this.#write(this.#merge(this.#rows, changed));
  }

  put(id: string, value: T | null) {
    this.update([[id, value]]);
  }
}
