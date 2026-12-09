import {climateSampleAt,type TerrainClass} from "./climate.ts";
import {localSecondOfDay} from "./clock.ts";
import type {FinalSurface} from "./final-surface.ts";
import {LIVESTOCK_WATER_LIMIT_M} from "./livestock-water-access.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {sourceToLonLat,wrapSourceX,type CanonicalPosition} from "./planet.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,resolvedFarmPastureCandidatesFor} from "./world.ts";

type Pasture=ReturnType<typeof resolvedFarmPastureCandidatesFor>[number];
export type CaprineSpecies="goat"|"sheep";
/** The canonical stock source must identify an actual pasture and farm. */
export type CaprineStock=Readonly<{species:CaprineSpecies;pastureId:string;farmsteadId:string;ownerId:string;count:number}>;
type Site=Readonly<{terrain:TerrainClass;clear:boolean;grade:number;elevation:number}>;
type Point=Readonly<{x:number;z:number;elevation:number}>;
type Member=Readonly<{code:string;lane:readonly Point[];bearing:number;stagger:number}>;
export type CaprineFlock=Readonly<CaprineStock & {code:string;members:readonly Member[]}>;
const PROFILE={
  goat:{waterM:LIVESTOCK_WATER_LIMIT_M.goat,maxGrade:Math.tan(24*Math.PI/180),terrains:new Set<TerrainClass>(["grassland","meadow","dryland"])},
  sheep:{waterM:LIVESTOCK_WATER_LIMIT_M.sheep,maxGrade:Math.tan(14*Math.PI/180),terrains:new Set<TerrainClass>(["grassland","meadow"])},
} as const;
const TRACK_M=4, SPACING_M=3.6, ROW_GAP_M=7, EDGE_M=1.25, STEPS=8;
const digest=(s:string)=>{
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return h>>>0;
};

type GrazingSurface=Pick<FinalSurface,"walkable"|"deckHeight"|"water"|"traversal"|
  "reservedUse"|"groundMaterialOwnerId">;
export function caprineGroundClear(p:Pick<Pasture,"placeCode"|"pastureId">,surface:GrazingSurface) {
  return surface.walkable && surface.deckHeight===null && surface.water.kind==="none" &&
    (surface.traversal==="open" || surface.traversal==="difficult") &&
    (surface.reservedUse===null || surface.reservedUse===p.placeCode) &&
    (surface.groundMaterialOwnerId===null || surface.groundMaterialOwnerId===p.pastureId ||
      (surface.reservedUse===p.placeCode && surface.groundMaterialOwnerId===`${p.placeCode}/PAD`));
}

export function caprineSiteAt(p:Pasture,x:number,z:number):Site {
  const surface=finalSurfaceAt(x,z), point=sourceToLonLat(x,z),clear=caprineGroundClear(p,surface);
  return {clear,terrain:climateSampleAt(point,surface.surfaceHeight).terrainClass,
    elevation:surface.surfaceHeight,grade:clear?finalSurfaceLocalSlopeAt(x,z):Infinity};
}

/** Bounded stock admission, not an automatic grant or a rendering lookup.
 * Every member must fit on its own continuous dry lane; no partial stock. */
export function caprineFlockForPasture(p:Pasture,stock:CaprineStock|null,
  site:(x:number,z:number)=>Site=(x,z)=>caprineSiteAt(p,x,z),
  waterAt:(origin:CanonicalPosition)=>number=()=>Infinity):CaprineFlock|null {
  if(!stock || (stock.species!=="goat" && stock.species!=="sheep") || !p.ownerId || !p.farmsteadId || !p.pastureId ||
    stock.ownerId!==p.ownerId || stock.pastureId!==p.pastureId || stock.farmsteadId!==p.farmsteadId ||
    !Number.isInteger(stock.count) || stock.count<2 || stock.count>6 ||
    ![p.centre.x,p.centre.z,p.widthM,p.depthM,p.yawRad].every(Number.isFinite) ||
    p.widthM<2*EDGE_M || p.depthM<TRACK_M+2*EDGE_M) return null;
  const profile=PROFILE[stock.species], centre=site(p.centre.x,p.centre.z);
  if(!centre.clear || !Number.isFinite(centre.elevation))return null;
  const origin={...sourceToLonLat(p.centre.x,p.centre.z),elevation:centre.elevation};
  const water=waterAt(origin), inRange=(m:number)=>Number.isFinite(m)&&m>=0&&m<=profile.waterM;
  // Retain the earlier conservative pasture allowance, and require actual
  // certified access at the active ends of each grazing lane as well.
  if(!inRange(water)||!inRange(water+Math.hypot(p.widthM,p.depthM)/2))return null;
  const scale=sourceUnitsPerMetreAt(p.centre.z), c=Math.cos(p.yawRad),s=Math.sin(p.yawRad),
    code=`${p.pastureId}/STOCK/${stock.species.toUpperCase()}/0`, members:Member[]=[];
  const slots=[0,-1,1].flatMap(j=>[0,-1,1].map(i=>({i,j,key:`${i+1}/${j+1}`})))
    .sort((a,b)=>digest(`${code}/${a.key}`)-digest(`${code}/${b.key}`)||a.j-b.j||a.i-b.i);
  for(const {i,j,key} of slots){
    const across=i*SPACING_M,along=j*ROW_GAP_M;
    if(Math.abs(across)+EDGE_M>p.widthM/2 || Math.abs(along)+TRACK_M/2+EDGE_M>p.depthM/2) continue;
    const lane:Point[]=[];
    for(let k=0;k<=STEPS;k++){
      const d=along+TRACK_M*(k/STEPS-.5);
      const x=wrapSourceX(p.centre.x+(across*c+d*s)*scale.x),z=p.centre.z+(-across*s+d*c)*scale.z;
      const q=site(x,z);
      if(!q.clear || !profile.terrains.has(q.terrain) || !Number.isFinite(q.grade) || q.grade<0 ||
        q.grade>profile.maxGrade || !Number.isFinite(q.elevation) ||
        (k>0 && Math.abs(q.elevation-lane[k-1].elevation)>profile.maxGrade*TRACK_M/STEPS)) break;
      lane.push(Object.freeze({x,z,elevation:q.elevation}));
    }
    if(lane.length!==STEPS+1) continue;
    if(![lane[0],lane[STEPS]].every(n=>inRange(waterAt({...sourceToLonLat(n.x,n.z),elevation:n.elevation}))))continue;
    const id=`${code}/LANE/${key}`;
    members.push(Object.freeze({code:id,lane:Object.freeze(lane),bearing:Math.atan2(s,-c),
      stagger:digest(`${id}/SCHEDULE`)%180}));
    if(members.length===stock.count) return Object.freeze({...stock,code,members:Object.freeze(members)});
  }
  return null;
}

export function caprinesAt(flock:CaprineFlock,tick:number) {
  if(!Number.isSafeInteger(tick) || tick<0) throw new RangeError("Expected a non-negative Fantasy tick");
  return flock.members.map(member=>{
    const home=sourceToLonLat(member.lane[0].x,member.lane[0].z),
      local=localSecondOfDay(tick,home.lon),start=21600+member.stagger,elapsed=local-start,
      completeCycles=Math.floor((64800-start)/180), active=elapsed>=0 && elapsed<completeCycles*180,
      phase=elapsed%180;
    let fraction=0,bearing=member.bearing,action:"rest"|"browse"|"graze"|"walk"="rest";
    if(active){
      if(phase<32){fraction=phase/32;action="walk";}
      else if(phase<108){fraction=1;action=flock.species==="goat"?"browse":"graze";}
      else if(phase<140){fraction=1-(phase-108)/32;bearing+=Math.PI;action="walk";}
      else action=flock.species==="goat"?"browse":"graze";
    }
    const a=Math.min(STEPS-1,Math.floor(fraction*STEPS)),t=fraction*STEPS-a,
      left=member.lane[a],right=member.lane[a+1];
    return {code:member.code,action,bearing,position:{
      ...sourceToLonLat(wrapSourceX(left.x+wrapSourceX(right.x-left.x)*t),left.z+(right.z-left.z)*t),
      elevation:left.elevation+(right.elevation-left.elevation)*t}};
  });
}
