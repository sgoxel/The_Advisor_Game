import {ORCHARD_ART_RECIPES,type OrchardArtKind,type OrchardArtKey} from "./orchard-art-metadata.ts";
import {sourceUnitsPerMetreAt,metresToSource} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,featuresFor,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {roads,roadDistanceAt} from "./geography.ts";
import {roadWidthM,ROAD_SHOULDER_M} from "./road-dimensions.ts";
import {INSPECTION_BODY,type InspectionCollision} from "./inspection-locomotion.ts";
export const ORCHARD_PILOT={
 seed:"ADVISOR-0126-ALDERWICK",
 owner:"ADVISOR-0126-ALDERWICK/v5/F/0/0/1/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/PLOT/FIELD/2",
 tile:"ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1601930/609062/PATCH",
 place:"ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1",
} as const;
type Point=Readonly<{x:number;z:number}>;
type Row=Readonly<Point&{id:string;art:OrchardArtKey;y:number;yaw:number;sizeM:readonly[number,number,number];anchorYM:number;samples:readonly Point[]}>;
export type OrchardWorkArea=Readonly<{seed:string;tileKey:string;owner:string;rows:readonly Row[];lane:readonly Point[]}>;
const EMPTY:readonly Row[]=Object.freeze([]);
/** Only the actual stock orchard's dry long edge. Both small fixtures are
 * outside the orchard's planted footprint, tree rows, end fences and access. */
export function nativeOrchardWorkArea(tile:Tile,features:readonly ReturnType<typeof featuresFor>[number][]):OrchardWorkArea|undefined{
 if(WORLD_SEED!==ORCHARD_PILOT.seed||tile.key!==ORCHARD_PILOT.tile||tile.size!==2)return;
 const matches=features.filter(f=>f.code===ORCHARD_PILOT.owner);
 if(matches.length!==1)return;
 const f=matches[0],w=f.widthM,d=f.depthM,yaw=f.yawRad;
 if(f.kind!=="field"||f.fieldForm!=="orchard"||f.variant!==3717369771||w===undefined||d===undefined||yaw===undefined||
    ![w,d,yaw,f.x,f.z,f.y].every(Number.isFinite)||w<29||w>30||d<26||d>27||tileForPosition(f.x,f.z).key!==tile.key)return;
 const metric=sourceUnitsPerMetreAt(f.z),c=Math.cos(yaw),s=Math.sin(yaw);
 const point=(a:number,b:number)=>({x:wrapSourceX(f.x+(a*c+b*s)*metric.x),z:f.z+(-a*s+b*c)*metric.z});
 const safe=(p:Point,rad:number)=>{
  const g=finalSurfaceAt(p.x,p.z);
  if(g.reservedUse!==ORCHARD_PILOT.place||!g.walkable||g.water.kind!=="none"||g.deckHeight!==null||
   g.traversal!=="open"||Math.abs(g.groundHeight-f.y)>.045||finalSurfaceLocalSlopeAt(p.x,p.z)>.13)return false;
  return !roads.some(road=>{
   const margin=metresToSource(roadWidthM(road)/2+ROAD_SHOULDER_M+rad+.4);
   return p.z>=road.minZ-margin&&p.z<=road.maxZ+margin&&roadDistanceAt(p.x,p.z,road,margin)<margin;
  });
 };
 const slots=[-7,-3],kinds:OrchardArtKind[]=["tripod-ladder","fruit-drying-rack"];
 // Seed-native variant selects stable assignment without relocating a fixture
 // to another owner's tile or occupying a previously certified travel lane.
 if((f.variant>>>5)&1)kinds.reverse();
 const a=-(w/2+1.65),rows:Row[]=[];
 for(let i=0;i<2;i++){
  const kind=kinds[i],r=ORCHARD_ART_RECIPES[kind],b=slots[i],p=point(a,b);
  const samples=[-1,0,1].flatMap(dx=>[-1,0,1].map(dz=>point(a+dx*(r.sizeM[0]/2+.16),b+dz*(r.sizeM[2]/2+.16))));
  if(tileForPosition(p.x,p.z).key!==tile.key||samples.some(q=>tileForPosition(q.x,q.z).key!==tile.key||!safe(q,.55)))return;
  rows.push({...p,id:f.code+"/ORCHARD-WORK/V1/"+kind,art:{family:"orchard",kind,variant:0},
   anchorYM:f.y,y:f.y+r.sizeM[1]/2,yaw,sizeM:r.sizeM,samples});
 }
 const lane=[-8.2,-7,-5,-3,-1.8].map(b=>point(a-2.4,b));
 if(lane.some(q=>!safe(q,.55)))return;
 return {seed:WORLD_SEED,tileKey:tile.key,owner:f.code,rows,lane};
}
/** Runtime and CPU use the same real installed support + swept-body test.
 * No contact is created for this static dressing, nor climbing interaction. */
export function certifyOrchardWorkArea(area:OrchardWorkArea,frame:LocalRenderFrame,world:InspectionCollision):readonly Row[]{
 if(area.seed!==ORCHARD_PILOT.seed||area.tileKey!==ORCHARD_PILOT.tile||area.owner!==ORCHARD_PILOT.owner||area.rows.length!==2||area.lane.length!==5)return EMPTY;
 const support=(p:Point,y:number)=>{
  const r=frame.sourceToRender(p.x,p.z),x=r.x*M,z=r.z*M,g=world.ground(x,z,.05);
  if(!g?.walkable||Math.abs(g.heightM-y)>.045||g.slope>.13)return;
  return {x,z,y:g.heightM+.005};
 };
 const ground=area.rows[0].anchorYM;
 for(const row of area.rows){
  if(row.samples.length!==9||row.anchorYM!==ground)return EMPTY;
  for(const p of row.samples){
   const a=support(p,row.anchorYM);
   if(!a||world.clear(a,a,INSPECTION_BODY)!==true)return EMPTY;
  }
 }
 const lane=area.lane.map(p=>support(p,ground));
 if(lane.some(p=>!p))return EMPTY;
 for(let i=1;i<lane.length;i++)if(world.clear(lane[i-1]!,lane[i]!,INSPECTION_BODY)!==true)return EMPTY;
 return area.rows;
}
