import type { Geometry,TileGeometry } from "./geometry-core.ts";
import type { TileJob } from "./streaming-coverage.ts";
import type { WolfNativeTile } from "./wolf-native-corridor.ts";
import type { Tile } from "./world.ts";

export type NativeEvidenceRevision=Readonly<{
  seed:string;foundation:string;meshRecipe:string;assetRevision:string;worldEpoch:string;
}>;
export type NativeEvidenceLease=Readonly<{
  ticket:number;key:string;revision:NativeEvidenceRevision;job:Readonly<TileJob>;issuedMs:number;deadlineMs:number;
}>;
export type NativeEvidenceReply=Readonly<{
  kind:"detail"|"coverage";jobKey:string;tile:Tile;data?:TileGeometry;error?:string;natural?:Readonly<{replaced:boolean}>;
  /** Trusted scheduler records this worker slot's actual version/seed, not an echo of the lease. */
  workerRevision:NativeEvidenceRevision;
}>;
type Failure="timeout"|"transport"|"malformed-receipt"|"budget";
type Group={
  key:string;tiles:readonly Tile[];bits:Map<string,WolfNativeTile>;bytes:number;failure?:Failure;
  pinned:boolean;consumers:Set<string>;cancelled?:boolean;
};
const hard={queued:3,terminals:4,bytes:4*1024*1024,tileBytes:256*1024,jobMs:30_000,tiles:24};
const layers=["terrain","structures","detail","nature","closeDetail","streetTrees"] as const;
const optional=new Set(["closeDetail","streetTrees"]);
const revisionParts=(r:NativeEvidenceRevision)=>[r.seed,r.foundation,r.meshRecipe,r.assetRevision,r.worldEpoch];
const goodRevision=(r:NativeEvidenceRevision)=>revisionParts(r).every(x=>typeof x==="string"&&x.length>0&&x.length<=160);
const eqTile=(a:Tile,b:Tile)=>a.key===b.key&&a.level===b.level&&a.x===b.x&&a.z===b.z&&
  a.minX===b.minX&&a.minZ===b.minZ&&a.size===b.size;

function canonicalHalo(required:readonly Tile[]){
  if(!required.length||required.length>hard.tiles)return null;
  const ordered:Tile[]=[];
  for(const tile of required){
    if(!tile||typeof tile.key!=="string"||!tile.key.length||tile.key.length>240||tile.size!==2||
      ![tile.level,tile.x,tile.z,tile.minX,tile.minZ].every(Number.isSafeInteger)||
      tile.x<0||tile.z<0||tile.level<0)return null;
    ordered.push(Object.freeze({...tile}));
  }
  ordered.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  return new Set(ordered.map(tile=>tile.key)).size===ordered.length?ordered:null;
}

function copiedCollisionGeometry(raw:TileGeometry,byteLimit:number){
  let bytes=0;
  // Validate/cost before copying; a partial or malformed receipt returns no geometry.
  for(const layer of layers){
    const g=raw[layer];
    if(g===undefined&&optional.has(layer))continue;
    if(!(g?.positions instanceof Float32Array)||!(g.indices instanceof Uint32Array)||
      g.positions.length%3||g.indices.length%3||layer==="terrain"&&!g.indices.length)return null;
    bytes+=g.positions.byteLength+g.indices.byteLength;
    if(bytes>byteLimit)return null;
    for(const i of g.indices)if(i>=g.positions.length/3)return null;
    for(const p of g.positions)if(!Number.isFinite(p))return null;
  }
  const copy:Partial<TileGeometry>={};
  for(const layer of layers){
    const g=raw[layer];if(!g)continue;
    // Collision evidence needs positions/triangle indices only. Preserve exact
    // bytes of those channels, never substitute topology from coverage LOD.
    const piece:Geometry={positions:g.positions.slice(),indices:g.indices.slice(),
      normals:new Float32Array(),colors:new Uint8Array()};
    copy[layer]=Object.freeze(piece);
  }
  return {bytes,geometry:Object.freeze(copy) as TileGeometry};
}

function viewCopy(receipt:WolfNativeTile):WolfNativeTile{
  const geometry:Partial<TileGeometry>={};
  for(const layer of layers){
    const g=receipt.geometry[layer];if(g)geometry[layer]=Object.freeze({...g,positions:g.positions.slice(),indices:g.indices.slice()});
  }
  return Object.freeze({tile:receipt.tile,geometry:Object.freeze(geometry) as TileGeometry,
    nativeAdaptive:receipt.nativeAdaptive});
}

type Limits={maxQueued:number;maxTerminal:number;maxBytes:number;maxTileBytes:number;timeoutMs:number};
const cap=(v:number|undefined,max:number)=>v!==undefined&&Number.isSafeInteger(v)&&v>0?Math.min(v,max):max;

/** Owns requests/leases and exact native receipts, not mesh generation, habitat,
 * renderer or scheduling policy. Edge-trigger on explicit authority requests,
 * released worker slots and receipt arrival. No timer or per-frame queue scan. */
export function createNativeEvidenceCache(initial:NativeEvidenceRevision,options:Partial<Limits>={}){
  const limit={queued:cap(options.maxQueued,hard.queued),terminals:cap(options.maxTerminal,hard.terminals),
    bytes:cap(options.maxBytes,hard.bytes),tileBytes:cap(options.maxTileBytes,hard.tileBytes),jobMs:cap(options.timeoutMs,hard.jobMs)};
  let revision=Object.freeze({...initial}),epoch=0,serial=0,storedBytes=0;
  if(!goodRevision(revision))throw new Error("Missing native evidence revision");
  let active:{lease:NativeEvidenceLease;group:Group;epoch:number;expired:boolean}|undefined;
  const queued=new Map<string,Group>(),terminal=new Map<string,Group>();
  const drop=(g:Group)=>{storedBytes-=g.bytes;g.bytes=0;g.bits.clear()};
  const evictOldest=()=>{
    const first=terminal.entries().next();
    if(first.done)return false;
    const [key,g]=first.value;terminal.delete(key);drop(g);return true;
  };
  const finish=(g:Group,failure?:Failure)=>{
    queued.delete(g.key);
    if(failure){drop(g);g.failure=failure}
    while(terminal.size>=limit.terminals)evictOldest();
    terminal.set(g.key,g);
  };
  const touch=(g:Group)=>{terminal.delete(g.key);terminal.set(g.key,g)};
  function request(required:readonly Tile[],consumer?:string){
    const tiles=canonicalHalo(required);
    if(!tiles)return {state:"invalid" as const};
    const key=JSON.stringify([...revisionParts(revision),tiles.map(t=>t.key)]);
    const old=queued.get(key)??terminal.get(key);
    if(old){
      if(!old.tiles.every((a,i)=>eqTile(a,tiles[i])))return {state:"invalid" as const};
      if(!terminal.has(key)){if(consumer)old.consumers.add(consumer);else old.pinned=true;}
      if(terminal.has(key)){touch(old);return {state:old.failure?"failed" as const:"ready" as const,key}}
      return {state:"pending" as const,key};
    }
    if(queued.size>=limit.queued)return {state:"busy" as const};
    queued.set(key,{key,tiles,bits:new Map(),bytes:0,pinned:!consumer,consumers:new Set(consumer?[consumer]:[])});
    return {state:"pending" as const,key};
  }
  /** Cancel only a departing local consumer; other owners keep a shared group.
   * An in-flight physical lease remains occupied until its real completion. */
  function release(key:string,consumer:string){
    const group=queued.get(key);if(!group||!group.consumers.delete(consumer)||group.pinned||group.consumers.size)return false;
    queued.delete(key);drop(group);group.cancelled=true;return true;
  }
  /** Call only when the existing shared native scheduler has capacity. */
  function leaseNext(nowMs:number):NativeEvidenceLease|null{
    if(active||!Number.isFinite(nowMs)||nowMs<0||nowMs>Number.MAX_SAFE_INTEGER-limit.jobMs)return null;
    const head=queued.values().next();
    if(head.done)return null;
    const group=head.value,tile=group.tiles.find(t=>!group.bits.has(t.key));
    if(!tile)return null;
    const lease=Object.freeze({ticket:++serial,key:group.key,revision,job:Object.freeze({kind:"detail" as const,tile}),
      issuedMs:nowMs,deadlineMs:nowMs+limit.jobMs});
    active={lease,group,epoch,expired:false};
    return lease;
  }
  function acknowledge(ticket:number,msg:NativeEvidenceReply,nowMs:number){
    if(!active||ticket!==active.lease.ticket||!Number.isFinite(nowMs)||nowMs<active.lease.issuedMs)return "stale" as const;
    const own=active;
    // A matching ticket is the scheduler's *completed* callback. A different
    // key/geometry is a failed job, not permission to try another tile.
    active=undefined;
    if(own.epoch!==epoch||own.group.cancelled)return "stale" as const;
    const group=own.group, wanted=own.lease.job.tile;
    if(own.expired||nowMs>=own.lease.deadlineMs){
      finish(group,"timeout");return "timeout" as const;
    }
    if(msg.error){finish(group,"transport");return "malformed" as const}
    if(!msg.workerRevision||JSON.stringify(revisionParts(msg.workerRevision))!==JSON.stringify(revisionParts(own.lease.revision))||
      msg.kind!=="detail"||msg.jobKey!==wanted.key||!msg.tile||!eqTile(wanted,msg.tile)||!msg.data){
      finish(group,"malformed-receipt");return "malformed" as const;
    }
    const copy=copiedCollisionGeometry(msg.data,limit.tileBytes);
    if(!copy){finish(group,"malformed-receipt");return "malformed" as const}
    while(storedBytes+copy.bytes>limit.bytes&&evictOldest()){}
    if(storedBytes+copy.bytes>limit.bytes){finish(group,"budget");return "budget" as const}
    group.bits.set(wanted.key,Object.freeze({tile:wanted,geometry:copy.geometry,nativeAdaptive:msg.natural?.replaced===true}));
    group.bytes+=copy.bytes;storedBytes+=copy.bytes;
    if(group.bits.size<group.tiles.length)return "partial" as const;
    finish(group);
    return "complete" as const;
  }
  /** Caller should retire/cancel the actual lease when this reports it. Do not
   * free a capacity slot until the native worker's completion or cancellation is confirmed. */
  function expiredLease(nowMs:number){
    if(!active||active.expired||!Number.isFinite(nowMs)||nowMs<active.lease.deadlineMs)return null;
    active.expired=true;
    return active.lease;
  }
  function retire(ticket:number){
    if(!active||ticket!==active.lease.ticket)return false;
    const {epoch:ownEpoch,expired,group}=active;active=undefined;
    if(ownEpoch===epoch&&!group.cancelled)finish(group,expired?"timeout":"transport");
    return true;
  }
  function replaceRevision(next:NativeEvidenceRevision){
    if(!goodRevision(next))return false;
    if(JSON.stringify(revisionParts(next))===JSON.stringify(revisionParts(revision)))return true;
    revision=Object.freeze({...next});epoch++;
    for(const g of queued.values())drop(g);
    for(const g of terminal.values())drop(g);
    queued.clear();terminal.clear();
    // Do not release the old physical worker slot. A late reply will be ignored.
    return true;
  }
  return {
    request,release,leaseNext,acknowledge,expiredLease,retire,replaceRevision,
    // Status probes do not copy retained geometry; read is reserved for the actual certificate lease.
    status(key:string){const g=terminal.get(key);return g?g.failure?"failed" as const:"ready" as const:queued.has(key)?"pending" as const:"missing" as const;},
    read(key:string){
      const g=terminal.get(key);
      if(!g)return null;
      touch(g);
      if(g.failure)return {state:"failed" as const,reason:g.failure};
      const tiles=g.tiles.map(tile=>viewCopy(g.bits.get(tile.key)!));
      return {state:"ready" as const,tiles,bytes:g.bytes};
    },
    stats:()=>({queued:queued.size,terminals:terminal.size,bytes:storedBytes,active:active?.lease.ticket??null}),
  };
}
