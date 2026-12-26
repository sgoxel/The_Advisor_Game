import {dogEmittedSceneGuard,requiredDogSceneTiles} from "./dog-scene-occupancy.ts";
import {dogSurveyHalo,type DogTileSurvey} from "./dog-stream-survey.ts";
import type {DogPresentationLane} from "./dog-owned-lane.ts";
import type {Tile} from "./world.ts";
import type {InspectionCollision} from "./inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
/** Preserve stock native ground/dynamic collision. A separately proven raised
 * dog support is the sole elevation; player base ground still must exist.
 * The caller owns current tile serials and the raised full-pad certificate. */
export function installedDogPatrolClear(receipt:DogPresentationLane,frame:LocalRenderFrame,native:InspectionCollision,raisedProved:boolean):boolean{
 const raised=receipt.supportOffsetM>0;if(raised&&!raisedProved)return false;
 const joints=receipt.dog.lane.map(q=>{
  const v=frame.sourceToRender(q.x,q.z),x=v.x*SCALE,z=v.z*SCALE,support=native.ground(x,z,.45),sole=q.elevation+receipt.supportOffsetM;
  if(raised)return support?.walkable&&(Math.abs(support.heightM-q.elevation)<=.002||Math.abs(support.heightM-sole)<=.002)?{x,z,y:sole}:null;
  return support?.walkable&&Math.abs(support.heightM-sole)<=.075?{x,z,y:support.heightM}:null;
 });
 return joints.length>=2&&joints.every(Boolean)&&joints.slice(1).every((b,i)=>native.clear(joints[i]!,b!,{radiusM:.45,heightM:.64})===true);
}

type InstalledRow=Readonly<{tile:Tile;serial:number}>;
const clearanceByReceipt=new WeakMap<DogPresentationLane,readonly Tile[]>();
/** Immutable native route, bounded complete neighbourhood at each joint. */
export function raisedDogClearanceTiles(receipt:DogPresentationLane):readonly Tile[]{
 const cached=clearanceByReceipt.get(receipt);if(cached)return cached;
 const rings=receipt.dog.lane.map(q=>requiredDogSceneTiles(q));
 const tiles=rings.length&&rings.every(r=>r.length===9)?[...new Map(rings.flatMap(r=>r).map(t=>[t.key,t])).values()]:[];
 const result=Object.freeze(tiles.length>=9&&tiles.length<=16?tiles:[]);clearanceByReceipt.set(receipt,result);return result;
}
/** Reapply the existing full swept dog support certificate to current installed
 * geometry, not the player-only terrain support height. No new map queries.
 * The caller already proved exact receipt ownership and the active tile rows. */
export function verifyRaisedDogSupport(receipt:DogPresentationLane,surveys:ReadonlyMap<string,DogTileSurvey>):boolean{
 const {dog,supportOffsetM:offset}=receipt,home=dog.lane[0];
 if(!dog.code||!dog.homeId||!dog.ownerId||!home||!Number.isFinite(offset)||offset<=0||offset>.09||dog.lane.length<2)return false;
 const halo=dogSurveyHalo(home,surveys);if(!halo)return false;
 // The original feed and caller validate ownership; this guard consumes only the actual home coordinates.
 const guard=dogEmittedSceneGuard({home},halo);
 return !!guard&&dog.lane.slice(1).every((to,i)=>{
  const from=dog.lane[i],actual=guard.flatSupportM(from,to,.45);
  return guard.certifies(from,to,.45)&&actual!==null&&actual>0&&Math.abs(actual-offset)<=.002;
 });
}
/** One pending owner across all nearby dogs, one existing warm CPU capture
 * per distinct frame, per-receipt result tied to session & all nine serials.
 * Transient surveys are discarded after decision. A changed serial/session
 * invalidates the entire proof; a stopped request cannot monopolize it. */
export function createInstalledRaisedDogSupport(){
 type Key={session:object;serials:string};
 type Pending=Key&{receipt:DogPresentationLane;surveys:Map<string,DogTileSurvey>;at:number};
 const cached=new WeakMap<DogPresentationLane,Key&{clear:boolean}>();
 let pending:Pending|undefined,lastRead=-Infinity;
 const same=(a:Key,b:Key)=>a.session===b.session&&a.serials===b.serials;
 return function verify(receipt:DogPresentationLane,session:object,nowMs:number,rows:readonly InstalledRow[],capture:(row:InstalledRow)=>DogTileSurvey|null):boolean{
  const home=receipt.dog.lane[0];if(!home||!Number.isFinite(nowMs)||nowMs<0)return false;
  const required=requiredDogSceneTiles(home);
  if(required.length!==9||rows.length!==9||!required.every((t,i)=>rows[i].tile.key===t.key&&Number.isSafeInteger(rows[i].serial)&&rows[i].serial>0))return false;
  const key={session,serials:rows.map(r=>r.serial).join("/")},prior=cached.get(receipt);
  if(prior&&same(prior,key))return prior.clear;
  if(prior)cached.delete(receipt);
  if(pending&&(!same(pending,key)||pending.receipt!==receipt)){
   if(pending.session!==session||pending.receipt===receipt||nowMs-pending.at>500)pending=undefined;
   else return false;
  }
  pending??={...key,receipt,surveys:new Map(),at:nowMs};pending.at=nowMs;
  if(nowMs===lastRead)return false;
  lastRead=nowMs;
  const row=rows.find(r=>!pending!.surveys.has(r.tile.key));if(!row)return false;
  let survey:DogTileSurvey|null=null;try{survey=capture(row);}catch{/* current CPU buffers not available */}
  if(!survey||survey.tile.key!==row.tile.key||[...pending.surveys.values()].reduce((n,s)=>n+s.bytes,0)+survey.bytes>1024*1024){cached.set(receipt,{...key,clear:false});pending=undefined;return false;}
  pending.surveys.set(row.tile.key,survey);
  if(pending.surveys.size!==9)return false;
  const clear=verifyRaisedDogSupport(receipt,pending.surveys);pending=undefined;cached.set(receipt,{...key,clear});return clear;
 };
}
