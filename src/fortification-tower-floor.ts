import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import {inspectionCollision,type InspectionBounds,type InspectionSolid} from "./inspection-contact.ts";
import type {InspectionCollision} from "./inspection-locomotion.ts";

type Rect=readonly [x1:number,z1:number,x2:number,z2:number];
type Box=Readonly<{bounds:InspectionBounds;role:"floor"|"stair"|"wall"|"rail"|"roof";support:boolean}>;
export type FortificationTowerProfile=Readonly<{id:string;widthM:number;depthM:number;storeys:number;floorRiseM:number;role:"watchtower"|"tower"}>;
export type TowerWindow=Readonly<{side:"front"|"rear"|"left"|"right";lowM:number;highM:number;span:readonly[number,number]}>;
export type TowerFloorSlice=Readonly<{
 id:string;level:number;yM:number;role:"entry-guard-room"|"watch-room"|"observation";
 floorPanels:readonly Rect[];stairOpening?:Rect;
 stair?:Readonly<{xM:number;fromLevel:number;toLevel:number;riseM:number;treadM:number;clearWidthM:number;steps:readonly {rect:Rect;yM:number}[];landing:Rect}>;
 windows:readonly TowerWindow[];entrance?:Readonly<{xM:number;widthM:number;heightM:number}>;
 lights:readonly {x:number;y:number;z:number;kind:"wall-lantern"}[];
 boxes:readonly Box[];
}>;
const WALL=.35,SLAB=.18,STAIR_WIDTH=1.2,TREAD=.28,LANDING=1.05;
function valid(p:FortificationTowerProfile){
 return !!p.id&&Number.isInteger(p.storeys)&&p.storeys>=2&&p.storeys<=5&&
  [p.widthM,p.depthM,p.floorRiseM].every(Number.isFinite)&&p.widthM>=7&&p.depthM>=7&&p.widthM<=12&&p.depthM<=12&&
  p.floorRiseM>=2.8&&p.floorRiseM<=3.2;
}
function flight(p:FortificationTowerProfile,level:number){
 const w=p.widthM/2-WALL,d=p.depthM/2-WALL,risers=Math.ceil(p.floorRiseM/.19),rise=p.floorRiseM/risers,run=(risers-1)*TREAD,
  start=-run/2,end=run/2,x=(level%2===0?1:-1)*(w-STAIR_WIDTH/2-.55);
 if(d-end<LANDING-1e-8)return;
 const opening:Rect=[x-STAIR_WIDTH/2,start,x+STAIR_WIDTH/2,end];
 return {xM:x,fromLevel:level,toLevel:level+1,riseM:rise,treadM:TREAD,clearWidthM:STAIR_WIDTH,opening,
   steps:Array.from({length:risers-1},(_,i)=>({rect:[opening[0],start+i*TREAD,opening[2],start+(i+1)*TREAD] as Rect,yM:level*p.floorRiseM+(i+1)*rise})),
   landing:[opening[0],end,opening[2],d] as Rect};
}
function panels(w:number,d:number,hole?:Rect):Rect[]{
 if(!hole)return [[-w,-d,w,d]];
 return [[-w,-d,w,hole[1]],[-w,hole[3],w,d],[-w,hole[1],hole[0],hole[3]],[hole[2],hole[1],w,hole[3]]];
}
/** Floor-addressed source. No global generation or prebuilt five-floor mesh;
 * a caller requests current/adjacent level only. Geometry and support boxes
 * come from exactly the same physical rectangles. */
export function towerFloorSlice(p:FortificationTowerProfile,level:number):TowerFloorSlice|undefined{
 if(!valid(p)||!Number.isInteger(level)||level<0||level>=p.storeys)return;
 const w=p.widthM/2-WALL,d=p.depthM/2-WALL,y=level*p.floorRiseM,top=y+p.floorRiseM,
  prior=level>0?flight(p,level-1):undefined,next=level+1<p.storeys?flight(p,level):undefined;
 if(level>0&&!prior||level+1<p.storeys&&!next)return;
 const floorPanels=panels(w,d,prior?.opening),boxes:Box[]=[],windows:TowerWindow[]=[];
 const box=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,role:Box["role"],support=false)=>{
  if(x2>x1&&y2>y1&&z2>z1)boxes.push({bounds:{minX:x1,maxX:x2,minY:y1,maxY:y2,minZ:z1,maxZ:z2},role,support});
 };
 for(const r of floorPanels)box(r[0],y-SLAB,r[1],r[2],y,r[3],"floor",true);
 if(next)for(const step of next.steps){const r=step.rect;box(r[0],step.yM-next.riseM-.012,r[1],r[2],step.yM,r[3],"stair",true);}
 const entrance=level===0?{xM:-1.45,widthM:1.35,heightM:2.25}:undefined;
 if(entrance){
  // Real sill slab spans the full 35 cm wall thickness. Without this top,
  // a normal foot crossing the doorway sees an unsupported false seam.
  const a=entrance.xM-entrance.widthM/2,c=entrance.xM+entrance.widthM/2;
  box(a,y-SLAB,-d-WALL,c,y,-d,"floor",true);
 }
 // Top observation chamber has real four-sided openings, split wall volumes
 // (not transparent textures or fake glass). Lower upper levels have narrow
 // lookouts. Sills remain physical 1.1m walls, with no walkable exterior edge.
 const isObservation=level===p.storeys-1;
 for(const side of ["front","rear","left","right"] as const){
  const horizontal=side==="front"||side==="rear",span=horizontal?w:d;
  const segment=(a:number,b:number,lo:number,hi:number)=>{
   if(horizontal){const z1=side==="front"?-d-WALL:d,z2=side==="front"?-d:d+WALL;box(a,lo,z1,b,hi,z2,"wall");}
   else{const x1=side==="left"?-w-WALL:w,x2=side==="left"?-w:w+WALL;box(x1,lo,a,x2,hi,b,"wall");}
  };
  let aperture:{a:number;b:number;low:number;high:number}|undefined;
  if(entrance&&side==="front")aperture={a:entrance.xM-entrance.widthM/2,b:entrance.xM+entrance.widthM/2,low:y,high:y+entrance.heightM};
  else if(isObservation||level>0||side==="left"){
   const half=isObservation?.85:.40,low=y+(isObservation?1.10:1.35),high=Math.min(top-.32,low+(isObservation?1.30:.85));
   aperture={a:-half,b:half,low,high};
   windows.push({side,span:[-half,half],lowM:low,highM:high});
  }
  if(!aperture)segment(-span,span,y,top);
  else{segment(-span,aperture.a,y,top);segment(aperture.b,span,y,top);segment(aperture.a,aperture.b,y,aperture.low);segment(aperture.a,aperture.b,aperture.high,top);}
 }
 // Real corner volumes close cracks between the four wall runs.
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const a=sx<0?-w-WALL:w,b=sz<0?-d-WALL:d;box(a,y,b,a+WALL,top,b+WALL,"wall");
 }
 const rail=(x1:number,z1:number,x2:number,z2:number,base:number)=>box(x1,base,z1,x2,base+1.05,z2,"rail");
 if(prior){
  const [a,b,c,e]=prior.opening;
  // Open the arriving landing at the back; protect both long edges and
  // hazardous front edge where there is no outgoing stair on this side.
  rail(a-.075,b,a,e,y);rail(c,b,c+.075,e,y);rail(a,b-.075,c,b,y);
 }
 if(next){
  const [a,,c]=next.opening;
  // Pair adjacent treads into a small straight wooden guard section.
  // Its top is 1.05 m above the higher tread, so safety is unchanged while
  // avoiding one separate pair of boxes for every 28 cm step.
  for(let i=0;i<next.steps.length;i+=2){
   const first=next.steps[i],last=next.steps[Math.min(i+1,next.steps.length-1)];
   box(a-.075,first.yM,first.rect[1],a,last.yM+1.05,last.rect[3],"rail");
   box(c,first.yM,first.rect[1],c+.075,last.yM+1.05,last.rect[3],"rail");
  }
 }
 if(isObservation){
  // Roof has a distinct crenellated medieval silhouette but is NOT an
  // admitted usable sixth level or a walkable hidden surface.
  box(-w-WALL,top-SLAB,-d-WALL,w+WALL,top,d+WALL,"roof");
  for(let side=0;side<4;side++)for(let i=0;i<5;i++){
   const a=-2.7+i*1.15,b=a+.65;
   if(side===0||side===1){const z=side===0?-d-WALL:d;box(a,top,z,b,top+.65,z+WALL,"roof");}
   else{const x=side===2?-w-WALL:w;box(x,top,a,x+WALL,top+.65,b,"roof");}
  }
 }
 // Small, role-specific lighting anchors: each stair/landing path is <10m
 // between neighboring positions. Actual lamp art/emission is later runtime.
 const lights=[{x:-w+.15,y:y+2.1,z:-d+.7,kind:"wall-lantern" as const},
  {x:w-.15,y:y+2.1,z:d-.65,kind:"wall-lantern" as const}];
 if(next)lights.push({x:next.xM,y:y+2.15,z:0,kind:"wall-lantern"});
 return {id:p.id+"/LEVEL/"+level,level,yM:y,role:isObservation?"observation":level===0?"entry-guard-room":"watch-room",floorPanels,
  ...(prior?{stairOpening:prior.opening}:{}),...(next?{stair:next}:{}),windows,...(entrance?{entrance}:{}),lights,boxes};
}
export function towerFloorWindow(p:FortificationTowerProfile,current:number):TowerFloorSlice[]{
 if(!valid(p)||!Number.isInteger(current)||current<0||current>=p.storeys)return [];
 return [current-1,current,current+1].map(i=>towerFloorSlice(p,i)).filter((v):v is TowerFloorSlice=>v!==undefined);
}
/** Same small box volumes are emitted with physical thickness, triangles,
 * semantic stone/timber material tags, and explicit support-index ranges. */
export function buildTowerFloorMesh(s:TowerFloorSlice):{geometry:Geometry;supports:StructureSurfaceRange[]}{
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],supports:StructureSurfaceRange[]=[];
 type V=readonly[number,number,number];
 function quad(a:V,b:V,c:V,d:V,tint:readonly number[],support=false){
  const u=b.map((v,i)=>v-a[i]),v=c.map((q,i)=>q-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n),k=positions.length/3;
  const start=indices.length;
  for(const p of [a,b,c,d]){positions.push(...p);normals.push(...n.map(q=>q/len));colors.push(...tint);}
  indices.push(k,k+1,k+2,k,k+2,k+3);
  if(support)supports.push([start,indices.length]);
 }
 for(const item of s.boxes){
  const {minX:x,maxX:X,minY:y,maxY:Y,minZ:z,maxZ:Z}=item.bounds,
   a:V=[x,y,z],b:V=[X,y,z],c:V=[X,y,Z],d:V=[x,y,Z],A:V=[x,Y,z],B:V=[X,Y,z],C:V=[X,Y,Z],D:V=[x,Y,Z],
   timber=item.role==="stair"||item.role==="rail",t=timber?[126,88,52,WORLD_SURFACE.wood]:item.role==="floor"?[149,140,122,WORLD_SURFACE.flagstone]:[148,145,133,WORLD_SURFACE.stone],
   underside=item.role==="floor"||item.role==="roof"?[123,119,108,WORLD_SURFACE.ceilingStone]:t;
  quad(A,D,C,B,t,item.support);quad(a,b,c,d,underside);quad(a,A,B,b,t);quad(b,B,C,c,t);quad(c,C,D,d,t);quad(d,D,A,a,t);
 }
 return {geometry:{positions:Float32Array.from(positions),indices:Uint32Array.from(indices),normals:Float32Array.from(normals),colors:Uint8Array.from(colors)},supports};
}
/** Fixture contact, derived from the exact same emitted solids and tread/slab
 * boxes. A height ceiling selects the current floor, never the highest
 * occluding roof. Production still needs native owner/packet admission. */
export function towerWalkContact(slices:readonly TowerFloorSlice[]):InspectionCollision{
 const boxes=slices.flatMap(s=>s.boxes),supports=boxes.filter(b=>b.support);
 const overlaps=(a:InspectionBounds,b:InspectionBounds)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ;
 const solids=(q:InspectionBounds):InspectionSolid[]=>boxes.filter(b=>overlaps(b.bounds,q)).map(b=>b.bounds);
 const clear=inspectionCollision({supports:()=>undefined,solids}).clear;
 return {clear,ground(x,z,radiusM,reachYM){
  if(![x,z,radiusM,reachYM].every(Number.isFinite)||radiusM<=0)return;
  let best=-Infinity;
  // Admit a reachable tread just ahead of the walking body; all footprint
  // corners must retain some real support. Unknown gaps remain unsupported.
  for(const dx of [-radiusM-.012,0,radiusM+.012])for(const dz of [-radiusM-.012,0,radiusM+.012]){
   let y=-Infinity;
   for(const b of supports){const q=b.bounds;
    if(x+dx>=q.minX-1e-8&&x+dx<=q.maxX+1e-8&&z+dz>=q.minZ-1e-8&&z+dz<=q.maxZ+1e-8&&q.maxY<=reachYM!+1e-8)y=Math.max(y,q.maxY);
   }
   if(!Number.isFinite(y))return;
   best=Math.max(best,y);
  }
  return {heightM:best,slope:0,walkable:true};
 }};
}
