import assert from "node:assert/strict";
import test from "node:test";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {caveMouthFootprint} from "../src/cave-runtime-packet.ts";
import {buildMineShell} from "../src/mine-shell-geometry.ts";
import {CAVE_CELL_M} from "../src/cave-shell-mesh.ts";
import {MINE_CHUNK_SIZE_M,MINE_CHUNK_COLUMNS,MINE_CHUNK_ROWS,MINE_MAX_GRADE,planMineExpansion,
  mineExpansionChunk,mineExpansionCell,mineExpansionNeighbors,measureMineExpansionChunk,
  planMineExpansionWindow,advanceMineExpansionWindow,chooseMineExpansionAhead,type MineExpansionSection} from "../src/mine-expansion-topology.ts";

const seed="ADVISOR-0126-ALDERWICK",id=seed+"/COUNTRYSIDE/-194/30/0/ENTRANCE";
const tile=inspectionTile(-49486.180145587496,7858.221464643144);assert(tile);
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
const natural=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:natural.replaced});if(natural.replaced)data.terrain=natural.geometry;
data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
const mouth=data.mineMouthReceipts?.find(m=>m.interiorId===id);assert(mouth);
const footprint=caveMouthFootprint(mouth),recipe=planMineExpansion(seed,footprint);assert(recipe);
const native=buildMineShell(recipe.stock,recipe.stock.shell.rooms.map(r=>r.id));assert(native);assert.equal(recipe.stock.variant,"shallow-braced");
const count=MINE_CHUNK_SIZE_M/CAVE_CELL_M,stockGroundArea=native.cellCount*CAVE_CELL_M**2;
const ref=(column:number,row:number):MineExpansionSection=>({kind:"chunk",column,row});
const same=(a:MineExpansionSection,b:MineExpansionSection)=>JSON.stringify(a)===JSON.stringify(b);
const almost=(a:number,b:number,e=1e-8)=>assert(Math.abs(a-b)<e, String([a,b]));

test("exact native mouth retains stock ownership; candidate walkable area exceeds 100x with bounded per-address cells",()=>{
 assert.equal(stockGroundArea,88);assert.equal(recipe.stock.shell.interiorId,mouth.interiorId);
 assert.equal(recipe.surfaceKey,mouth.tileKey);assert.equal(recipe.admission,"requires-native-volume-and-contact");
 assert.deepEqual(recipe.bridge.from,recipe.stock.shell.rooms.find(r=>r.id===recipe.stock.workChamber)!.point);
 assert.equal(recipe.startZ,25.5);assert(Math.abs(recipe.bridge.grade)<=MINE_MAX_GRADE+1e-8);
 assert.equal(native.ground(...recipe.bridge.from.slice(0,2) as [number,number],id)?.owner,recipe.stock.workChamber);
 const root=mineExpansionChunk(recipe,ref(0,0) as {column:number;row:number})!;
 assert(root.seams.some(s=>s.id===recipe.bridge.id&&s.other.kind==="stock"&&s.other.id===recipe.stock.workChamber));
 assert.equal(mineExpansionChunk(recipe,{column:-1,row:0}),undefined);
 assert.equal(mineExpansionChunk(recipe,{column:0,row:MINE_CHUNK_ROWS}),undefined);
 assert.equal(mineExpansionCell(root,count,0),undefined);
 let areaM2=0,volumeM3=0,maxCells=0,large=0; const measures=[];
 const visited=new Set<string>();
 // The complete area audit is offline evidence only; production queries do not enumerate this grid.
 for(let row=0;row<MINE_CHUNK_ROWS;row++)for(let column=0;column<MINE_CHUNK_COLUMNS;column++){
  const c=mineExpansionChunk(recipe,{column,row})!,m=measureMineExpansionChunk(c);
  assert.equal(c.ownerId,id);assert(c.minZ>=recipe.startZ);assert(m.cellCount<=count**2);
  assert(!visited.has(c.id));visited.add(c.id);areaM2+=m.areaM2;volumeM3+=m.volumeM3;maxCells=Math.max(maxCells,m.cellCount);
  if(c.theme==="large-work-hall"){assert(c.radiusM>=8.5);large++;}
  measures.push({c,m});
 }
 assert(areaM2>=100*stockGroundArea);
 assert(large>0&&large<visited.size);
 assert(measures.filter(({c})=>c.theme==="large-work-hall").every(({m})=>m.volumeM3>400));
 const small=measures.filter(({c})=>c.theme==="haul-gallery").sort((a,b)=>a.m.volumeM3-b.m.volumeM3)[0].m;
 const big=measures.filter(({c})=>c.theme==="large-work-hall").sort((a,b)=>b.m.volumeM3-a.m.volumeM3)[0].m;
 assert(big.lightBudget>small.lightBudget&&big.propBudget>small.propBudget);
 for(const {m,c} of measures){
  assert(m.maxGuideGapM<=10);assert(m.lightBudget>=m.routeGuides.length&&m.lightBudget<=16&&m.propBudget<=24);
  assert(m.routeGuides.every(g=>g.distanceM===4||g.distanceM===10));
  assert.equal(m.chamberGuides.length+m.routeGuides.length,m.lightBudget);
  assert.equal(m.propSlotIds.length,m.propBudget);
  assert.equal(new Set(m.propSlotIds).size,m.propBudget);
  for(const guide of m.chamberGuides)almost(Math.hypot(guide.point[0]-c.center[0],guide.point[1]-c.center[1]),c.radiusM*.72);
  if(c.theme==="large-work-hall")assert(m.chamberGuides.length>=2);
 }
 console.log("WP-044 candidate area audit",JSON.stringify({stockGroundArea,areaM2,ratio:areaM2/stockGroundArea,volumeM3,
  totalSections:visited.size,large,maxCells,maxSevenCellBound:7*count**2,small:{lights:small.lightBudget,props:small.propBudget},big:{lights:big.lightBudget,props:big.propBudget}}));
});

test("every canonical edge reciprocates exact width, ID, floor and ceiling vertices; no unsupported seam openings",()=>{
 const byBoundary=(chunk:NonNullable<ReturnType<typeof mineExpansionChunk>>,side:string,k:number)=>{
  const vertical=side==="near"||side==="far",i=vertical?k:side==="left"?0:count-1,j=vertical?(side==="near"?0:count-1):k;
  const cell=mineExpansionCell(chunk,i,j);
  if(!cell)return;
  const corners=side==="near"?[0,1]:side==="far"?[3,2]:side==="left"?[0,3]:[1,2];
  return {floor:corners.map(n=>cell.floorCorners[n]),ceil:corners.map(n=>cell.ceilingCorners[n])};
 };
 const opposite={left:"right",right:"left",near:"far",far:"near"} as const;
 const direction=(side:string)=> side==="left"?[-1,0]:side==="right"?[1,0]:side==="near"?[0,-1]:[0,1];
 let seamCount=0,checkedBoundaryCells=0,maxGrade=0,flat=0,up=0,down=0,branch=0,deadEnd=0;
 for(let row=0;row<MINE_CHUNK_ROWS;row++)for(let column=0;column<MINE_CHUNK_COLUMNS;column++){
  const c=mineExpansionChunk(recipe,{column,row})!,edges=c.seams.filter(s=>s.other.kind==="chunk");
  if(edges.length>=3)branch++;if(edges.length===1)deadEnd++;
  for(let j=0;j<count;j++)for(let i=0;i<count;i++){
   const cell=mineExpansionCell(c,i,j);if(!cell)continue;
   const [a,b,d,e]=cell.floorCorners, slopes=[Math.abs(b-a),Math.abs(d-b),Math.abs(d-e),Math.abs(e-a)].map(x=>x/CAVE_CELL_M);
   maxGrade=Math.max(maxGrade,...slopes);assert(slopes.every(s=>s<=MINE_MAX_GRADE+1e-8));
   for(let n=0;n<4;n++)assert(cell.ceilingCorners[n]-cell.floorCorners[n]>=2.45-1e-8);
   if(i+1<count){const next=mineExpansionCell(c,i+1,j);if(next){almost(b,next.floorCorners[0]);almost(d,next.floorCorners[3]);}}
   if(j+1<count){const next=mineExpansionCell(c,i,j+1);if(next){almost(e,next.floorCorners[0]);almost(d,next.floorCorners[1]);}}
  }
  for(const side of ["left","right","near","far"] as const){
   const seam=c.seams.find(s=>s.side===side);
   if(!seam){for(let k=0;k<count;k++)assert.equal(byBoundary(c,side,k),undefined);continue;}
   if(seam.other.kind==="stock"){
    assert.equal(seam.id,recipe.bridge.id);assert(side==="near");
    const cells=Array.from({length:count},(_,k)=>byBoundary(c,side,k)).filter(Boolean);
    assert.equal(cells.length,seam.widthM/CAVE_CELL_M);
    for(const cell of cells)for(const y of cell!.floor)almost(y,recipe.entranceY);
    continue;
   }
   const other=mineExpansionChunk(recipe,seam.other)!,reverse=other.seams.find(s=>s.id===seam.id)!;
   assert(reverse);assert.equal(reverse.side,opposite[side]);assert.deepEqual(reverse.point,seam.point);
   assert.equal(reverse.widthM,seam.widthM);assert.equal(reverse.clearanceM,seam.clearanceM);
   assert(same(reverse.other,ref(column,row)));
   const physical=direction(side);
   almost(other.center[0]-c.center[0],physical[0]*MINE_CHUNK_SIZE_M);
   almost(other.center[1]-c.center[1],physical[1]*MINE_CHUNK_SIZE_M);
   const slope=(other.center[2]-c.center[2]);if(Math.abs(slope)<1e-8)flat++;else if(slope>0)up++;else down++;
   let open=0;for(let k=0;k<count;k++){
    const a=byBoundary(c,side,k),b=byBoundary(other,opposite[side],k);
    assert.equal(Boolean(a),Boolean(b));if(a&&b){
     for(let n=0;n<2;n++){almost(a.floor[n],b.floor[n]);almost(a.ceil[n],b.ceil[n]);almost(a.floor[n],seam.point[2]);}
     open++;
    }
    checkedBoundaryCells++;
   }
   assert.equal(open,seam.widthM/CAVE_CELL_M);seamCount++;
  }
 }
 assert(flat>0&&up>0&&down>0&&branch>0&&deadEnd>0);assert(seamCount/2>MINE_CHUNK_COLUMNS*MINE_CHUNK_ROWS-1,"must reconnect after branching");
 // Graph connected via bounded adjacency queries; offline test only.
 const reached=new Set<string>(),queue=[ref(0,0)];
 for(let i=0;i<queue.length;i++){
  const s=queue[i],k=JSON.stringify(s);if(reached.has(k))continue;
  reached.add(k);for(const next of mineExpansionNeighbors(recipe,s))if(next.kind==="chunk"&&!reached.has(JSON.stringify(next)))queue.push(next);
 }
 assert.equal(reached.size,MINE_CHUNK_COLUMNS*MINE_CHUNK_ROWS);
 console.log("WP-044 seam audit",JSON.stringify({seams:seamCount/2,checkedBoundaryCells,maxGrade,flat:flat/2,up,down,branch,deadEnd}));
});

test("seven-section window slides one section; branch selection and reversal preserve seed and actual bounded history",()=>{
 const entrance:MineExpansionSection={kind:"stock",id:recipe.stock.shell.entranceId};
 let w=planMineExpansionWindow(recipe,entrance)!;assert.deepEqual(w.behind,[]);assert.equal(w.ahead.length,3);
 assert.equal(w.chunks.length,0);assert.equal(w.history.length,0);
 for(let n=0;n<5;n++){w=advanceMineExpansionWindow(recipe,w,w.ahead[0])!;assert(w);assert(w.sections.length<=7);}
 assert.equal(w.current.kind,"stock");assert.equal(w.sections.length,7);
 w=advanceMineExpansionWindow(recipe,w,ref(0,0))!;
 assert(same(w.current,ref(0,0)));assert.equal(w.behind.length,3);assert.equal(w.ahead.length,3);
 assert.equal(w.sections.length,7);
 const preparedFar=chooseMineExpansionAhead(recipe,w,ref(0,1))!;
 assert(preparedFar&&same(preparedFar.ahead[0],ref(0,1)));assert.deepEqual(preparedFar.history,w.history);
 const branch=advanceMineExpansionWindow(recipe,preparedFar,ref(0,1))!;
 assert(branch.sections.length<=7);assert(same(branch.current,ref(0,1)));assert(same(branch.history[0],ref(0,0)));
 assert.equal(advanceMineExpansionWindow(recipe,w,ref(9,9)),undefined);
 assert.equal(planMineExpansionWindow(recipe,ref(0,0),[],[ref(9,9)]),undefined);
 const a=advanceMineExpansionWindow(recipe,w,w.ahead[0])!;const b=advanceMineExpansionWindow(recipe,a,a.ahead[0])!;
 assert.equal(a.sections.length,7);assert.equal(b.sections.length,7);
 assert.deepEqual(a.sections.slice(0,6),w.sections.slice(1));
 assert.deepEqual(b.sections.slice(0,6),a.sections.slice(1));
 const back=advanceMineExpansionWindow(recipe,b,b.behind[0])!;
 assert(back&&same(back.current,a.current));assert.equal(back.sections.length,7);
 assert.deepEqual(back.history,[b.current,...b.history].slice(0,3));
 const restored=advanceMineExpansionWindow(recipe,back,b.current)!;
 assert(restored&&same(restored.current,b.current));
 for(const c of restored.chunks){assert.deepEqual(c,mineExpansionChunk(recipe,c.address));}
 assert.deepEqual(planMineExpansion(seed,footprint),recipe);
 assert.equal(planMineExpansion(seed+"-another",footprint),undefined);
 const alternateSeed=seed+"-another",alternate=planMineExpansion(alternateSeed,{...footprint,
  interiorId:footprint.interiorId.replace(seed,alternateSeed),outsideSurfaceKey:footprint.outsideSurfaceKey.replace(seed,alternateSeed)})!;
 assert(alternate);
 assert.notDeepEqual(mineExpansionChunk(alternate,{column:3,row:4}),mineExpansionChunk(recipe,{column:3,row:4}));
});
