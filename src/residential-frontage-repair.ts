/** WP-S004-001-014: bounded deterministic matching contract. This module
 * neither creates lots nor claims physical authority. Native geometry
 * validation supplies exact proof and must check public/guard/baseline
 * residents, street tangent, whole footprint, ground and usable approach.
 * Failed owners only: existing lawful and protected owners never enter. */
export type FailedFrontageOwner = Readonly<{
  ownerId:string; homeId:string; index:number;
  status:"native-refused"|"lawful"|"unknown";
  protected:boolean; gardenResolved:boolean;
}>;
export type SpareFrontageParcel = Readonly<{ordinal:number;id:string;reserved:boolean}>;
export type FrontageEvidence = Readonly<{ownerId:string;homeId:string;parcelId:string;
  centre:{x:number;z:number}; yaw:number;door:{x:number;z:number};
  /** Exact local source authority, not model capacity guesses. */
  publicClear:true;guardClear:true;baselineClear:true;footprintClear:true;
  groundClear:true;localTangent:true;approachClear:true}>;
export type FrontageResult =
  | {kind:"admitted";owner:FailedFrontageOwner;parcel:SpareFrontageParcel;proof:FrontageEvidence}
  | {kind:"unresolved";owner:FailedFrontageOwner;reason:"incompatible-owner"|"no-legal-parcel"};
const validIndex=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const unique=<T>(items:readonly T[],key:(x:T)=>string|number)=>new Set(items.map(key)).size===items.length;
const finite=(p:{x:number;z:number})=>Number.isFinite(p.x)&&Number.isFinite(p.z);
const exactProof=(p:FrontageEvidence|undefined,owner:FailedFrontageOwner,parcel:SpareFrontageParcel):p is FrontageEvidence=>
  !!p&&p.ownerId===owner.ownerId&&p.homeId===owner.homeId&&p.parcelId===parcel.id&&
  finite(p.centre)&&finite(p.door)&&Number.isFinite(p.yaw)&&(p.centre.x!==p.door.x||p.centre.z!==p.door.z)&&
  p.publicClear===true&&p.guardClear===true&&p.baselineClear===true&&p.footprintClear===true&&
  p.groundClear===true&&p.localTangent===true&&p.approachClear===true;
/** Stable owner order; stable unclaimed ordinal order; fail closed malformed
 * identity or duplicate input. Invoke once for existing local plan revision.
 * Existing native reservation and final spatial conflict tests belong to the
 * caller. No search or placement is performed on a repeated read. */
export function matchFailedResidentialFrontages(owners:readonly FailedFrontageOwner[],parcels:readonly SpareFrontageParcel[],
  validate:(owner:FailedFrontageOwner,parcel:SpareFrontageParcel,prior:readonly FrontageEvidence[])=>FrontageEvidence|undefined):
  readonly FrontageResult[]{
  if(!unique(owners,o=>o.index)||!unique(owners,o=>o.ownerId)||!unique(owners,o=>o.homeId)||
     !unique(parcels,p=>p.ordinal)||!unique(parcels,p=>p.id)||
     owners.some(o=>!validIndex(o.index)||!o.ownerId||!o.homeId)||
     parcels.some(p=>!validIndex(p.ordinal)||!p.id))throw new Error("invalid frontage roster");
  const sorted=[...owners].sort((a,b)=>a.index-b.index||compare(a.homeId,b.homeId));
  const spare=[...parcels].filter(p=>!p.reserved).sort((a,b)=>a.ordinal-b.ordinal||compare(a.id,b.id));
  const used=new Set<string>(),prior:FrontageEvidence[]=[],out:FrontageResult[]=[];
  for(const owner of sorted){
    if(owner.status!=="native-refused"||owner.protected||owner.gardenResolved){
      out.push({kind:"unresolved",owner,reason:"incompatible-owner"});continue;
    }
    let admitted=false;
    for(const parcel of spare){
      if(used.has(parcel.id))continue;
      const proof=validate(owner,parcel,prior);
      if(!exactProof(proof,owner,parcel))continue;
      if(prior.some(r=>r.centre.x===proof.centre.x&&r.centre.z===proof.centre.z))continue;
      used.add(parcel.id);prior.push(proof);out.push({kind:"admitted",owner,parcel,proof});admitted=true;break;
    }
    if(!admitted)out.push({kind:"unresolved",owner,reason:"no-legal-parcel"});
  }
  return out;
}

export type FrontageSearchRect=Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>;
/** Search windows along one actual macro-road segment, clipped to the local
 * settlement's halo. This is a spatial index query, NOT a placement search or
 * a road generator. Split a long diagonal into small bounded windows rather
 * than scanning its entire rectangle. Coordinates must share one local
 * shortest-wrap frame, with a conservative physical/source reserve halo. */
export function roadFrontageSearchWindows(a:Readonly<{x:number;z:number}>,b:Readonly<{x:number;z:number}>,
 bounds:FrontageSearchRect,halo:number,step:number):readonly FrontageSearchRect[]{
 if(!finite(a)||!finite(b)||![bounds.minX,bounds.maxX,bounds.minZ,bounds.maxZ,halo,step].every(Number.isFinite)||
  halo<0||step<=0||bounds.minX>=bounds.maxX||bounds.minZ>=bounds.maxZ)throw Error("invalid native frontage search envelope");
 const dx=b.x-a.x,dz=b.z-a.z;
 let t0=0,t1=1;
 for(const [origin,delta,lo,hi] of [[a.x,dx,bounds.minX-halo,bounds.maxX+halo],[a.z,dz,bounds.minZ-halo,bounds.maxZ+halo]]){
   if(!delta){if(origin<lo||origin>hi)return [];continue;}
   const u=(lo-origin)/delta,v=(hi-origin)/delta;
   t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));
   if(t0>t1)return [];
 }
 const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)*(t1-t0)/step)),out:FrontageSearchRect[]=[];
 for(let i=0;i<count;i++){
   const u=t0+(t1-t0)*i/count,v=t0+(t1-t0)*(i+1)/count;
   const x0=a.x+dx*u,x1=a.x+dx*v,z0=a.z+dz*u,z1=a.z+dz*v;
   const r={minX:Math.max(bounds.minX,Math.min(x0,x1)-halo),maxX:Math.min(bounds.maxX,Math.max(x0,x1)+halo),
     minZ:Math.max(bounds.minZ,Math.min(z0,z1)-halo),maxZ:Math.min(bounds.maxZ,Math.max(z0,z1)+halo)};
   if(r.minX<r.maxX&&r.minZ<r.maxZ)out.push(r);
 }
 return out;
}
