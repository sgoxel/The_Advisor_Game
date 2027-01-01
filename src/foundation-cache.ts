/**
 * Durable browser storage for immutable, SEED-derived world foundations (WP-S009-006-001).
 *
 * The cache is an OPTIMIZATION ONLY. Nothing here is allowed to become a second
 * authority for world truth: every read is keyed by the accepted Campaign SEED,
 * a foundation family and a generator version, and every payload carries a
 * content digest that must match the bytes actually read back. A missing,
 * stale, corrupt, quota-evicted or disabled entry always resolves to
 * `undefined`, and the caller regenerates the foundation deterministically.
 *
 * This persistent target (up to 1,000,000,000 bytes of browser storage) is
 * deliberately separate from the combined application CPU+GPU runtime ceiling
 * owned by WP-S009-003-001.
 */

export type FoundationFamily = "settlements";

export type FoundationKey = {
  readonly seed: string;
  readonly family: FoundationFamily | string;
  readonly version: string;
};

/** Persistent browser-storage target from the WP (independent of runtime memory). */
export const FOUNDATION_STORAGE_TARGET_BYTES = 1_000_000_000;

export function foundationStorageKey(key: FoundationKey): string {
  return `${key.seed}|${key.family}|${key.version}`;
}

/**
 * Canonical JSON: object keys are sorted so a payload hashes identically after
 * an IndexedDB structured-clone round trip or a JSON transport.
 */
export function canonicalJson(value: unknown): string {
  const seen = new Set<object>();
  const walk = (input: unknown): string => {
    if (input === null || input === undefined) return "null";
    const type = typeof input;
    if (type === "number") return Number.isFinite(input as number) ? String(input) : "null";
    if (type === "boolean" || type === "string") return JSON.stringify(input);
    if (type === "function" || type === "symbol") return "null";
    if (Array.isArray(input)) return `[${input.map(walk).join(",")}]`;
    const object = input as Record<string, unknown>;
    if (seen.has(object)) throw new Error("canonicalJson: cyclic value");
    seen.add(object);
    const keys = Object.keys(object).sort();
    const body = keys.filter((key) => object[key] !== undefined).map((key) => `${JSON.stringify(key)}:${walk(object[key])}`).join(",");
    seen.delete(object);
    return `{${body}}`;
  };
  return walk(value);
}

/** Two independent FNV-1a lanes; stable across engines and restarts. */
export function foundationDigest(value: unknown): string {
  const text = canonicalJson(value);
  let a = 2166136261;
  let b = 3166136261;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b ^ (code + 31 * index), 2246822519);
  }
  return `${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}`;
}

/** Byte cost of a stored payload, measured on the canonical text. */
export function foundationBytes(value: unknown): number {
  return canonicalJson(value).length;
}

export type StoredFoundation<T = unknown> = {
  readonly key: string;
  readonly seed: string;
  readonly family: string;
  readonly version: string;
  readonly digest: string;
  readonly bytes: number;
  readonly savedAt: number;
  readonly payload: T;
};

/** Optional immutable binary representation. Existing JSON families keep
 * their exact canonical digest and accounting contract. */
export type FoundationCodec<T> = Readonly<{
 measure:(payload:T)=>Readonly<{digest:string;bytes:number}>;
}>;
export type FoundationBackend = {
  read(key: string): Promise<unknown>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  list(): Promise<string[]>;
  /** Native transactional quota capability: no payload scan for a steady write. */
  putBounded?(key:string,value:unknown,maxBytes:number):Promise<boolean>;
  measureStats?():Promise<{entries:number;bytes:number}|undefined>;
  readonly durable: boolean;
};

/** In-memory backend: unit tests and a safe fallback when IndexedDB is unavailable. */
export function createMemoryBackend(): FoundationBackend {
  const records = new Map<string, unknown>();
  return {
    durable: false,
    async read(key) { return records.get(key); },
    async write(key, value) { records.set(key, value); },
    async remove(key) { records.delete(key); },
    async list() { return [...records.keys()]; },
  };
}

type IndexedDbFactory = () => IDBFactory | undefined;

/**
 * IndexedDB backend. Every failure mode (no API, private mode, blocked upgrade,
 * quota) degrades to a no-op so startup can never hang or crash on storage.
 */
export function createIndexedDbBackend(
  databaseName = "advisor-world-foundations",
  storeName = "foundations",
  factory: IndexedDbFactory = () => (typeof indexedDB === "undefined" ? undefined : indexedDB),
): FoundationBackend {
  // Same database and same payload store/keys. Version 2 adds only derived
  // metadata; the shared readwrite scope serializes updates across workers.
  const metaName=storeName+"-quota-v2",summaryKey="\u0000summary",metaKey=(key:string)=>"\u0001"+key;
  type Meta={key:string;bytes:number;savedAt:number;check:string};
  type Summary={bytes:number;entries:number;check:string};
  const nonnegative=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
  const makeMeta=(key:string,value:unknown):Meta=>{
    const record=(value&&typeof value==="object"?value:{}) as Partial<StoredFoundation>;
    const bytes=nonnegative(record.bytes)?record.bytes:0,savedAt=Number.isFinite(record.savedAt)?record.savedAt!:0;
    return {key,bytes,savedAt,check:foundationDigest([key,bytes,savedAt])};
  };
  const goodMeta=(v:unknown):v is Meta=>{
    const m=v as Meta|undefined;
    return !!m&&typeof m.key==="string"&&nonnegative(m.bytes)&&Number.isFinite(m.savedAt)&&m.check===foundationDigest([m.key,m.bytes,m.savedAt]);
  };
  const makeSummary=(bytes:number,entries:number):Summary=>({bytes,entries,check:foundationDigest([bytes,entries])});
  const goodSummary=(v:unknown):v is Summary=>{
    const m=v as Summary|undefined;
    return !!m&&nonnegative(m.bytes)&&nonnegative(m.entries)&&m.check===foundationDigest([m.bytes,m.entries]);
  };
  // A v1 migration or rare corruption repair scans the payload store once.
  // Never rewrite or retire old records during migration; metadata is derived.
  const rebuildLedger=(payload:IDBObjectStore,meta:IDBObjectStore,done:(s:Summary)=>void)=>{
    let bytes=0,entries=0;meta.clear();
    const request=payload.openCursor();
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor){const summary=makeSummary(bytes,entries);meta.put(summary,summaryKey);done(summary);return;}
      const row=makeMeta(String(cursor.primaryKey),cursor.value);
      bytes+=row.bytes;entries++;
      if(!nonnegative(bytes)){payload.transaction.abort();return;}
      meta.put(row,metaKey(row.key));cursor.continue();
    };
  };
  let opening: Promise<IDBDatabase | undefined> | undefined;
  const open = (): Promise<IDBDatabase | undefined> => {
    opening ??= new Promise((resolve) => {
      let idb: IDBFactory | undefined;
      try { idb = factory(); } catch { resolve(undefined); return; }
      if (!idb) { resolve(undefined); return; }
      let request: IDBOpenDBRequest;
      try { request = idb.open(databaseName, 2); } catch { resolve(undefined); return; }
      let blocked=false;
      request.onupgradeneeded = () => {
        const db=request.result,tx=request.transaction!;
        if(blocked){tx.abort();return;}
        try{
          if(!db.objectStoreNames.contains(storeName))db.createObjectStore(storeName);
          if(!db.objectStoreNames.contains(metaName))db.createObjectStore(metaName);
          rebuildLedger(tx.objectStore(storeName),tx.objectStore(metaName),()=>{});
        }catch{tx.abort();}
      };
      request.onsuccess = () => {
        const db=request.result;if(blocked){db.close();return;}
        db.onversionchange=()=>{db.close();opening=undefined;};
        db.onclose=()=>{opening=undefined;};resolve(db);
      };
      request.onerror = () => resolve(undefined);
      request.onblocked = () => {blocked=true;resolve(undefined);};
    });
    return opening;
  };
  const run = async <R>(work: (store: IDBObjectStore) => IDBRequest<R>): Promise<R | undefined> => {
    const db = await open();
    if (!db) return undefined;
    return new Promise<R | undefined>((resolve) => {
      try{
        const tx=db.transaction(storeName,"readonly"),request=work(tx.objectStore(storeName));
        tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>resolve(undefined);
      }catch{resolve(undefined);}
    });
  };
  type Mutation={key:string;value:unknown;maxBytes:number;remove?:false}|{key:string;remove:true};
  const mutate=async(op:Mutation):Promise<boolean>=>{
    const incoming=op.remove?undefined:makeMeta(op.key,op.value);
    if(!op.remove&&incoming&&(!nonnegative(op.maxBytes)||incoming.bytes>op.maxBytes))return false;
    const db=await open();if(!db)return false;
    return new Promise<boolean>(resolve=>{
      let tx:IDBTransaction;
      try{tx=db.transaction([storeName,metaName],"readwrite");}catch{resolve(false);return;}
      tx.oncomplete=()=>resolve(true);tx.onabort=()=>resolve(false);
      // Do NOT preventDefault on request errors: the whole transaction must
      // abort, including any eviction queued before a quota/clone failure.
      const payload=tx.objectStore(storeName),meta=tx.objectStore(metaName);
      const finish=(summary:Summary,old:Meta|undefined,repaired:boolean)=>{
        let bytes=summary.bytes-(old?.bytes??0),entries=summary.entries-(old?1:0);
        if(!nonnegative(bytes)||!nonnegative(entries)){tx.abort();return;}
        if(op.remove){payload.delete(op.key);meta.delete(metaKey(op.key));meta.put(makeSummary(bytes,entries),summaryKey);return;}
        const row=incoming!;
        const put=()=>{
          // A synchronous DataCloneError can be raised inside this IDB callback.
          // Abort explicitly so queued evictions roll back without a page error.
          try{payload.put(op.value,op.key);meta.put(row,metaKey(op.key));meta.put(makeSummary(bytes+row.bytes,entries+1),summaryKey);}
          catch{tx.abort();}
        };
        if(bytes+row.bytes<=op.maxBytes){put();return;}
        // Overflow only: small metadata scan, with the original eviction
        // comparison. No payload-body reads on a normal save or eviction.
        const all=meta.getAll();all.onsuccess=()=>{
          const candidates=all.result.filter(goodMeta).filter(m=>m.key!==op.key);
          if(candidates.length!==entries||candidates.reduce((n,m)=>n+m.bytes,0)!==bytes){
            if(repaired){tx.abort();return;}
            rebuildLedger(payload,meta,()=>read(true));return;
          }
          candidates.sort((a,b)=>a.savedAt-b.savedAt||a.key.localeCompare(b.key));
          for(const m of candidates){if(bytes+row.bytes<=op.maxBytes)break;
            payload.delete(m.key);meta.delete(metaKey(m.key));bytes-=m.bytes;entries--;}
          if(bytes+row.bytes>op.maxBytes){tx.abort();return;}put();
        };
      };
      const read=(repaired=false)=>{
        const l=meta.get(summaryKey),m=meta.get(metaKey(op.key)),pk=payload.getKey(op.key),pc=payload.count(),mc=meta.count();
        // Requests share this transaction and are queued synchronously.
        mc.onsuccess=()=>{
          const summary=l.result,old=m.result,hasPayload=pk.result!==undefined;
          if(!goodSummary(summary)||summary.entries!==pc.result||mc.result!==pc.result+1||
           (old!==undefined&&(!goodMeta(old)||old.key!==op.key))||hasPayload!==(old!==undefined)||
           (old!==undefined&&summary.bytes<old.bytes)){
            if(repaired){tx.abort();return;}
            rebuildLedger(payload,meta,()=>read(true));return;
          }
          finish(summary,old,repaired);
        };
      };
      try{read();}catch{tx.abort();}
    });
  };
  const measureStats=async()=>{
    const db=await open();if(!db)return;
    return new Promise<{entries:number;bytes:number}|undefined>(resolve=>{
      try{
        const tx=db.transaction([storeName,metaName],"readonly"),s=tx.objectStore(metaName).get(summaryKey),c=tx.objectStore(storeName).count();
        tx.onabort=()=>resolve(undefined);
        tx.oncomplete=()=>{const v=s.result;resolve(goodSummary(v)&&v.entries===c.result?{entries:v.entries,bytes:v.bytes}:undefined);};
      }catch{resolve(undefined);}
    });
  };
  return {
    durable: true,
    read: (key) => run<unknown>((store) => store.get(key)),
    write: async (key, value) => {if(!await mutate({key,value,maxBytes:Number.MAX_SAFE_INTEGER}))throw new Error("IndexedDB write failed");},
    putBounded:(key,value,maxBytes)=>mutate({key,value,maxBytes}),
    remove: async (key) => {await mutate({key,remove:true});},
    list: async () => (await run<IDBValidKey[]>((store) => store.getAllKeys()))?.map(String) ?? [],
    measureStats,
  };
}

export type FoundationCacheOptions = {
  readonly maxBytes?: number;
  readonly now?: () => number;
};

export type FoundationCacheStats = {
  readonly durable: boolean;
  readonly entries: number;
  readonly bytes: number;
};

/**
 * Validating, size-bounded store over a backend. A record is only returned when
 * its key, SEED, family, version and content digest all still match.
 */
export class FoundationCache {
  private readonly backend: FoundationBackend;
  private readonly maxBytes: number;
  private readonly now: () => number;
  private lastError: string | undefined;

  constructor(backend: FoundationBackend, options: FoundationCacheOptions = {}) {
    this.backend = backend;
    this.maxBytes = options.maxBytes ?? FOUNDATION_STORAGE_TARGET_BYTES;
    this.now = options.now ?? (() => Date.now());
  }

  get durable() { return this.backend.durable; }
  get storageError() { return this.lastError; }

  /** Returns a payload only if every key and digest check passes. */
  async load<T>(key: FoundationKey, validate?: (payload: T) => boolean,codec?:FoundationCodec<T>): Promise<T | undefined> {
    const storageKey = foundationStorageKey(key);
    let record: unknown;
    try {
      record = await this.backend.read(storageKey);
    } catch (error) {
      this.lastError = `read: ${String(error)}`;
      return undefined;
    }
    if (!record || typeof record !== "object") return undefined;
    const stored = record as Partial<StoredFoundation<T>>;
    if (stored.key !== storageKey || stored.seed !== key.seed || stored.family !== key.family || stored.version !== key.version) return undefined;
    try {
      const measured=codec?.measure(stored.payload as T);
      if (typeof stored.digest !== "string" || stored.digest !== (measured?.digest??foundationDigest(stored.payload))) return undefined;
      if(measured&&stored.bytes!==measured.bytes)return undefined;
      if (validate && !validate(stored.payload as T)) return undefined;
      return stored.payload as T;
    } catch { return undefined; }
  }

  /** Persists a payload; returns false on any quota/backend failure (never throws). */
  async save<T>(key: FoundationKey, payload: T,codec?:FoundationCodec<T>): Promise<boolean> {
    let bytes: number;
    let digest: string;
    try {
      const measured=codec?.measure(payload);
      bytes = measured?.bytes??foundationBytes(payload);
      digest = measured?.digest??foundationDigest(payload);
    } catch (error) {
      this.lastError = `serialize: ${String(error)}`;
      return false;
    }
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > this.maxBytes) return false;
    const record: StoredFoundation<T> = {
      key: foundationStorageKey(key), seed: key.seed, family: key.family, version: key.version,
      digest, bytes, savedAt: this.now(), payload,
    };
    try {
      if(this.backend.putBounded){
        const saved=await this.backend.putBounded(record.key,record,this.maxBytes);
        if(!saved)this.lastError="write: durable transaction did not commit";
        return saved;
      }
      await this.makeRoom(bytes, record.key);
      await this.backend.write(record.key, record);
      return true;
    } catch (error) {
      this.lastError = `write: ${String(error)}`;
      return false;
    }
  }

  async remove(key: FoundationKey): Promise<void> {
    try { await this.backend.remove(foundationStorageKey(key)); } catch { /* ignore */ }
  }

  async stats(): Promise<FoundationCacheStats> {
    let entries = 0;
    let bytes = 0;
    try {
      const summary=await this.backend.measureStats?.();
      if(summary)return {durable:this.backend.durable,...summary};
      for (const storageKey of await this.backend.list()) {
        const record = await this.backend.read(storageKey);
        if (!record || typeof record !== "object") continue;
        entries += 1;
        const size = (record as Partial<StoredFoundation>).bytes;
        if (typeof size === "number" && Number.isFinite(size)) bytes += size;
      }
    } catch { /* ignore */ }
    return { durable: this.backend.durable, entries, bytes };
  }

  /** Deterministic, oldest-first retirement until the incoming record fits. */
  private async makeRoom(incomingBytes: number, incomingKey: string): Promise<void> {
    const candidates: { key: string; bytes: number; savedAt: number }[] = [];
    let total = 0;
    for (const storageKey of await this.backend.list()) {
      if (storageKey === incomingKey) continue;
      const record = await this.backend.read(storageKey);
      if (!record || typeof record !== "object") continue;
      const stored = record as Partial<StoredFoundation>;
      const bytes = typeof stored.bytes === "number" ? stored.bytes : 0;
      total += bytes;
      candidates.push({ key: storageKey, bytes, savedAt: typeof stored.savedAt === "number" ? stored.savedAt : 0 });
    }
    if (total + incomingBytes <= this.maxBytes) return;
    candidates.sort((a, b) => a.savedAt - b.savedAt || a.key.localeCompare(b.key));
    for (const candidate of candidates) {
      if (total + incomingBytes <= this.maxBytes) break;
      await this.backend.remove(candidate.key);
      total -= candidate.bytes;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Settlement foundation family (the one family wired for this WP)     */
/* ------------------------------------------------------------------ */

export const SETTLEMENT_FOUNDATION_VERSION = "settlements-v1";

export type SettlementFoundationPayload = {
  readonly cities: unknown[];
  readonly villages: unknown[];
  readonly cityParents: [string, string][];
  readonly summary: unknown;
};

/** Shape + digest validation; a malformed entry falls back to regeneration. */
export function validateSettlementFoundation(payload: SettlementFoundationPayload): boolean {
  if (!payload || typeof payload !== "object") return false;
  if (!Array.isArray(payload.cities) || !Array.isArray(payload.villages)) return false;
  if (!payload.cities.length || !payload.villages.length) return false;
  if (!Array.isArray(payload.cityParents)) return false;
  if (!payload.summary || typeof payload.summary !== "object") return false;
  for (const place of [...payload.cities, ...payload.villages]) {
    const candidate = place as { id?: unknown; code?: unknown; x?: unknown; z?: unknown; canonicalPosition?: unknown };
    if (typeof candidate.id !== "string" || typeof candidate.code !== "string") return false;
    if (typeof candidate.x !== "number" || typeof candidate.z !== "number") return false;
    if (!candidate.canonicalPosition || typeof candidate.canonicalPosition !== "object") return false;
  }
  return true;
}

let activeCache: FoundationCache | undefined;

/**
 * The cache key for the settlement foundation. SEED and the geography/foundation
 * generator versions are both part of the key, so any generator change
 * invalidates old entries instead of reusing incompatible data.
 */
export function settlementFoundationKey(seed: string, foundationVersion: string): FoundationKey {
  return { seed: `${seed}/${foundationVersion}`, family: "settlements", version: SETTLEMENT_FOUNDATION_VERSION };
}

/** Browser default: IndexedDB when available, otherwise a session-only memory cache. */
export function foundationCache(): FoundationCache {
  activeCache ??= new FoundationCache(createIndexedDbBackend());
  return activeCache;
}

/** Test/embedding hook. */
export function setFoundationCache(cache: FoundationCache | undefined): void {
  activeCache = cache;
}

let hydratedSettlements: SettlementFoundationPayload | undefined;
let settlementsHydrated = false;

/** Set once by the bootstrap before the world modules are imported. */
export function provideHydratedSettlements(payload: SettlementFoundationPayload | undefined): void {
  hydratedSettlements = payload && validateSettlementFoundation(payload) ? payload : undefined;
  settlementsHydrated = true;
}

/**
 * Returns the hydrated foundation at most once per page load, so a later
 * consumer can never silently read a stale object graph twice.
 */
export function takeHydratedSettlements(): SettlementFoundationPayload | undefined {
  if (!settlementsHydrated) return undefined;
  const payload = hydratedSettlements;
  hydratedSettlements = undefined;
  return payload;
}

/** Persists the freshly generated foundation in the background; never blocks startup. */
export function queueSettlementFoundationSave(key: FoundationKey, payload: SettlementFoundationPayload): void {
  const cache = foundationCache();
  const write = () => { void cache.save(key, payload); };
  const idle = (globalThis as { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => void }).requestIdleCallback;
  if (typeof idle === "function") idle(write, { timeout: 4000 });
  else setTimeout(write, 1200);
}
