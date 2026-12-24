import {WORLD_SEED,finalSurfaceAt,featuresFor} from "./world.ts";
import {transportNetwork,type TransportBorderCrossing,type TransportRoadEdge} from "./transport-network.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX,sourceToLonLat} from "./planet.ts";
import {countryAtPosition} from "./geography.ts";
import {inspectionTile} from "./inspection-view.ts";
import {nearbyWilderness} from "./wilderness.ts";

const PILOT_SEED="ADVISOR-0126-ALDERWICK";
export const PILOT_BORDER_CROSSING=PILOT_SEED+"/v5/TRANSPORT/ROAD/MAIN/BORDER/"+PILOT_SEED+"/v4/CONT/0/COUNTRY/0--"+PILOT_SEED+"/v4/CONT/0/COUNTRY/8/S005-ADVISOR-0126-ALDERWICK-v4-CONT-0-COUNTRY-0-ADVISOR-0126-ALDERWICK-v4-CONT-0-COUNTRY-8-50/CROSSING";
export const WATCHTOWER_WIDTH_M=7;
const hash=(s:string)=>{let v=2166136261;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);return v>>>0;};
type Point={x:number;z:number};
export type BorderWatchtowerSource=Readonly<{
 id:string;crossingCode:string;roadCode:string;countryCode:string;nativeOwner:string;
 centre:Point;foundationYM:number;widthM:number;depthM:number;axisAlong:Point;axisInward:Point;unitsX:number;unitsZ:number;
 storeys:number;floorRiseM:number;entrance:Point;roadApproach:readonly {x:number;z:number;y:number}[];
 maximumFootprintReliefM:number;minRoadClearanceM:number;
 role:"watchtower";status:"native-border-verge-source-not-installed";
}>;
/** Physical source coordinates from the native owner; local Z goes away from
 * the actual international road, local X follows its nearest segment. */
export function towerLocalToSource(p:Pick<BorderWatchtowerSource,"centre"|"axisAlong"|"axisInward"|"unitsX"|"unitsZ">,x:number,z:number){
 return {x:wrapSourceX(p.centre.x+(x*p.axisAlong.x+z*p.axisInward.x)*p.unitsX),
  z:p.centre.z+(x*p.axisAlong.z+z*p.axisInward.z)*p.unitsZ};
}
function nearestRoadSegment(c:TransportBorderCrossing,e:TransportRoadEdge){
 const m=sourceUnitsPerMetreAt(c.z),local=(p:Point)=>({x:wrapSourceX(p.x-c.x)/m.x,z:(p.z-c.z)/m.z});
 let best:{x:number;z:number;dx:number;dz:number;distance:number}|undefined;
 for(let i=1;i<e.centerline.length;i++){
  const a=local(e.centerline[i-1]),b=local(e.centerline[i]),dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);
  if(l<1e-6)continue;
  const t=Math.max(0,Math.min(1,(-a.x*dx-a.z*dz)/(l*l))),x=a.x+t*dx,z=a.z+t*dz,distance=Math.hypot(x,z);
  if(!best||distance<best.distance)best={x,z,dx:dx/l,dz:dz/l,distance};
 }
 return best&&{...best,m};
}
function proposal(c:TransportBorderCrossing,e:TransportRoadEdge,along:number,side:number,offsetM:number):BorderWatchtowerSource|undefined{
 const station=nearestRoadSegment(c,e);if(!station||station.distance>.1)return;
 const {m,dx,dz}=station,
  ctr={x:wrapSourceX(c.x+(station.x+along*dx-offsetM*side*dz)*m.x),z:c.z+(station.z+along*dz+offsetM*side*dx)*m.z},
  country=countryAtPosition(sourceToLonLat(ctr.x,ctr.z))?.code,owner=inspectionTile(ctr.x,ctr.z);
 if(!country||!c.countries.includes(country)||!owner)return;
 const axes={centre:ctr,axisAlong:{x:dx,z:dz},axisInward:{x:-side*dz,z:side*dx},unitsX:m.x,unitsZ:m.z};
 const w=WATCHTOWER_WIDTH_M/2;
 let low=Infinity,high=-Infinity,minClearance=Infinity;
 // Native fine owner and actual physical dry surface across the entire
 // footprint samples, no reserved geometry and no road material.
 for(let z=-w;z<=w;z+=.5)for(let x=-w;x<=w;x+=.5){
  const q=towerLocalToSource(axes,x,z),f=finalSurfaceAt(q.x,q.z);
  if(f.water.kind!=="none"||!f.walkable||f.reservedUse||f.groundMaterial==="Road"||f.deckHeight!==null||
    countryAtPosition(sourceToLonLat(q.x,q.z))?.code!==country||inspectionTile(q.x,q.z)?.key!==owner.key)return;
  low=Math.min(low,f.groundHeight);high=Math.max(high,f.groundHeight);minClearance=Math.min(minClearance,offsetM+z-e.widthM/2-.5);
 }
 if(high-low>.25||minClearance<1.25)return;
 // Reject native stock feature/countryside anchor near the complete footprint.
 if(featuresFor(owner).some(f=>Math.hypot(wrapSourceX(f.x-ctr.x)/m.x,(f.z-ctr.z)/m.z)<8)||
  nearbyWilderness(ctr.x,ctr.z,8*Math.max(m.x,m.z),24).length)return;
 // Ground floor starts exactly over the native max base, within slab tolerance.
 // A 1.35m doorway is toward the road, with 1m side strip checked continuously.
 const roadApproach:{x:number;z:number;y:number}[]=[],entrance=towerLocalToSource(axes,-1.45,-w),start=-offsetM;
 let previous:number|undefined;
 for(let i=0;i<=Math.ceil((offsetM-w)/.5);i++){
  const z=start+(offsetM-w)*i/Math.ceil((offsetM-w)/.5);
  const q=towerLocalToSource(axes,-1.45,z),f=finalSurfaceAt(q.x,q.z);
  if(!f.walkable||f.water.kind!=="none"||f.deckHeight!==null)return;
  if(i===0&&(f.groundMaterialOwnerId!==e.code||f.groundMaterial!=="Road"))return;
  if(i>0&&previous!==undefined&&Math.abs(f.groundHeight-previous)>.12)return;
  for(const side of [-.5,.5]){
   const r=towerLocalToSource(axes,-1.45+side,z),s=finalSurfaceAt(r.x,r.z);
   if(s.water.kind!=="none"||!s.walkable||Math.abs(s.groundHeight-f.groundHeight)>.12)return;
  }
  previous=f.groundHeight;roadApproach.push({...q,y:f.groundHeight});
 }
 const id=c.code+"/WATCHTOWER/v1";
 return {id,crossingCode:c.code,roadCode:e.code,countryCode:country,nativeOwner:owner.key,...axes,
  foundationYM:high+.015,widthM:7,depthM:7,storeys:2+hash(WORLD_SEED+"/"+id)%4,floorRiseM:3,
  entrance,roadApproach,maximumFootprintReliefM:high-low,minRoadClearanceM:minClearance,role:"watchtower",
  status:"native-border-verge-source-not-installed"};
}
let cached:BorderWatchtowerSource|undefined;
/** One native international border crossing only. Other crossings are not
 * surveyed or emitted as a global startup batch. */
export function pilotBorderWatchtowerSource(crossingCode:string=PILOT_BORDER_CROSSING){
 if(WORLD_SEED!==PILOT_SEED||crossingCode!==PILOT_BORDER_CROSSING)return;
 if(cached)return cached;
 const c=transportNetwork.borderCrossings.find(v=>v.code===crossingCode),e=c&&transportNetwork.roadEdges.find(v=>v.code===c.roadCode);
 if(!c||!e||e.borderCrossingCode!==c.code||finalSurfaceAt(c.x,c.z).groundMaterialOwnerId!==e.code)return;
 // Deterministic local candidate ordering; the first safe result wins.
 for(const a of [16,-16,8,-8,24,-24,36,-36])for(const side of [-1,1])for(const off of [10,12,14,16]){
  const found=proposal(c,e,a,side,off);if(found)return cached=Object.freeze(found);
 }
}
