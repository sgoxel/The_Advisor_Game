import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {SOURCE_PRESENTATION_POLE_DISTANCE,SOURCE_PRESENTATION_WIDTH,
  greatCircleDistance,sourceToLonLat,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {digest} from "./world.ts";
import {outsideIntercityWildlifeExclusion} from "./world-core.ts";
import {wildernessCell,type WildernessSite} from "./wilderness.ts";
import {seededWolfHabitatForCell} from "./world-wild-wolf.ts";
import {planWolfResidency} from "./world-wolf-residency.ts";
import {assetIndependentWolfHalo} from "./wolf-asset-independence.ts";

export const WOLF_REGION_POLICY="wolf-block2-v1";
const CELL=256,COLUMNS=SOURCE_PRESENTATION_WIDTH/CELL,ROWS=SOURCE_PRESENTATION_POLE_DISTANCE/CELL;
const norm=(x:number)=>((x%COLUMNS)+COLUMNS)%COLUMNS;
type Region=Readonly<{x:number;z:number;id:string}>;
type Address=readonly [number,number];
type Plan=NonNullable<ReturnType<typeof planWolfResidency>>;
type Nominee=Readonly<{site:WildernessSite;cell:Address;rank:number}>;
export function wolfRegionFromWildernessCell(cellX:number,cellZ:number,seed=WORLD_SEED,foundation=WORLD_FOUNDATION_VERSION):Region|null{
  if(!Number.isSafeInteger(cellX)||!Number.isSafeInteger(cellZ)||cellZ < -ROWS||cellZ>=ROWS||!seed||!foundation)return null;
  const x=2*Math.floor(norm(cellX)/2),z=2*Math.floor(cellZ/2);
  return {x,z,id:JSON.stringify([seed,foundation,WOLF_REGION_POLICY,x,z])};
}
function rank(seed:string,foundation:string,region:Region,code:string){
  let h=digest(JSON.stringify([seed,foundation,WOLF_REGION_POLICY,region.x,region.z,code]));
  h=Math.imul(h^(h>>>16),0x85ebca6b);h=Math.imul(h^(h>>>13),0xc2b2ae35);
  return (h^(h>>>16))>>>0;
}
function inside(region:Region,x:number,z:number){
  // The interval is half-open; longitude distance from the regional west
  // edge uses the same canonical world circumference as wildernessCell.
  const offset=wrapSourceX(x-region.x*CELL);
  return offset>=0&&offset<2*CELL&&z>=region.z*CELL&&z<(region.z+2)*CELL;
}

/** Cheap authorized filters before ranking, then at most three existing
 * nominations get route preflight. No new coordinates or fourth choice.
 * The first legal route becomes the only proof candidate; a later
 * native/asset failure must NOT call this with a modified candidate list. */
export function nominateWolfRegion<T>(region:Region,sites:readonly WildernessSite[],
  centreCheck:(site:WildernessSite,cell:Address)=>boolean,routeCheck:(p:Nominee)=>T|null,
  seed=WORLD_SEED,foundation=WORLD_FOUNDATION_VERSION){
  const prefix=`${seed}/WILDERNESS/`;
  const allowed=sites.filter(s=>s.kind==="forest"&&s.code.startsWith(prefix)&&inside(region,s.x,s.z));
  if(allowed.length>12)return {winner:null,eligible:0,shortlist:[] as Nominee[],checked:0};
  const sorted:Nominee[]=allowed.flatMap(site=>{
    const cell=[Math.floor(site.x/8),Math.floor(site.z/8)] as const;
    return centreCheck(site,cell)?[{site,cell,rank:rank(seed,foundation,region,site.code)}]:[];
  }).sort((a,b)=>a.rank-b.rank||(a.site.code<b.site.code?-1:a.site.code>b.site.code?1:0)||a.cell[0]-b.cell[0]||a.cell[1]-b.cell[1]);
  const keys=new Set<string>(),sequence=sorted.filter(p=>{
    const k=p.cell.join("/");if(keys.has(k))return false;keys.add(k);return true;
  });
  const shortlist=sequence.slice(0,3);
  let checked=0;
  for(const p of shortlist){
    const route=routeCheck(p);checked++;
    if(route)return {winner:{...p,route},eligible:sequence.length,shortlist,checked};
  }
  return {winner:null,eligible:sequence.length,shortlist,checked};
}
function candidateCentre(site:WildernessSite,cell:Address){
  const habitat=seededWolfHabitatForCell(...cell);
  return !!habitat&&habitat.terrain==="dry-woodland"&&
    greatCircleDistance(site.canonicalPosition,sourceToLonLat(habitat.centre.x,habitat.centre.z))+25<=site.radiusM&&
    outsideIntercityWildlifeExclusion(habitat.centre.x,habitat.centre.z,.65);
}
function candidateRoute(region:Region,p:Nominee):Plan|null{
  const plan=planWolfResidency(...p.cell);
  if(!plan)return null;
  // The physical corridor itself (not the neighboring mesh proof halo)
  // belongs to this region. Pad .65 m body + .25 m half-segment.
  for(const member of plan.candidate.members)for(const node of member.lane){
    const s=sourceUnitsPerMetreAt(node.z),pad=.90;
    if(!inside(region,node.x-pad*s.x,node.z-pad*s.z)||!inside(region,node.x+pad*s.x,node.z+pad*s.z))return null;
  }
  return plan;
}

export function planCanonicalWolfRegion(cellX:number,cellZ:number){
  const region=wolfRegionFromWildernessCell(cellX,cellZ);
  if(!region)return {state:"invalid-region" as const};
  const cells=[[region.x,region.z],[region.x+1,region.z],[region.x,region.z+1],[region.x+1,region.z+1]] as const;
  const forest:WildernessSite[]=[];
  const counts=cells.map(cell=>{
    const current=wildernessCell(...cell);
    const records=current.filter(s=>s.kind==="forest");
    forest.push(...records);
    return {cell,base:current.length,forests:records.length};
  });
  const selection=nominateWolfRegion(region,forest,candidateCentre,p=>candidateRoute(region,p));
  const {winner}=selection;
  if(!winner)return {state:"empty" as const,region,counts,selection};
  if(!assetIndependentWolfHalo(winner.route.required))return {state:"asset-dependent-halo" as const,region,counts,selection};
  return {state:"candidate" as const,region,counts,selection,winner};
}
