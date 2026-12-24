import {WORLD_SEED,type Tile} from "./world.ts";
import type {Geometry,TileGeometry} from "./geometry-core.ts";
import {mergeGeometry} from "./site-geometry.ts";
import {elevationToRenderY} from "./render-frame.ts";
import {wrapSourceX} from "./planet.ts";
import {pilotBorderWatchtowerSource,towerLocalToSource,type BorderWatchtowerSource} from "./border-watchtower-source.ts";
import {towerFloorWindow,buildTowerFloorMesh} from "./fortification-tower-floor.ts";

const PILOT_OWNER="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1430836/815679/PATCH";
export type BorderTowerPacketReceipt=Pick<BorderWatchtowerSource,"id"|"nativeOwner"|"centre"|"axisAlong"|"axisInward"|"unitsX"|"unitsZ"|"widthM"|"depthM"|"storeys"|"foundationYM">;
/** CPU-native geometry source. Only an exact native fine packet can request
 * it; no all-world border scan or startup allocation. The 2-storey pilot
 * fits the current+adjacent floor window; >3 floors remain gated until a true
 * runtime vertical selector can keep rendered ownership current. */
export function appendNativeBorderTower(tile:Tile,data:TileGeometry){
 if(WORLD_SEED!=="ADVISOR-0126-ALDERWICK"||tile.size!==2||tile.key!==PILOT_OWNER||data.inspectionBorderTower)return;
 const p=pilotBorderWatchtowerSource();
 if(!p||p.nativeOwner!==tile.key||p.storeys>2)return;
 const slices=towerFloorWindow(p,0);
 if(slices.length!==p.storeys)return;
 // Existing stock structures/detail can invalidate a free-footprint assumption;
 // actual vegetation is separately rechecked by the native integration test.
 const ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2;
 const reflected=p.axisAlong.x*p.axisInward.z-p.axisAlong.z*p.axisInward.x<0;
 for(const slice of slices){
  const {geometry:g,supports}=buildTowerFloorMesh(slice),positions=new Float32Array(g.positions.length),indices=g.indices.slice();
  for(let i=0;i<positions.length;i+=3){
   const q=towerLocalToSource(p,g.positions[i],g.positions[i+2]);
   positions.set([wrapSourceX(q.x-ox),elevationToRenderY(p.foundationYM+g.positions[i+1]),q.z-oz],i);
  }
  if(reflected)for(let i=0;i<indices.length;i+=3){const a=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=a;}
  const geometry:Geometry={positions,indices,normals:g.normals.slice(),colors:g.colors.slice()},start=data.structures.indices.length;
  data.structures=mergeGeometry(data.structures,geometry);
  data.inspectionTowerTops=[...(data.inspectionTowerTops??[]),...supports.map(r=>[start+r[0],start+r[1],p.id] as const)];
 }
 const {id,nativeOwner,centre,axisAlong,axisInward,unitsX,unitsZ,widthM,depthM,storeys,foundationYM}=p;
 data.inspectionBorderTower={id,nativeOwner,centre,axisAlong,axisInward,unitsX,unitsZ,widthM,depthM,storeys,foundationYM};
}
function towerLocal(r:BorderTowerPacketReceipt,x:number,z:number){
 const a=wrapSourceX(x-r.centre.x)/r.unitsX,b=(z-r.centre.z)/r.unitsZ,
  lx=a*r.axisAlong.x+b*r.axisAlong.z,lz=a*r.axisInward.x+b*r.axisInward.z;
 return {lx,lz};
}
export function borderTowerOwnsPoint(r:BorderTowerPacketReceipt,x:number,z:number){
 const {lx,lz}=towerLocal(r,x,z);
 return Math.abs(lx)<=r.widthM/2+.0001&&Math.abs(lz)<=r.depthM/2+.0001;
}
/** Door approach context, not a synthetic floor: allows the ordinary
 * footprint to see the actual mesh sill a body radius before contact. */
export function borderTowerDoorApproach(r:BorderTowerPacketReceipt,x:number,z:number){
 const {lx,lz}=towerLocal(r,x,z);
 return Math.abs(lx+1.45)<=.95&&lz>=-r.depthM/2-.42&&lz< -r.depthM/2;
}
