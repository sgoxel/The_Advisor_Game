import {canonicalForestDressingTile,nativeForestDressingHalo} from "./forest-dressing-halo.ts";
import type {ForestDressingBillboardSnapshot,ForestDressingNativeSource} from "./forest-dressing-native.ts";
import {FOREST_DRESSING_TILE_LIMIT,type ForestDressingReceipt} from "./forest-themed-dressing.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import type {Tile} from "./world-core.ts";
import {matchesForestFungal,type ForestFungalCandidate} from "./forest-fungal-runtime.ts";
import {matchesMarshCandidate} from "./marsh-driftwood-placement.ts";

export const FOREST_BILLBOARD_WORK_LIMITS=Object.freeze({targets:9,installed:49,snapshots:32,steps:10,haloOwners:9,reachM:60});
export type InstalledForestBillboardOwner=Readonly<{tile:Tile;serial:number}>;
export type ForestBillboardDemand=Readonly<{
  /** Real installed detail owners, including off-camera halo neighbours. */
  installed:readonly InstalledForestBillboardOwner[];
  /** Ordered nearby visible-source owners, not candidates or terrain jobs. */
  targets:readonly InstalledForestBillboardOwner[];
}>;
type Selection=Readonly<{
  tile:Tile;serial:number;halo:readonly InstalledForestBillboardOwner[];stamp:string;
}>;
export type ForestBillboardWork=Selection&Readonly<{kind:"forest";id:number;seed:string}>;
export type ForestBillboardReply=Readonly<{
  kind:"forest";id:number;seed:string;key:string;serial:number;stamp:string;
}>&(
  |Readonly<{status:"ready";rows:readonly ForestDressingReceipt[];fungal?:ForestFungalCandidate}>
  |Readonly<{status:"more"|"unavailable"}>
);

const validSerial=(value:number)=>Number.isSafeInteger(value)&&value>0;
const sameTile=(a:Tile,b:Tile)=>a.key===b.key&&a.level===b.level&&a.x===b.x&&a.z===b.z&&
  a.size===b.size&&a.minX===b.minX&&a.minZ===b.minZ;
const stampOf=(halo:Selection["halo"])=>JSON.stringify(halo.map(r=>[r.tile.key,r.serial]));
const snapshotKey=(tile:Tile,serial:number)=>JSON.stringify([tile.key,serial]);
function sameHalo(work:ForestBillboardWork){
  const native=nativeForestDressingHalo(work.tile);
  return native&&validSerial(work.id)&&validSerial(work.serial)&&work.halo.length===FOREST_BILLBOARD_WORK_LIMITS.haloOwners&&
    work.halo[0].serial===work.serial&&work.halo.every((q,i)=>validSerial(q.serial)&&sameTile(q.tile,native.tiles[i]))&&
    new Set(work.halo.map(q=>q.serial)).size===work.halo.length&&stampOf(work.halo)===work.stamp;
}
const noRows:readonly ForestDressingReceipt[]=Object.freeze([]);
const isMatchingReply=(q:ForestBillboardWork,r:ForestBillboardReply)=>r.id===q.id&&r.seed===q.seed&&
  r.key===q.tile.key&&r.serial===q.serial&&r.stamp===q.stamp;

/** Main-thread state for optional work. Grass remains the only caller
 * allowed to choose when a shared worker becomes idle. No geometry here. */
export function createForestBillboardQueue(seed:string){
  let current:ForestBillboardDemand|undefined;
  let nearKeys="";
  let selection=new Map<string,Selection>();
  const states=new Map<string,{attempts:number;status:"more"|"ready"|"unavailable";rows?:readonly ForestDressingReceipt[];fungal?:ForestFungalCandidate}>();
  let last:ForestBillboardWork|undefined;
  function setDemand(demand:ForestBillboardDemand|undefined,focus?:Readonly<{x:number;z:number}>){
    const limits=FOREST_BILLBOARD_WORK_LIMITS;
    const valid=demand&&demand.targets.length<=limits.targets&&demand.installed.length<=limits.installed&&
      focus&&[focus.x,focus.z].every(Number.isFinite);
    const m=focus&&sourceUnitsPerMetreAt(focus.z);
    const targets=valid&&m?demand.targets.filter(({tile:t})=>
      Math.hypot(wrapSourceX(t.minX+t.size*.5-focus.x)/m.x,(t.minZ+t.size*.5-focus.z)/m.z)<=limits.reachM):[];
    // The supplied view lists are immutable; the signature also changes
    // when the moving focus admits or drops a tile at the local reach.
    const key=JSON.stringify(targets.map(t=>[t.tile.key,t.serial]));
    if(demand===current&&key===nearKeys)return;
    current=demand;
    nearKeys=key;
    const before=selection;selection=new Map();
    if(demand&&targets.length){
      const installed=new Map<string,InstalledForestBillboardOwner>(),serials=new Set<number>();
      let valid=true;
      for(const b of demand.installed){
        if(!validSerial(b.serial)||installed.has(b.tile.key)||serials.has(b.serial)||!canonicalForestDressingTile(b.tile)){
          valid=false;break;
        }
        installed.set(b.tile.key,b);serials.add(b.serial);
      }
      if(valid)for(const target of targets){
        const t=installed.get(target.tile.key);
        if(!t||t.serial!==target.serial||!sameTile(target.tile,t.tile)||selection.has(t.tile.key))continue;
        const h=nativeForestDressingHalo(t.tile);
        const halo=h?.tiles.flatMap(tile=>{
          const b=installed.get(tile.key);
          return b&&sameTile(b.tile,tile)?[{tile,serial:b.serial}]:[];
        });
        if(halo?.length!==limits.haloOwners)continue;
        const result={tile:halo[0].tile,serial:t.serial,halo,stamp:stampOf(halo)};
        selection.set(t.tile.key,result);
      }
    }
    for(const [key] of states)if(!selection.has(key)||selection.get(key)?.stamp!==before.get(key)?.stamp)states.delete(key);
    // Track withdrawal even when a later selection happens to be an
    // identical serial. A reply from the withdrawn view must not come back.
    if(last&&selection.get(last.tile.key)?.stamp!==last.stamp)last=undefined;
  }
  function next(id:number):ForestBillboardWork|undefined{
    if(last||!validSerial(id))return;
    for(const [key,q] of selection){
      const old=states.get(key),attempts=(old?.attempts??0)+1;
      if(old?.status==="ready"||old?.status==="unavailable"||attempts>FOREST_BILLBOARD_WORK_LIMITS.steps)continue;
      const work={...q,id,seed,kind:"forest" as const};
      states.set(key,{attempts,status:"more"});last=work;return work;
    }
  }
  function accept(match:ForestBillboardWork,reply:ForestBillboardReply|undefined){
    if(!last||last!==match)return false;
    last=undefined;
    const key=match.tile.key,selected=selection.get(key),state=states.get(key);
    if(!reply||!isMatchingReply(match,reply)||selected?.stamp!==match.stamp||!state)return false;
    if(reply.status==="more")return true;
    if(reply.status==="unavailable"){state.status="unavailable";return true;}
    if(reply.status!=="ready"||reply.rows.length>FOREST_DRESSING_TILE_LIMIT||
      !reply.rows.every(p=>p.owner===key&&p.theme==="forest"&&[p.x,p.y,p.z,p.yaw].every(Number.isFinite))||
      new Set(reply.rows.map(p=>p.id)).size!==reply.rows.length){
      state.status="unavailable";return false;
    }
    // Reject only the optional alternate metadata, never the original
    // current forest owner or its valid branch if the candidate is malformed.
    const owners=match.halo.map(q=>({key:q.tile.key,serial:q.serial})),multiple=reply.rows.filter(p=>p.marsh).length>1;
    state.status="ready";state.rows=Object.freeze(reply.rows.map(p=>{
      if(!p.marsh||!multiple&&matchesMarshCandidate(p.marsh,p,match.tile,owners))return p;
      const {marsh,...stock}=p;return stock;
    }));
    if(reply.fungal&&matchesForestFungal(reply.fungal,match.tile,owners))state.fungal=reply.fungal;
    return true;
  }
  return {setDemand,next,accept,rows(tileKey:string,serial:number){
    return selection.get(tileKey)?.serial===serial?states.get(tileKey)?.rows:undefined;
  },fungal(tileKey:string,serial:number){return selection.get(tileKey)?.serial===serial?states.get(tileKey)?.fungal:undefined;},evidence(){
    return {targets:selection.size,ready:[...states.values()].filter(r=>r.status==="ready").length,pending:last?.tile.key??null};
  }};
}

type Root=ForestDressingBillboardSnapshot["roots"][number];
type ForestBillboardWorkerAuthorities=Readonly<{
  targetHasTree(tile:Tile):boolean;
  capture(tile:Tile,serial:number):ForestDressingBillboardSnapshot|undefined;
  plan(tile:Tile,source:ForestDressingNativeSource):readonly ForestDressingReceipt[];
  fungal?(tile:Tile,source:ForestDressingNativeSource,rows:readonly ForestDressingReceipt[]):ForestFungalCandidate|undefined;
}>;
/** Worker-only memo. Ordinary grass receipts always win and contain the
 * original pre-camera roots; no driver message can submit substitute plants. */
export function createForestBillboardWorkerCache(seed:string){
  const snapshots=new Map<string,ForestDressingBillboardSnapshot>(),bearing=new Map<string,boolean>();
  const limit=FOREST_BILLBOARD_WORK_LIMITS.snapshots;
  function remember(thisSeed:string,q:InstalledForestBillboardOwner,roots:readonly Root[]){
    if(thisSeed!==seed||!validSerial(q.serial)||!canonicalForestDressingTile(q.tile))return;
    const key=snapshotKey(q.tile,q.serial);
    const compact=roots.filter(p=>p.kind==="shrub").map(({kind,x,z,radiusM,heightM})=>({kind,x,z,radiusM,heightM}));
    snapshots.delete(key);snapshots.set(key,{seed,tileKey:q.tile.key,serial:q.serial,roots:compact});
    if(snapshots.size>limit)snapshots.delete(snapshots.keys().next().value!);
  }
  function run(work:ForestBillboardWork,authority:ForestBillboardWorkerAuthorities):ForestBillboardReply{
    const out={kind:"forest" as const,id:work.id,seed,key:work.tile.key,serial:work.serial,stamp:work.stamp};
    if(work.seed!==seed||!sameHalo(work))return {...out,status:"unavailable"};
    let trees=bearing.get(out.key);
    if(trees===undefined){
      trees=authority.targetHasTree(work.tile);bearing.set(out.key,trees);
      if(bearing.size>limit)bearing.delete(bearing.keys().next().value!);
    }
    if(!trees)return {...out,status:"ready",rows:noRows};
    const chosen=new Map<string,ForestDressingBillboardSnapshot>();
    let captured=false;
    for(const q of work.halo){
      const id=snapshotKey(q.tile,q.serial);
      let row=snapshots.get(id);
      if(!row){
        // At most one bounded native shrub generation per worker message.
        // Yield back to priority grass admission before the next missing one.
        if(captured)return {...out,status:"more"};
        captured=true;
        row=authority.capture(q.tile,q.serial);
        if(!row||row.seed!==seed||row.tileKey!==q.tile.key||row.serial!==q.serial)return {...out,status:"unavailable"};
        remember(row.seed,q,row.roots);
        row=snapshots.get(id);
        if(!row)return {...out,status:"unavailable"};
      }
      snapshots.delete(id);snapshots.set(id,row);chosen.set(q.tile.key,row);
    }
    const source:ForestDressingNativeSource={currentSerial:t=>chosen.get(t.key)?.serial,
      billboards:(t,serial)=>{const row=chosen.get(t.key);return row?.serial===serial?row:undefined;}};
    const rows=authority.plan(work.tile,source),fungal=authority.fungal?.(work.tile,source,rows);
    return {...out,status:"ready",rows,...(fungal?{fungal}:{})};
  }
  return {remember,run,evidence:()=>({snapshots:snapshots.size,treeWitnesses:bearing.size})};
}
