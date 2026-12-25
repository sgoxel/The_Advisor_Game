import type {featuresFor,Tile} from "./world.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import type {ResidenceFloorSection,ResidenceStairFlight,planResidenceShell} from "./residence-shell.ts";
import {residenceWallBands,type WallRect} from "./residence-window-plan.ts";
import {residenceFootSupport} from "./residence-foot-support.ts";
import {buildResidenceShellMesh} from "./residence-shell-mesh.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import type {Geometry} from "./geometry-core.ts";
type Feature=ReturnType<typeof featuresFor>[number];
import type {ResidenceRoomPlan} from "./residence-room-plan.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
type Rect=readonly [number,number,number,number];
export type ChateauBox=readonly [number,number,number,number,number,number];
type Shell=NonNullable<ReturnType<typeof planResidenceShell>>;
export const CHATEAU_PILOT=Object.freeze({
 seed:"ADVISOR-0126-ALDERWICK",
 owner:"ADVISOR-0126-ALDERWICK/v5/F/0/0/1/1/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/VILLAGE/1/PLOT/KEEP",
 tile:"ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1552380/639018/PATCH",widthM:15,depthM:13,storeys:5,
});
/** Existing Greyfield Tower, independently surveyed native front/owner. */
export const GREYFIELD_FOUR_PILOT=Object.freeze({
 seed:"ADVISOR-0126-ALDERWICK",
 owner:"ADVISOR-0126-ALDERWICK/v5/F/0/0/2/0/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/2/VILLAGE/0/PLOT/KEEP",
 tile:"ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1531263/763160/PATCH",widthM:15,depthM:13,storeys:4,
});
/** Independently surveyed Kerran existing native lowland keep. No new plot. */
export const KERRAN_ALD_PILOT=Object.freeze({
 seed:"ADVISOR-0126-KERRAN",
 owner:"ADVISOR-0126-KERRAN/v5/F/0/0/4/0/ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/4/VILLAGE/0/PLOT/KEEP",
 tile:"ADVISOR-0126-KERRAN/PLANET/v5/F1/L21/1744314/551863/PATCH",widthM:15,depthM:13,storeys:5,
});
const certifiedChateauOwners=[CHATEAU_PILOT,GREYFIELD_FOUR_PILOT,KERRAN_ALD_PILOT] as const;
export const certifiedChateauOwner=(owner:string)=>certifiedChateauOwners.find(q=>q.owner===owner);
const WIDTH=15,DEPTH=13,THICK=.42,HEIGHT_PER_LEVEL=3.1,SLAB=.20,
 HALF_LANE=.65,STAIR_START=2.8,TREAD=.26,ROOM_Z=8.85;
export const chateauStoreys=(variant:number)=>Number.isSafeInteger(variant)&&variant>=0?4+((variant>>>2)&1):undefined;
function panels(w:number,d:number,hole?:Rect):readonly Rect[]{
 if(!hole)return [[-w,0,w,d]];
 const [a,b,c,e]=hole;return [[-w,0,w,b],[-w,e,w,d],[-w,b,a,e],[c,b,w,e]];
}
/** Certified existing native fortification owners only. The same measured
 * 15 x 13 m footprint carries the deterministic four/five-storey hall
 * recipe at all LODs, never an extra owner or sixth roof storey. */
export function chateauEnvelope(seed:string,feature:Feature,requestedStoreys?:number){
 const storeys=chateauStoreys(feature.variant),profile=certifiedChateauOwner(feature.code);
 if(!profile||seed!==profile.seed||storeys!==profile.storeys||feature.kind!=="keep"||feature.fpsSupplement||feature.widthM!==WIDTH||feature.depthM!==DEPTH||
 !storeys||storeys>5||requestedStoreys!==undefined&&requestedStoreys!==storeys||
 ![feature.x,feature.y,feature.z,feature.entranceX,feature.entranceZ,feature.yawRad].every(Number.isFinite))return;
 const metric=sourceUnitsPerMetreAt(feature.z),c=Math.cos(feature.yawRad!),s=Math.sin(feature.yawRad!);
 const ex=wrapSourceX(feature.entranceX!-feature.x)/metric.x,ez=(feature.entranceZ!-feature.z)/metric.z;
 const doorX=ex*c-ez*s,doorZ=DEPTH/2-(ex*s+ez*c);
 // Native canonical entrance is a radial frontage point, slightly inside
 // the actual wall. Preserve it, project onto the front wall for the cut,
 // and leave a separately certified runtime approach requirement.
 if(Math.abs(doorX)>.35||doorZ<0||doorZ>THICK)return;
 const w=WIDTH/2-THICK,d=DEPTH-THICK,h=HEIGHT_PER_LEVEL,H=h*storeys;
 const stairs:ResidenceStairFlight[]=[],floors:ResidenceFloorSection[]=[];
 for(let level=0;level<storeys-1;level++){
  const riseCount=Math.ceil(h/.19),rise=h/riseCount,end=STAIR_START+(riseCount-1)*TREAD;
  const x=(level%2? -1:1)*4.4,opening:Rect=[x-HALF_LANE,STAIR_START,x+HALF_LANE,end];
  if(end+1.35>=ROOM_Z||Math.abs(x)+HALF_LANE>=w-.55)return;
  stairs.push({fromLevel:level,toLevel:level+1,opening,startZM:STAIR_START,endZM:end,clearWidthM:2*HALF_LANE,riseM:rise,treadM:TREAD,
    steps:Array.from({length:riseCount-1},(_,j)=>({yM:level*h+(j+1)*rise,tread:[opening[0],STAIR_START+j*TREAD,opening[2],STAIR_START+(j+1)*TREAD] as Rect}))});
 }
 for(let level=0;level<storeys;level++){
  const opening=stairs[level-1]?.opening;floors.push({level,yM:level*h,panels:panels(w,d,opening),...(opening?{stairOpening:opening}:{})});
 }
 const opening={left:doorX-1.0,right:doorX+1.0,bottom:-.10,top:2.42};
 const walls:ChateauBox[]=[],glass:ChateauBox[]=[],roomWalls:ChateauBox[]=[],windows:{side:number;level:number;rect:WallRect}[]=[];
 for(const side of [0,1,2,3]){
  const frontBack=side%2===0,span=frontBack?WIDTH/2:DEPTH/2-THICK,holes:WallRect[]=[];
  for(let level=0;level<storeys;level++)for(const center of (frontBack?[-3.3,3.3]:[-3.45,3.45])){
   const r={left:center-.66,right:center+.66,bottom:level*h+.86,top:level*h+2.44};windows.push({side,level,rect:r});holes.push(r);
  }
  // Adjacent side walls stop at inner corner so wall boxes do not overlap.
  const bands=residenceWallBands({left:-span,right:span,bottom:-.10,top:H},side===0?[...holes,opening]:holes);if(!bands)return;
  const box=(r:WallRect,pane=false):ChateauBox=>{
   const t=pane?.018:THICK,j=pane?THICK*.5:0;
   return side===0?[r.left,r.bottom,j,r.right,r.top,j+t]:
    side===2?[-r.right,r.bottom,DEPTH-j-t,-r.left,r.top,DEPTH-j]:
    side===1?[WIDTH/2-j-t,r.bottom,DEPTH/2-r.right,WIDTH/2-j,r.top,DEPTH/2-r.left]:
    [-WIDTH/2+j,r.bottom,DEPTH/2+r.left,-WIDTH/2+j+t,r.top,DEPTH/2+r.right];
  };
  walls.push(...bands.map(r=>box(r)));glass.push(...holes.map(r=>box(r,true)));
 }
 // Authored chÃ¢teau rooms: open grand gallery plus independent pair of
 // rear chambers per floor, leaving both alternate stairs/landings clear.
 const rooms=[];const roomPortals=[];
 for(let level=0;level<storeys;level++){
  const low=level*h,high=(level+1)*h-SLAB,roomDoors=[-3.15,3.15].map(x=>({left:x-.64,right:x+.64,bottom:low,top:low+2.22}));
  const bands=residenceWallBands({left:-w,right:w,bottom:low,top:high},roomDoors);if(!bands)return;
  roomWalls.push(...bands.map((r):ChateauBox=>[r.left,r.bottom,ROOM_Z-.11,r.right,r.top,ROOM_Z+.11]));
  roomWalls.push([-.11,low,ROOM_Z+.11,.11,high,d]);
  rooms.push({level,gallery:[-w,.42,w,ROOM_Z-.11] as Rect,chambers:[[-w,ROOM_Z+.11,-.11,d],[.11,ROOM_Z+.11,w,d]] as const,
    purposes:level===0?["reception","service"]:level===storeys-1?["study","private"]:[level%2?"library":"dining","private"]});
  roomPortals.push(...roomDoors.map((r,i)=>({level,key:feature.code+"/FLOOR/"+level+"/CHAMBER/"+i,rect:r,z:ROOM_Z})));
 }
 const doorLeaves=[{key:feature.code+"/EXTERIOR",box:[opening.left,0,.20,opening.right,opening.top,.28] as ChateauBox,pivot:[opening.left,.24] as const},
  ...roomPortals.map(r=>({key:r.key,box:[r.rect.left,r.rect.bottom,r.z-.04,r.rect.right,r.rect.top,r.z+.04] as ChateauBox,pivot:[r.rect.left,r.z] as const}))];
 const shell:Shell={portalKey:JSON.stringify([seed,feature.code,storeys===5?"chateau-five-v1":"chateau-four-v1"]),storeys,clearHeightM:h-SLAB,slabThicknessM:SLAB,
  floors,stairs,ceiling:{yM:H-SLAB,panels:panels(w,d)},walls:[],opening:{widthM:opening.right-opening.left,heightM:opening.top},roomPlan:undefined,upperRoomPlan:undefined};
 // Distinct château profile: high symmetrical bays under a continuous
 // sloped slate hip roof; its ridge is decorative, not a sixth storey.
 const roof={left:-7.5,right:7.5,near:0,far:13,eaveY:H,ridgeY:H+2.15,ridgeHalfM:3.6};
 const toWorld=(x:number,z:number,y:number)=>({x:wrapSourceX(feature.x+(x*c+(DEPTH/2-z)*s)*metric.x),
  z:feature.z+(-x*s+(DEPTH/2-z)*c)*metric.z,y:feature.y+y});
 return {owner:feature.code,storeys,shell,roof,rooms,roomPortals,doorLeaves,walls,glass,windows,roomWalls,opening,doorX,doorZ,toWorld,wallThicknessM:THICK,heightM:H};
}
export function planNativeChateau(seed:string,tile:Pick<Tile,"key"|"size">,feature:Feature,requestedStoreys?:number){
 const profile=certifiedChateauOwner(feature.code);if(!profile||tile.key!==profile.tile||tile.size!==2)return;
 const plan=chateauEnvelope(seed,feature,requestedStoreys);return plan?{...plan,tile:tile.key}:undefined;
}
type Plan=NonNullable<ReturnType<typeof planNativeChateau>>;
/** Same wall projection is shared by map focus and the actual closed leaf. */
export function chateauDoorProjection(f:Pick<Feature,"code"|"x"|"z"|"yawRad"|"widthM"|"depthM"|"entranceX"|"entranceZ"> & {kind:string}){
 if(!certifiedChateauOwner(f.code)||f.kind!=="keep"||f.widthM!==WIDTH||f.depthM!==DEPTH||![f.x,f.z,f.yawRad,f.entranceX,f.entranceZ].every(Number.isFinite))return;
 const u=sourceUnitsPerMetreAt(f.z),s=Math.sin(f.yawRad!),c=Math.cos(f.yawRad!),ex=wrapSourceX(f.entranceX!-f.x)/u.x,ez=(f.entranceZ!-f.z)/u.z;
 const across=ex*c-ez*s,inward=DEPTH/2-(ex*s+ez*c);
 if(Math.abs(across)>.35||inward<0||inward>THICK)return;
 return {x:wrapSourceX(f.entranceX!+inward*s*u.x),z:f.entranceZ!+inward*c*u.z,across,inward};
}
export function nativeChateauSource(plan:Plan,f:Feature):ResidenceInteriorSource|undefined{
 const projected=chateauDoorProjection(f);if(!projected)return;
 const u=sourceUnitsPerMetreAt(f.z);
 return {interiorId:plan.owner,recipeVersion:"residence-entry-1",centreX:f.x,centreZ:f.z,centreY:f.y,halfWidthM:7.5,halfDepthM:6.5,unitsPerMetreX:u.x,unitsPerMetreZ:u.z,sinYaw:Math.sin(f.yawRad!),cosYaw:Math.cos(f.yawRad!),entranceX:projected.x,entranceZ:projected.z,authoredStoreys:plan.storeys,authoredWallHeightM:plan.heightM,hasWindowOpenings:true,chateauInteriorPilot:true,openingWidthM:plan.shell.opening.widthM,openingHeightM:plan.shell.opening.heightM};
}
/** Runtime placement origin is the projected door centre, not footprint
 * centre. Shift every floor/door/stair/room together. Shared residence
 * collision and hinge machinery consume this exact shell. */
export function chateauRuntimeShell(plan:Plan,portalKey:string){
 const shift=(r:Rect):Rect=>[r[0]-plan.doorX,r[1],r[2]-plan.doorX,r[3]];
 const floors=plan.shell.floors.map(f=>({...f,panels:f.panels.map(shift),...(f.stairOpening?{stairOpening:shift(f.stairOpening)}:{})}));
 const stairs=plan.shell.stairs.map(s=>({...s,opening:shift(s.opening),steps:s.steps.map(t=>({...t,tread:shift(t.tread)}))}));
 const fortificationRoomPlans:ResidenceRoomPlan[]=plan.rooms.map(r=>{
  const [g,a,b]=[r.gallery,...r.chambers].map(shift),key=plan.owner+"/FLOOR/"+r.level,ids=[key+"/GALLERY",key+"/CHAMBER/0",key+"/CHAMBER/1"];
  return {rooms:[g,a,b].map((v,i)=>({id:ids[i],near:v[1],far:v[3],lateral:[v[0],v[2]] as const})),
   solidWalls:[shift([-.11,ROOM_Z+.11,.11,12.58])],
   partitions:plan.roomPortals.filter(p=>p.level===r.level).map((p,i)=>({doorKey:p.key,floor:r.level,rooms:[ids[0],ids[i+1]],z:p.z,
     span:i===0?[g[0],-plan.doorX]:[-plan.doorX,g[2]],opening:{left:p.rect.left-plan.doorX,right:p.rect.right-plan.doorX,height:p.rect.top-p.rect.bottom}}))};
 });
 return {...plan.shell,portalKey,floors,stairs,ceiling:{...plan.shell.ceiling,panels:plan.shell.ceiling.panels.map(shift)},fortificationRoomPlans};
}
/** Candidate CPU mesh from the actual source plan, no native upload. Roof and
 * solid room walls are real boxes; separate glass packet stays transparent. */
export function chateauCandidateMesh(plan:Plan){
 const base=buildResidenceShellMesh(plan.shell,(x,z,y)=>({x,y,z}),0,true,undefined,{floor:"flagstone",wall:"limewash"});if(!base)return;
 const draw=(boxes:readonly ChateauBox[],rgb:readonly number[],g?:Geometry)=>{
  const p=g?Array.from(g.positions):[],n=g?Array.from(g.normals):[],cs=g?Array.from(g.colors):[],i=g?Array.from(g.indices):[];
  const q=(points:number[][],normal:number[])=>{const k=p.length/3;for(const v of points){p.push(...v);n.push(...normal);cs.push(...rgb)}i.push(k,k+1,k+2,k,k+2,k+3);};
  for(const [x,y,z,X,Y,Z] of boxes){
   q([[x,y,z],[x,Y,z],[X,Y,z],[X,y,z]],[0,0,-1]);q([[X,y,Z],[X,Y,Z],[x,Y,Z],[x,y,Z]],[0,0,1]);
   q([[x,y,Z],[x,Y,Z],[x,Y,z],[x,y,z]],[-1,0,0]);q([[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]],[1,0,0]);
   q([[x,Y,z],[x,Y,Z],[X,Y,Z],[X,Y,z]],[0,1,0]);q([[x,y,Z],[x,y,z],[X,y,z],[X,y,Z]],[0,-1,0]);
  }
  return {positions:Float32Array.from(p),normals:Float32Array.from(n),colors:Uint8Array.from(cs),indices:Uint32Array.from(i)};
 };
 const stone=draw([...plan.walls,...plan.roomWalls],[157,149,134,WORLD_SURFACE.stone],base.geometry);
 // Real pitched upper roof planes with outward-facing normals. Its
 // 6 triangles close the visible shell without adding an occupiable slab.
 const {left:l,right:r,near:z,far:Z,eaveY:y,ridgeY:Y,ridgeHalfM:k}=plan.roof,mid=(z+Z)*.5;
 const A=[l,y,z],B=[r,y,z],C=[r,y,Z],D=[l,y,Z],E=[-k,Y,mid],F=[k,Y,mid];
 const p=Array.from(stone.positions),n=Array.from(stone.normals),cs=Array.from(stone.colors),i=Array.from(stone.indices);
 const tri=(a:number[],b:number[],c:number[])=>{
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
  let N=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(N[1]<0){[b,c]=[c,b];N=N.map(v=>-v);}
  const len=Math.hypot(...N),k=p.length/3;
  for(const q of [a,b,c]){p.push(...q);n.push(...N.map(v=>v/len));cs.push(91,83,78,255);}
  i.push(k,k+1,k+2);
 };
 tri(A,B,F);tri(A,F,E);tri(B,C,F);tri(C,D,E);tri(C,E,F);tri(D,A,E);
 const geometry={positions:Float32Array.from(p),normals:Float32Array.from(n),colors:Uint8Array.from(cs),indices:Uint32Array.from(i)};
 return {geometry,glass:draw(plan.glass,[171,212,226,255]),leaves:plan.doorLeaves.map(l=>({key:l.key,geometry:draw([l.box],[113,83,55,WORLD_SURFACE.doorWood]),pivot:l.pivot})),supports:base.supports};
}

/** Only current admitted floor; no globally instantiated furniture/light
 * roster. These deterministic descriptors are intentionally not runtime lights. */
export function chateauFloorContent(plan:Plan,point:{x:number;z:number;y:number},admitted:boolean){
 if(!admitted||![point.x,point.z,point.y].every(Number.isFinite)||Math.abs(point.x)>7.08||point.z<.45||point.z>12.58)return;
 const floor=plan.shell.floors.find(f=>Math.abs(f.yM-point.y)<.50);if(!floor)return;
 const key=plan.owner+"/FLOOR/"+floor.level;
 const anchors=[[-3.4,1.4],[3.4,1.4],[-2.0,5.7],[2.0,5.7],[-3.6,10.8],[3.6,10.8]] as const;
 const props=[{kind:"table",x:0,z:2.0},{kind:"bench",x:-6.2,z:7.8},{kind:floor.level===0?"travel-trunk":"bookshelf",x:-5.7,z:11.3},{kind:"low-stool",x:5.7,z:11.3}] as const;
 const supported=(x:number,z:number)=>residenceFootSupport(plan.shell,x,z,{minYM:floor.yM-.001,maxYM:floor.yM+.001})===floor.yM;
 if(!anchors.every(([x,z])=>supported(x,z))||!props.every(p=>supported(p.x,p.z)))return;
 return {level:floor.level,key,lights:anchors.map(([x,z],i)=>({id:key+"/LANTERN/"+i,x,z,y:floor.yM+2.54})),
  props:props.map((p,i)=>({...p,id:key+"/PROP/"+i,y:floor.yM}))};
}
