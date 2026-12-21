import type { UntilRecord } from './types';

export interface Store {
  get(id: string): Promise<UntilRecord | undefined>;
  put(r: UntilRecord): Promise<void>;
  all(): Promise<UntilRecord[]>;
}

export class MemoryStore implements Store {
  private m = new Map<string, UntilRecord>();
  async get(id: string) {
    const r = this.m.get(id);
    return r ? structuredClone(r) : undefined;
  }
  async put(r: UntilRecord) {
    this.m.set(r.id, structuredClone(r));
  }
  async all() {
    return [...this.m.values()].map((r) => structuredClone(r));
  }
}

const PREFIX = 'rec:';

/** Forge key-value storage. Imported lazily so unit tests never load Forge. */
export async function forgeStore(): Promise<Store> {
  const { kvs, WhereConditions } = await import('@forge/kvs');
  return {
    async get(id) {
      return (await kvs.get<UntilRecord>(PREFIX + id)) ?? undefined;
    },
    async put(r) {
      await kvs.set(PREFIX + r.id, r);
    },
    async all() {
      const out: UntilRecord[] = [];
      let cursor: string | undefined;
      do {
        let q = kvs.query().where('key', WhereConditions.beginsWith(PREFIX)).limit(100);
        if (cursor) q = q.cursor(cursor);
        const res = await q.getMany();
        for (const row of res.results) out.push(row.value as UntilRecord);
        cursor = res.nextCursor;
      } while (cursor);
      return out;
    },
  };
}
