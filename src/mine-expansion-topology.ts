import {CAVE_CELL_M} from "./cave-shell-mesh.ts";
import {caveFloorAtDepth} from "./cave-room-plan.ts";
import {planMineInterior,type MinePlan} from "./mine-route-plan.ts";
import type {CaveMouthFootprint} from "./cave-mouth-approach.ts";

/**
 * Candidate topology only: this is never a grant to enter rock. A future local
 * chunk admission must certify actual overburden, foreign volume exclusion,
 * loaded ground/contact and visible surfaces atomically. The stock mine and
 * its existing entrance owner continue to be authoritative until that occurs.
 */
export const MINE_EXPANSION_VERSION="mine-incremental-v1";
export const MINE_CHUNK_SIZE_M=24;
export const MINE_CHUNK_COLUMNS=10;
export const MINE_CHUNK_ROWS=10;
export const MINE_CHUNK_WINDOW_RADIUS=3;
export const MINE_MAX_GRADE=.18;
const HALF=MINE_CHUNK_SIZE_M/2;
const CELLS=MINE_CHUNK_SIZE_M/CAVE_CELL_M;
type Address=Readonly<{column:number;row:number}>;
type Point=readonly [x:number,z:number,y:number];
export type MineExpansionSection=Readonly<{kind:"stock";id:string}>|Readonly<{kind:"chunk";column:number;row:number}>;
type Side="left"|"right"|"near"|"far";
type Seam=Readonly<{id:string;point:Point;widthM:number;clearanceM:number;other:MineExpansionSection;side:Side}>;
export type MineExpansionRecipe=Readonly<{
  seed:string;ownerId:string;surfaceKey:string;version:typeof MINE_EXPANSION_VERSION;
  stock:MinePlan;startZ:number;entranceY:number;xSign:1|-1;
  bridge:Readonly<{id:string;ownerId:string;from:Point;to:Point;widthM:number;grade:number}>;
  admission:"requires-native-volume-and-contact";
}>;
export type MineExpansionChunk=Readonly<{
  address:Address;id:string;ownerId:string;center:Point;
  radiusM:number;clearanceM:number;theme:"haul-gallery"|"large-work-hall";
  minX:number;minZ:number;seams:readonly Seam[];
}>;
export type MineExpansionCell=Readonly<{
  x:number;z:number;ownerId:string;sectionId:string;
  floorYM:number;floorCorners:readonly [number,number,number,number];
  ceilingYM:number;ceilingCorners:readonly [number,number,number,number];
}>;
export type MineExpansionWindow=Readonly<{
  current:MineExpansionSection;behind:readonly MineExpansionSection[];
  ahead:readonly MineExpansionSection[];direction:1|-1;
  /** Real traversal history (may include repeats after reversing). Prepared
   * behind-route padding is never represented as visited history. */
  history:readonly MineExpansionSection[];
  sections:readonly MineExpansionSection[];chunks:readonly MineExpansionChunk[];
}>;
const hash=(s:string)=>{
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return h>>>0;
};
const inBounds=({column,row}:Address)=>Number.isInteger(column)&&Number.isInteger(row)&&
  column>=0&&column<MINE_CHUNK_COLUMNS&&row>=0&&row<MINE_CHUNK_ROWS;
const ref=(a:Address):MineExpansionSection=>({kind:"chunk",column:a.column,row:a.row});
const stockRef=(id:string):MineExpansionSection=>({kind:"stock",id});
const same=(a:MineExpansionSection,b:MineExpansionSection)=>a.kind===b.kind&&
  (a.kind==="stock"&&b.kind==="stock"?a.id===b.id:a.kind==="chunk"&&b.kind==="chunk"&&a.column===b.column&&a.row===b.row);
const ordinal=(a:Address)=>a.row*MINE_CHUNK_COLUMNS+(a.row%2?MINE_CHUNK_COLUMNS-1-a.column:a.column);
const rootAddress:Address={column:0,row:0};
const key=(r:MineExpansionRecipe,s:string)=>JSON.stringify([r.seed,r.ownerId,r.version,s]);
const pairKey=(a:Address,b:Address)=>[ordinal(a),ordinal(b)].sort((x,y)=>x-y).join("-");
const idOf=(r:MineExpansionRecipe,a:Address)=>r.ownerId+"/MINE/"+r.version+"/CHUNK/"+a.row+"/"+a.column;
const stockMain=(r:MineExpansionRecipe)=>r.stock.shell.rooms.filter(room=>!room.id.endsWith("SIDE-A")&&!room.id.endsWith("SIDE-B"));

/** One-time bounded stock plan, not an enumeration of the expanded world. */
export function planMineExpansion(seed:string,mouth:CaveMouthFootprint):MineExpansionRecipe|undefined {
  if(!seed||!mouth.interiorId.startsWith(seed+"/")||!mouth.outsideSurfaceKey.startsWith(seed+"/"))return;
  const stock=planMineInterior(seed,mouth);
  if(!stock)return;
  const work=stock.shell.rooms.find(room=>room.id===stock.workChamber);
  if(!work||work.point[0]!==0)return;
  // All new chunk interiors are beyond the native room envelope. Only the
  // explicit short bridge crosses the old work face, preserving its owner.
  const startZ=Math.ceil(Math.max(...stock.shell.rooms.map(r=>r.point[1]+r.radiusM))/CAVE_CELL_M)*CAVE_CELL_M;
  const entranceY=caveFloorAtDepth(startZ);
  const length=startZ-work.point[1],grade=(entranceY-work.point[2])/length;
  if(!(length>0)||!Number.isFinite(grade)||Math.abs(grade)>MINE_MAX_GRADE+1e-8)return;
  const bridge={id:stock.workChamber+"/"+MINE_EXPANSION_VERSION+"/EXTENSION",ownerId:mouth.interiorId,
    from:work.point,to:[0,startZ,entranceY] as Point,widthM:3,grade};
  return {seed,ownerId:mouth.interiorId,surfaceKey:mouth.outsideSurfaceKey,version:MINE_EXPANSION_VERSION,
    stock,startZ,entranceY,xSign:hash(JSON.stringify([seed,mouth.interiorId,MINE_EXPANSION_VERSION]))&1?1:-1,bridge,
    admission:"requires-native-volume-and-contact"};
}
const floorAtRoom=(r:MineExpansionRecipe,a:Address)=>{
  // Two consecutive serpentine ordinals share a variation group. Each
  // chamber is level; neighboring differences are small enough for the
  // shortest wide-hall connector. Floors can go both up and down.
  const group=Math.floor(ordinal(a)/2);
  const change=group===0?0:((hash(key(r,"floor/"+group))%5)-2)*.15;
  return r.entranceY-.8-Math.floor(a.row/2)*.45+change;
};
const centerOf=(r:MineExpansionRecipe,a:Address):Point=>[r.xSign*a.column*MINE_CHUNK_SIZE_M,r.startZ+HALF+a.row*MINE_CHUNK_SIZE_M,floorAtRoom(r,a)];
function connected(r:MineExpansionRecipe,a:Address,b:Address){
  if(!inBounds(a)||!inBounds(b)||Math.abs(a.column-b.column)+Math.abs(a.row-b.row)!==1)return false;
  // Guaranteed connected tree of longitudinal trunk and lateral branches.
  // Sparse, canonical symmetric optional cross-links reconnect branches.
  if(a.row===b.row||a.column===0)return true;
  if(a.column===MINE_CHUNK_COLUMNS-1)return false; // real dead-end side drifts
  if(a.column===3&&Math.min(a.row,b.row)===0)return true;
  return hash(key(r,"reconnect/"+pairKey(a,b)))%7===0;
}
const neighborsOf=(r:MineExpansionRecipe,a:Address)=>[
  {column:a.column-1,row:a.row},{column:a.column+1,row:a.row},
  {column:a.column,row:a.row-1},{column:a.column,row:a.row+1},
].filter(b=>connected(r,a,b));
function seamTo(r:MineExpansionRecipe,a:Address,b:Address):Seam{
  const A=centerOf(r,a),B=centerOf(r,b),pair=pairKey(a,b),bits=hash(key(r,"seam/"+pair));
  const xDelta=B[0]-A[0],zDelta=B[1]-A[1];
  const offset=((bits%7)-3)*CAVE_CELL_M;
  const side:Side=xDelta<0?"left":xDelta>0?"right":zDelta<0?"near":"far";
  const point:Point=[(A[0]+B[0])*.5+(xDelta===0?offset:0),
    (A[1]+B[1])*.5+(zDelta===0?offset:0),(A[2]+B[2])*.5];
  return {id:r.ownerId+"/MINE/"+r.version+"/EDGE/"+pair,point,widthM:(bits&8)?3:4,clearanceM:2.7,other:ref(b),side};
}
/** Constant-size address query, stable independently of traversal order. */
export function mineExpansionChunk(r:MineExpansionRecipe,a:Address):MineExpansionChunk|undefined {
  if(!inBounds(a))return;
  const center=centerOf(r,a),bits=hash(key(r,"chamber/"+ordinal(a)));
  const giant=ordinal(a)!==0&&(ordinal(a)===17||bits%7===0);
  const radiusM=giant?8.5:5.75+(bits%3)*.25;
  const seams=neighborsOf(r,a).map(b=>seamTo(r,a,b));
  if(a.column===0&&a.row===0)seams.push({id:r.bridge.id,point:r.bridge.to,widthM:r.bridge.widthM,clearanceM:2.45,
    other:stockRef(r.stock.workChamber),side:"near"});
  return {address:{column:a.column,row:a.row},id:idOf(r,a),ownerId:r.ownerId,center,radiusM,
    clearanceM:giant?4.4:3.1,theme:giant?"large-work-hall":"haul-gallery",minX:center[0]-HALF,minZ:center[1]-HALF,seams};
}
function axis(chunk:MineExpansionChunk,seam:Seam,x:number,z:number){
  const [cx,cz]=chunk.center,[sx,sz]=seam.point;
  switch(seam.side){
    case "left":return {along:cx-x,cross:Math.abs(z-sz)};
    case "right":return {along:x-cx,cross:Math.abs(z-sz)};
    case "near":return {along:cz-z,cross:Math.abs(x-sx)};
    case "far":return {along:z-cz,cross:Math.abs(x-sx)};
  }
}
function floorAndClearance(chunk:MineExpansionChunk,x:number,z:number){
  const [, ,cy]=chunk.center;
  for(const seam of chunk.seams){
    const {along,cross}=axis(chunk,seam,x,z);
    if(along>=chunk.radiusM&&cross<=seam.widthM*.5+1e-9){
      const t=Math.max(0,Math.min(1,(along-chunk.radiusM)/(HALF-chunk.radiusM)));
      return {floor:cy+(seam.point[2]-cy)*t,clearance:chunk.clearanceM+(seam.clearanceM-chunk.clearanceM)*t};
    }
  }
  return {floor:cy,clearance:chunk.clearanceM};
}
function walkable(chunk:MineExpansionChunk,x:number,z:number){
  if(Math.hypot(x-chunk.center[0],z-chunk.center[1])<=chunk.radiusM)return true;
  return chunk.seams.some(s=>{
    const {along,cross}=axis(chunk,s,x,z);
    return along>=0&&along<=HALF&&cross<s.widthM*.5;
  });
}
/** Mirrors the native half-metre cell convention. One candidate cell per
 * half-open chunk address; matching floor corners can later be used by both
 * shell rendering and contact, but do not constitute installed ground. */
export function mineExpansionCell(chunk:MineExpansionChunk,i:number,j:number):MineExpansionCell|undefined {
  if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=CELLS||j>=CELLS)return;
  const X=chunk.minX+i*CAVE_CELL_M,Z=chunk.minZ+j*CAVE_CELL_M,
    x=X+CAVE_CELL_M*.5,z=Z+CAVE_CELL_M*.5;
  if(!walkable(chunk,x,z))return;
  const p=floorAndClearance(chunk,x,z),a=floorAndClearance(chunk,X,Z),
    b=floorAndClearance(chunk,X+CAVE_CELL_M,Z),c=floorAndClearance(chunk,X+CAVE_CELL_M,Z+CAVE_CELL_M),
    d=floorAndClearance(chunk,X,Z+CAVE_CELL_M);
  return {x,z,ownerId:chunk.ownerId,sectionId:chunk.id,floorYM:p.floor,
    floorCorners:[a.floor,b.floor,c.floor,d.floor],ceilingYM:p.floor+p.clearance,
    ceilingCorners:[a.floor+a.clearance,b.floor+b.clearance,c.floor+c.clearance,d.floor+d.clearance]};
}
/** Per-address shop-floor/air envelope and future dressing budget. This
 * evaluates at most 48Ã—48 candidate cells, never the neighboring world.
 * Guide points are NOT fixture positions or a light/collision certificate.
 * Measured centreline intervals must be checked from actual native mounts. */
export function measureMineExpansionChunk(chunk:MineExpansionChunk){
  let cells=0,volumeM3=0;
  for(let j=0;j<CELLS;j++)for(let i=0;i<CELLS;i++){
    const cell=mineExpansionCell(chunk,i,j);if(!cell)continue;
    cells++;volumeM3+=(cell.ceilingYM-cell.floorYM)*CAVE_CELL_M*CAVE_CELL_M;
  }
  const areaM2=cells*CAVE_CELL_M*CAVE_CELL_M,[cx,cz]=chunk.center;
  const routeGuides=chunk.seams.flatMap(seam=>[4,10].map(distanceM=>{
    const [sx,sz]=seam.point;
    const x=seam.side==="left"?cx-distanceM:seam.side==="right"?cx+distanceM:sx;
    const z=seam.side==="near"?cz-distanceM:seam.side==="far"?cz+distanceM:sz;
    return {id:chunk.id+"/ROUTE-LIGHT/"+seam.side+"/"+distanceM,edgeId:seam.id,distanceM,point:[x,z,floorAndClearance(chunk,x,z).floor] as Point};
  }));
  // Two first guide distances through the chamber centre are <= 8.55m;
  // successive guides on an arm are 6m, and paired guides across an edge
  // are 4m. This bounds the planning interval, not real mounted lighting.
  const first=routeGuides.filter(p=>p.distanceM===4).map(p=>Math.hypot(p.point[0]-cx,p.point[1]-cz,p.point[2]-chunk.center[2]));
  const maxGuideGapM=Math.max(Math.hypot(6,6*MINE_MAX_GRADE),2*Math.hypot(2,2*MINE_MAX_GRADE),
    ...first.flatMap((a,i)=>first.slice(i+1).map(b=>a+b)));
  const lightBudget=Math.min(16,Math.max(routeGuides.length,Math.ceil(volumeM3/72)));
  const propBudget=Math.min(24,Math.max(2,Math.floor(areaM2/13)+Math.floor(volumeM3/200)));
  const extra=lightBudget-routeGuides.length,phase=(hash(chunk.id+"/zone")%360)*Math.PI/180;
  // Suggested hall illumination zones distributed around a ring, not at
  // one centre point. Actual wall/post positions must be certified later.
  const chamberGuides=Array.from({length:extra},(_,i)=>{
    const angle=phase+i*2*Math.PI/extra,rad=chunk.radiusM*.72;
    const x=cx+Math.cos(angle)*rad,z=cz+Math.sin(angle)*rad;
    return {id:chunk.id+"/LIGHT-ZONE/"+i,point:[x,z,chunk.center[2]] as Point};
  });
  const propSlotIds=Array.from({length:propBudget},(_,i)=>chunk.id+"/PROP-SLOT/"+i);
  return {cellCount:cells,areaM2,volumeM3,routeGuides,chamberGuides,maxGuideGapM,lightBudget,propBudget,propSlotIds};
}
export function mineExpansionNeighbors(r:MineExpansionRecipe,s:MineExpansionSection):readonly MineExpansionSection[]{
  if(s.kind==="chunk")return mineExpansionChunk(r,s)?.seams.map(e=>e.other)??[];
  if(!r.stock.shell.rooms.some(room=>room.id===s.id))return [];
  const result=r.stock.shell.links.flatMap(e=>e.from===s.id?[stockRef(e.to)]:e.to===s.id?[stockRef(e.from)]:[]);
  if(s.id===r.stock.workChamber)result.push(ref(rootAddress));
  return result;
}
const exists=(r:MineExpansionRecipe,s:MineExpansionSection)=>s.kind==="chunk"?inBounds(s):r.stock.shell.rooms.some(room=>room.id===s.id);
const linked=(r:MineExpansionRecipe,a:MineExpansionSection,b:MineExpansionSection)=>mineExpansionNeighbors(r,a).some(s=>same(s,b));
function routeOrd(r:MineExpansionRecipe,s:MineExpansionSection){
  if(s.kind==="chunk")return ordinal(s);
  const list=stockMain(r),index=list.findIndex(room=>room.id===s.id);
  return index===-1?undefined:index-list.length;
}
function choose(r:MineExpansionRecipe,last:MineExpansionSection,used:readonly MineExpansionSection[],direction:1|-1){
  const candidates=mineExpansionNeighbors(r,last).filter(s=>!used.some(x=>same(x,s))),index=routeOrd(r,last);
  const forward=candidates.find(s=>index!==undefined&&routeOrd(r,s)===index+direction);
  if(forward)return forward;
  // At a branch retain a deterministic fallback, with explicit next choice
  // accepted by the caller before committing movement.
  return candidates.sort((a,b)=>{
    const A=routeOrd(r,a),B=routeOrd(r,b);
    if(A!==undefined&&B!==undefined)return direction*(A-B);
    const ka=JSON.stringify(a),kb=JSON.stringify(b);return ka<kb?-1:ka>kb?1:0;
  })[0];
}
/** Lists at most last 3 actual traversed sections and next 3 along the chosen
 * path. Entrance identity is permanent metadata, not an always-rendered mesh. */
export function planMineExpansionWindow(r:MineExpansionRecipe,current:MineExpansionSection,
  behind:readonly MineExpansionSection[]=[],ahead:readonly MineExpansionSection[]=[],direction:1|-1=1,
  history:readonly MineExpansionSection[]=behind):MineExpansionWindow|undefined {
  if((direction!==1&&direction!==-1)||!exists(r,current)||behind.length>3||ahead.length>3||history.length>3)return;
  let recent=current;
  for(const s of history){if(!exists(r,s)||!linked(r,recent,s))return;recent=s;}
  const visited=[current];
  for(const chain of [behind,ahead]){
    let prior=current;
    for(const s of chain){
      if(!exists(r,s)||visited.some(x=>same(x,s))||!linked(r,prior,s))return;
      visited.push(s);prior=s;
    }
  }
  const future=[...ahead];
  while(future.length<MINE_CHUNK_WINDOW_RADIUS){
    const next=choose(r,future.at(-1)??current,[...visited,...future],direction);
    if(!next)break;
    future.push(next);
  }
  const sections=[...behind.slice().reverse(),current,...future];
  const chunks=sections.flatMap(s=>s.kind==="chunk"?[mineExpansionChunk(r,s)!]:[]);
  return {current,behind:[...behind],ahead:future,direction,history:[...history],sections,chunks};
}
/** Commit one adjacent step. If walking backwards, old forward sections form
 * the new actual history and the old back trail becomes the look-ahead path.
 * No retained mesh array or traversal history grows with world size. */
export function advanceMineExpansionWindow(r:MineExpansionRecipe,w:MineExpansionWindow,target:MineExpansionSection):MineExpansionWindow|undefined {
  if(!exists(r,target)||!linked(r,w.current,target))return;
  const reverse=!!w.behind[0]&&same(w.behind[0],target);
  const forward=!!w.ahead[0]&&same(w.ahead[0],target);
  const desiredBehind=reverse?[w.current,...w.ahead]:[w.current,...w.behind];
  const behind:MineExpansionSection[]=[];
  for(const s of desiredBehind){
    if(same(s,target)||behind.some(x=>same(x,s))||!linked(r,behind.at(-1)??target,s))break;
    behind.push(s);if(behind.length===MINE_CHUNK_WINDOW_RADIUS)break;
  }
  const intended=reverse?w.behind.slice(1):forward?w.ahead.slice(1):[];
  const ahead:MineExpansionSection[]=[];
  for(const s of intended){
    if(same(s,target)||[...behind,...ahead].some(x=>same(x,s))||!linked(r,ahead.at(-1)??target,s))break;
    ahead.push(s);
  }
  return planMineExpansionWindow(r,target,behind,ahead,reverse?(w.direction===1?-1:1):w.direction,[w.current,...w.history].slice(0,3));
}

/** Prewarm a chosen branch before committing a physical step. Reorient the
 * prepared route on explicit reversal, while retaining the actual history. */
export function chooseMineExpansionAhead(r:MineExpansionRecipe,w:MineExpansionWindow,target:MineExpansionSection){
  if(!exists(r,target)||!linked(r,w.current,target))return;
  if(w.ahead[0]&&same(w.ahead[0],target))return w;
  if(w.behind[0]&&same(w.behind[0],target))
    return planMineExpansionWindow(r,w.current,w.ahead,w.behind,w.direction===1?-1:1,w.history);
  const behind:MineExpansionSection[]=[];
  for(const old of w.behind){if(same(old,target))break;behind.push(old);}
  return planMineExpansionWindow(r,w.current,behind,[target],w.direction,w.history);
}
