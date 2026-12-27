/** First bounded durable translation: a directly pushed, genuinely sleeping,
 * upright balanced non-fragile box or exact circular upright yaw in a
 * certified native room. No solver state, velocities or arbitrary placements.
 */
import {PROP_PHYSICS_PROFILES as profiles,type PropVec3} from "./prop-physics-profile.ts";
import {circularUprightProfile} from "./prop-upright-yaw.ts";
import type {ResidencePhysicsProp} from "./prop-physics-pilot.ts";
import type {ResidenceLivedInPlan} from "./residence-lived-in-plan.ts";
import type {planResidenceShell} from "./residence-shell.ts";
import {residenceFootSupport} from "./residence-foot-support.ts";
import {roomDoorCoordinates} from "./residence-door-frame.ts";
import {retainedFixtureClearOfDoorSweep} from "./residence-layout-admission.ts";
import {readSavedPilotBreaks,type PilotSaveScope,type PilotFracture} from "./residence-prop-save.ts";
import {commitDefaultRelativeWorldDelta,readWorldDelta,type DeltaCodec,type MutableDeltaStorage} from "./world-entity-delta.ts";
export type PilotMove=Readonly<{centreM:PropVec3}>|Readonly<{centreM:PropVec3;yawRad:number}>;
export const pilotMoveYaw=(value:PilotMove|undefined)=>value&&"yawRad" in value?value.yawRad:undefined;
export type PilotMovePeer=Readonly<{id:string;centreM:PropVec3;broken:boolean}>;
export type PilotMoveScope=PilotSaveScope&Readonly<{
 room:ResidenceLivedInPlan;shell:NonNullable<ReturnType<typeof planResidenceShell>>;
 exterior:Readonly<{left:number;depth:number;width:number}>;
}>;
export type PilotMoveSnapshot=Readonly<{centreM:PropVec3;orientation:readonly [number,number,number,number];velocityMps:PropVec3;angularRadps:PropVec3;awake:boolean}>;
const vec3=(v:unknown):v is PropVec3=>Array.isArray(v)&&v.length===3&&v.every(n=>typeof n==="number"&&Number.isFinite(n));
const snap=(x:number)=>Math.round(x*10000)/10000;
const radius=(p:typeof profiles[keyof typeof profiles])=>Math.hypot(p.sizeM[0],p.sizeM[2])*.5;
const sphere=(p:typeof profiles[keyof typeof profiles])=>Math.hypot(...p.sizeM)*.5;
/** Semantic profile only. The existing native pilot may own only one
 * eligible box, but this rule never selects a named seed, owner or slot. */
export function eligiblePilotMove(spec:ResidencePhysicsProp):boolean{
 const p=profiles[spec.profile];
 return !!p&&p.body==="dynamic"&&(p.shape==="box"||circularUprightProfile(p))&&!p.durability&&
   p.centerOfMassM[0]===0&&p.centerOfMassM[2]===0&&vec3(spec.centreM)&&
   Math.abs(spec.centreM[1]-p.sizeM[1]*.5)<1e-6;
}
/** Must be called only on the real solver snapshot after an accepted direct
 * push and real substep. A sleep flag alone cannot authorize a floating pose.
 */
function uprightResting(actual:PilotMoveSnapshot){
 return actual.awake===false&&vec3(actual.centreM)&&vec3(actual.velocityMps)&&vec3(actual.angularRadps)&&
   Math.hypot(...actual.velocityMps)<=1e-5&&Math.hypot(...actual.angularRadps)<=1e-5&&
   actual.orientation.length===4&&actual.orientation.every(Number.isFinite)&&
   Math.hypot(...actual.orientation.slice(0,3))<=1e-5&&Math.abs(Math.abs(actual.orientation[3])-1)<=1e-5;
}
function uprightYaw(actual:PilotMoveSnapshot):number|undefined{
 const q=actual.orientation;
 if(actual.awake!==false||!vec3(actual.centreM)||!vec3(actual.velocityMps)||!vec3(actual.angularRadps)||
   Math.hypot(...actual.velocityMps)>1e-5||Math.hypot(...actual.angularRadps)>1e-5||q.length!==4||
   !q.every(Number.isFinite)||Math.abs(Math.hypot(...q)-1)>1e-5||Math.hypot(q[0],q[2])>1e-5)return;
 // Only the solver's existing numerical tilt tolerance is discarded. Yaw
 // stays exact, even after reverse pushes; q and -q are equivalent rotations.
 let yaw=2*Math.atan2(q[1],q[3]);
 if(yaw>=Math.PI)yaw-=2*Math.PI;
 if(yaw< -Math.PI)yaw+=2*Math.PI;
 return yaw===0?0:yaw;
}
export function settledPilotMove(spec:ResidencePhysicsProp,actual:PilotMoveSnapshot,before:PilotMoveSnapshot):PilotMove|undefined{
 if(!eligiblePilotMove(spec))return;
 const cylinder=circularUprightProfile(profiles[spec.profile]);
 const yaw=cylinder?uprightYaw(actual):undefined;
 if(cylinder?(yaw===undefined||uprightYaw(before)===undefined):(!uprightResting(before)||!uprightResting(actual)))return;
 const [x,y,z]=actual.centreM,h=profiles[spec.profile].sizeM[1]*.5;
 if(Math.abs(y-h)>.003||Math.abs(before.centreM[1]-h)>.003||
    Math.hypot(x-before.centreM[0],z-before.centreM[2])<.01)return;
 if(cylinder&&yaw!==undefined)return {centreM:[x,h,z],yawRad:yaw};
 // At most 0.05 mm horizontal quantization; exact existing upright support.
 return {centreM:[snap(x),h,snap(z)]};
}
export function pilotMoveIsDefault(spec:ResidencePhysicsProp,move:PilotMove){
 const d=Math.hypot(move.centreM[0]-spec.centreM[0],move.centreM[2]-spec.centreM[2]);
 return circularUprightProfile(profiles[spec.profile])?d<1e-6&&pilotMoveYaw(move)===0:d<.0001;
}
type Bounds=Readonly<{x0:number;z0:number;x1:number;z1:number;y0:number;y1:number}>;
const overlap=(a:Bounds,b:readonly number[],pad=.02)=>a.x0<b[2]+pad&&a.x1>b[0]-pad&&a.z0<b[3]+pad&&a.z1>b[1]-pad;
/** Conservative native floor and contact admission, reused on restore.
 * All peers' original stock placements remain reserved even if they move.
 */
function moveClear(scope:PilotMoveScope,spec:ResidencePhysicsProp,value:PilotMove,peers?:readonly PilotMovePeer[]):boolean{
 if(!eligiblePilotMove(spec))return false;
 const cylinder=circularUprightProfile(profiles[spec.profile]),yaw=pilotMoveYaw(value);
 if(cylinder?(yaw===undefined||!Number.isFinite(yaw)||yaw< -Math.PI||yaw>=Math.PI):yaw!==undefined)return false;
 if(!vec3(value.centreM)||scope.shell.storeys!==1||scope.shell.stairs.length||
   scope.specs.length>4||new Set(scope.specs.map(s=>s.id)).size!==scope.specs.length)return false;
 const {room,shell,exterior}=scope,p=profiles[spec.profile],[x,y,z]=value.centreM,r=radius(p);
 const {halfWidthM:w,nearM:n,farM:f}=room;
 if(![w,n,f,shell.clearHeightM,...room.table,...room.stool,exterior.left,exterior.depth,exterior.width].every(Number.isFinite)||
   w!==scope.halfWidthM||n!==scope.nearM||f!==scope.farM||exterior.width<=0||Math.abs(exterior.left+exterior.width*.5)>.001||
   y!==p.sizeM[1]*.5||Math.abs(x)-r<.80||Math.sign(x)!==Math.sign(spec.centreM[0])||
   Math.abs(x)+r>w-.12||z-r<n+.12||z+r>f-.12||y+.44>=shell.clearHeightM)return false;
 const b:Bounds={x0:x-r,x1:x+r,z0:z-r,z1:z+r,y0:0,y1:y+.44};
 // Current native floor supports the whole conservative footprint.
 for(const a of [b.x0,x,b.x1])for(const d of [b.z0,z,b.z1])
   if(residenceFootSupport(shell,a,d,{minYM:0,maxYM:0})!==0)return false;
 if(overlap(b,room.table)||overlap(b,room.stool))return false;
 if(shell.roomPlan?.circulation?.some(q=>overlap(b,q))||shell.roomPlan?.solidWalls?.some(q=>overlap(b,q))||
    shell.roomPlan?.divider&&overlap(b,shell.roomPlan.divider))return false;
 for(const portal of shell.roomPlan?.partitions??[]){
   if(portal.floor!==0)continue;
   if(!retainedFixtureClearOfDoorSweep(portal,b,0))return false;
   const m=roomDoorCoordinates(portal,{acrossM:b.x0,inwardM:b.z0}),q=roomDoorCoordinates(portal,{acrossM:b.x1,inwardM:b.z1});
   const [lo,hi]=portal.span??[-w,w];
   if(Math.min(m.normal,q.normal)<m.plane+.08&&Math.max(m.normal,q.normal)>m.plane-.08&&
     Math.min(m.along,q.along)<hi+.08&&Math.max(m.along,q.along)>lo-.08)return false;
 }
 // Whole closed-to-105 degree outer hinge envelope from the installed leaf,
 // inflated for reveal/thickness. A conservative rejection, not new geometry.
 const {left,depth,width}=exterior;
 if(overlap(b,[left+width*Math.cos(105*Math.PI/180)-.10,depth-width-.10,left+width+.10,depth+width+.10],0))return false;
 const others=scope.specs.filter(s=>s.id!==spec.id);
 if(others.some(s=>!vec3(s.centreM)||!profiles[s.profile]||
   Math.hypot(x-s.centreM[0],z-s.centreM[2])<r+radius(profiles[s.profile])+.02&&
   b.y1>s.centreM[1]-profiles[s.profile].sizeM[1]*.5))return false;
 if(peers){
  if(peers.length!==others.length||new Set(peers.map(q=>q.id)).size!==peers.length)return false;
  for(const s of others){
   const q=peers.find(q=>q.id===s.id);if(!q||!vec3(q.centreM))return false;
   if(q.broken)continue;
   // Unknown peer orientation is bounded by its entire 3D sphere.
   if(Math.hypot(x-q.centreM[0],z-q.centreM[2])<r+sphere(profiles[s.profile])+.02&&
      b.y1>q.centreM[1]-sphere(profiles[s.profile]))return false;
  }
 }
 return true;
}
const scopeFor=(s:PilotMoveScope,entity:string)=>({campaign:s.campaign,seed:s.seed,owner:s.interior,entity});
function codec(scope:PilotMoveScope,spec:ResidencePhysicsProp):DeltaCodec<PilotMove>{
 const cylindrical=circularUprightProfile(profiles[spec.profile]);
 return {kind:cylindrical?"prop-upright-cylinder-transform-v1":"prop-upright-translation-v1",decode(value){
   if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==(cylindrical?2:1))return;
   const centreM=(value as {centreM?:unknown}).centreM;
   if(!vec3(centreM))return;
   const yaw=(value as {yawRad?:unknown}).yawRad;
   if(cylindrical&&(typeof yaw!=="number"||!Number.isFinite(yaw)||yaw< -Math.PI||yaw>=Math.PI))return;
   const move:PilotMove=cylindrical?{centreM:[...centreM] as PropVec3,yawRad:yaw as number}:{centreM:[...centreM] as PropVec3};
   if(pilotMoveIsDefault(spec,move)||!moveClear(scope,spec,move))return;
   return move;
 }};
}
export function readSavedPilotMoves(storage:MutableDeltaStorage|undefined,scope:PilotMoveScope,fractures:ReadonlyMap<string,PilotFracture>){
 const candidates=new Map<string,PilotMove>();
 for(const spec of scope.specs){
  if(fractures.has(spec.id)||!eligiblePilotMove(spec))continue;
  const read=readWorldDelta(storage,scopeFor(scope,spec.id),codec(scope,spec));
  if(read.state==="present")candidates.set(spec.id,read.value);
 }
 const unsafe=new Set<string>();
 for(const [id,move] of candidates)for(const [other,second] of candidates){
  if(id===other)continue;
  const a=scope.specs.find(s=>s.id===id)!,b=scope.specs.find(s=>s.id===other)!;
  if(Math.hypot(move.centreM[0]-second.centreM[0],move.centreM[2]-second.centreM[2])<radius(profiles[a.profile])+radius(profiles[b.profile])+.02){
   unsafe.add(id);unsafe.add(other);
  }
 }
 for(const id of unsafe)candidates.delete(id);
 return candidates;
}
/** Session caller must pass the expected prior confirmed delta, not a fresh
 * guess. Fracture authority wins even when its legacy record predates this.
 */
export function saveAcceptedPilotMove(storage:MutableDeltaStorage|undefined,scope:PilotMoveScope,id:string,
 expected:PilotMove|undefined,value:PilotMove,peers:readonly PilotMovePeer[],fractures:ReadonlyMap<string,PilotFracture>,accepted:boolean){
 const spec=scope.specs.find(s=>s.id===id);
 if(!accepted||!spec||fractures.has(id)||readSavedPilotBreaks(storage,scope).has(id)||!moveClear(scope,spec,value,peers))return "refused" as const;
 for(const [other,move] of readSavedPilotMoves(storage,scope,fractures)){
  if(other===id)continue;const q=scope.specs.find(s=>s.id===other)!;
  if(Math.hypot(move.centreM[0]-value.centreM[0],move.centreM[2]-value.centreM[2])<radius(profiles[spec.profile])+radius(profiles[q.profile])+.02)return "refused" as const;
 }
 return commitDefaultRelativeWorldDelta(storage,scopeFor(scope,id),codec(scope,spec),expected,
  pilotMoveIsDefault(spec,value)?undefined:value,accepted);
}
