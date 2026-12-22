import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED,type ResidenceLivedInPlan} from "./residence-lived-in-plan.ts";
import {PROP_PHYSICS_PROFILES as profiles,type PropPhysicsProfileId,type PropVec3} from "./prop-physics-profile.ts";

const RECIPE="millwell-props-1";
const WALL_GAP=.12;
const DOOR_ROUTE_HALF_WIDTH=.80;
type PilotSlot="light-crate"|"heavy-crate"|"barrel"|"table-vase";
export type ResidencePhysicsProp=Readonly<{
 id:string; slot:PilotSlot; profile:PropPhysicsProfileId;
 /** Local metres at visible mesh centre, relative to the unchanged ground. */
 centreM:PropVec3;
}>;
type PhysicsOwner=Readonly<{seed:string;interiorId:string;tileKey:string;serial:number}>;
type Witness=Readonly<{owner:PhysicsOwner;objectId:string;revision:number}>;

/** Four deliberately placed candidates in one authored room. Produce no
 * collision mesh, solver state, asset request or per-frame work here. */
export function planMillwellPhysicsProps(seed:string,interiorId:string,room:ResidenceLivedInPlan|undefined):
 readonly ResidencePhysicsProp[]{
 if(seed!==MILLWELL_PILOT_SEED||interiorId!==MILLWELL_PILOT_ID||!room)return [];
 const [left,near,right,far,height]=room.table;
 if(![room.halfWidthM,room.nearM,room.farM,left,near,right,far,height].every(Number.isFinite)||
   room.halfWidthM<2.45||room.farM-room.nearM<2.70||height<=0)return [];
 const entries:ReadonlyArray<Readonly<{slot:PilotSlot;profile:PropPhysicsProfileId;x:number;z:number;bottom:number}>>=[
  {slot:"light-crate",profile:"crate",x:1.24,z:room.nearM+.72,bottom:0},
  {slot:"heavy-crate",profile:"loadedCrate",x:room.halfWidthM-.58,z:room.nearM+1.33,bottom:0},
  {slot:"barrel",profile:"barrel",x:1.24,z:room.nearM+2.03,bottom:0},
  {slot:"table-vase",profile:"vase",x:(left+right)/2,z:(near+far)/2,bottom:height},
 ];
 const result:ResidencePhysicsProp[]=[];
 for(const {slot,profile,x,z,bottom} of entries){
  const [sx,sy,sz]=profiles[profile].sizeM,rx=sx/2,rz=sz/2;
  if(x-rx< -room.halfWidthM+WALL_GAP||x+rx>room.halfWidthM-WALL_GAP||
    z-rz<room.nearM+WALL_GAP||z+rz>room.farM-WALL_GAP||Math.abs(x)-rx<DOOR_ROUTE_HALF_WIDTH)return [];
  if(slot==="table-vase"&&(x-rx<left||x+rx>right||z-rz<near||z+rz>far))return [];
  for(const q of result){
    const [X,Y,Z]=q.centreM,[W,H,D]=profiles[q.profile].sizeM;
    if(Math.abs(X-x)<(W+sx)/2&&Math.abs(Z-z)<(D+sz)/2&&Math.abs(Y-bottom-sy/2)<(H+sy)/2)return [];
  }
  result.push({id:JSON.stringify([seed,interiorId,RECIPE,slot]),slot,profile,centreM:[x,bottom+sy/2,z]});
 }
 return result;
}
const same=(a:PhysicsOwner,b:PhysicsOwner)=>
 a.seed===b.seed&&a.interiorId===b.interiorId&&a.tileKey===b.tileKey&&a.serial===b.serial;

export type PropActivationRequest=Readonly<{
 owner:PhysicsOwner; objectId:string; revision:number; withinPhysicsSector:boolean; admission:boolean;
 graphics:Witness|undefined; collision:Witness|undefined;
}>;
/** Keep the unchanged static prop unless BOTH staged systems still refer to
 * the one active tile, same prop and same promotion generation. A blocked
 * frame never hides the prop or marks a source collider non-solid. */
export function propActivationReady(active:PhysicsOwner|undefined,request:PropActivationRequest):boolean{
 const {owner,objectId,revision,graphics,collision}=request;
 if(!active||!owner.seed||!owner.interiorId||!owner.tileKey||!objectId||
    !Number.isSafeInteger(owner.serial)||owner.serial<=0||!Number.isSafeInteger(revision)||revision<0||
    !request.withinPhysicsSector||!request.admission||!same(owner,active)||!graphics||!collision)return false;
 return [graphics,collision].every(w=>same(owner,w.owner)&&w.objectId===objectId&&w.revision===revision);
}
