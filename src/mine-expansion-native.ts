import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import type {buildCaveShell} from "./cave-shell-mesh.ts";
import {CAVE_CELL_M as S} from "./cave-shell-mesh.ts";
import {mineExpansionChunk,mineExpansionCell,planMineExpansion,type MineExpansionCell,type MineExpansionChunk} from "./mine-expansion-topology.ts";
import type {MineLantern} from "./mine-lantern-pilot.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import {inspectionTile} from "./inspection-view.ts";
import {nearbyWilderness} from "./wilderness.ts";
import {finalSurfaceAt,WORLD_SEED} from "./world.ts";
import type {FinalSurface} from "./final-surface.ts";

const certifiedCandidates=new WeakSet<object>();
const MIN_COVER_M=3, MAX_CELLS=2304, MAX_WORLD_SECTIONS=7;
type Shell=NonNullable<ReturnType<typeof buildCaveShell>>;
type XYZ=readonly [number,number,number];
type Cell=MineExpansionCell & {i:number;j:number};
type RoofSupport=(sourceX:number,sourceZ:number)=>number|undefined;
export type MineRoofStamp=Readonly<{tileKey:string;serial:number;heightM:number}>;
type StampedRoofSupport=(sourceX:number,sourceZ:number)=>MineRoofStamp|undefined;
type CertifiedChunk=Readonly<{chunk:MineExpansionChunk;cells:Map<string,Cell>;minimumCoverM:number}>;
const key=(i:number,j:number)=>`${i}/${j}`;

/** Canonical surface authority is checked before requesting any native roof
 * support; decks, water, reservations and unknown height cannot qualify. */
export function mineRoofSurfaceEligible(g:Pick<FinalSurface,"water"|"deckHeight"|"reservedUse"|"groundHeight">){
 return g.water.kind==="none"&&g.deckHeight===null&&!g.reservedUse&&Number.isFinite(g.groundHeight);
}

/** Exact native owner, not a world-wide claim. Canonical source and the
 * actual installed fine-terrain support must both certify every cell's cover.
 * A missing or conflicting receipt returns the unmodified stock shell. */
function prepareMineExtension(seed:string,mouth:CaveMouthReceipt,roofSupport:RoofSupport,reciprocal:boolean){
 const OWNER=mouth.interiorId;
 if(seed!==WORLD_SEED||!OWNER.startsWith(seed+"/")||mouth.widthM!==3.3||mouth.heightM!==3.1||![mouth.sourceX,mouth.sourceZ,mouth.thresholdHeightM,mouth.yawRad].every(Number.isFinite))return;
 if(inspectionTile(mouth.sourceX,mouth.sourceZ)?.key!==mouth.tileKey)return;
 const metric=sourceUnitsPerMetreAt(mouth.sourceZ);
 // Source-space radius covers the full possible pair and a foreign mine's own expansion even at high latitudes.
 const sites=nearbyWilderness(mouth.sourceX,mouth.sourceZ,180*Math.max(metric.x,metric.z),512);
 const exact=sites.find(s=>s.code===OWNER&&s.kind==="mine");
 if(!exact||sites.length>=512||exact.x!==mouth.sourceX||exact.z!==mouth.sourceZ||exact.yaw!==mouth.yawRad||
   Math.abs(exact.canonicalPosition.elevation-mouth.thresholdHeightM)>.001)return;
 // The complete bounded source query covers at least 180 physical metres, larger
 // than all existing stock underground spans. No foreign underground
 // volume may be assumed clear merely from a matching exterior owner.
 if(sites.some(s=>s.code!==OWNER&&["mine","cave","dungeon"].includes(s.kind)))return;
 const m=sourceUnitsPerMetreAt(mouth.sourceZ),c=Math.cos(mouth.yawRad),s=Math.sin(mouth.yawRad);
 const source=(x:number,z:number)=>({x:wrapSourceX(mouth.sourceX+(x*c-z*s)*m.x),z:mouth.sourceZ+(x*s+z*c)*m.z});
 const plan=planMineExpansion(seed,{kind:"installed-surface-mouth",interiorId:OWNER,outsideSurfaceKey:mouth.tileKey,widthM:mouth.widthM,
   thresholdHeightM:mouth.thresholdHeightM,approachDepthM:2});
 if(!plan)return;
 const chunk=mineExpansionChunk(plan,{column:0,row:0});if(!chunk)return;
 const probeCache=new Map<string,number>();
 const cover=(x:number,z:number,roof:number)=>{
  const k=`${x}/${z}`;let height=probeCache.get(k);
  if(height===undefined){const p=source(x,z),canonical=finalSurfaceAt(p.x,p.z);
    if(!mineRoofSurfaceEligible(canonical))return false;
    const native=roofSupport(p.x,p.z);if(!Number.isFinite(native))return false;
    height=Math.min(native!,canonical.groundHeight);probeCache.set(k,height);}
  return height-mouth.thresholdHeightM-roof>=MIN_COVER_M;
 };
 const certify=(candidate:MineExpansionChunk):CertifiedChunk|undefined=>{
  const cells=new Map<string,Cell>();let minCover=Infinity;
  function checked(x:number,z:number,roof:number){
   if(!cover(x,z,roof))return false;
   minCover=Math.min(minCover,probeCache.get(`${x}/${z}`)!-mouth.thresholdHeightM-roof);return true;
  }
  for(let j=0;j<48;j++)for(let i=0;i<48;i++){
   const a=mineExpansionCell(candidate,i,j);if(!a)continue;
   for(const [u,v,k] of [[-.25,-.25,0],[.25,-.25,1],[.25,.25,2],[-.25,.25,3]])
    if(!checked(a.x+u,a.z+v,a.ceilingCorners[k]))return;
   if(!checked(a.x,a.z,Math.max(a.ceilingYM,...a.ceilingCorners)))return;
   cells.set(key(i,j),{...a,i,j});
  }
  return cells.size>0&&cells.size<=MAX_CELLS?{chunk:candidate,cells,minimumCoverM:minCover}:undefined;
 };
 const first=certify(chunk);if(!first)return;
 const {cells,minimumCoverM}=first;
 // Only the real longitudinal continuation of the native topology is this
 // finite pair. Both opposite seam declarations and all shared floor/roof
 // edge vertices must match before either cap can be omitted.
 let neighbor:CertifiedChunk|undefined;
 if(reciprocal){
  const forward=chunk.seams.find(s=>s.side==="far"&&s.other.kind==="chunk");
  const next=forward?.other.kind==="chunk"?mineExpansionChunk(plan,forward.other):undefined;
  const reverse=next?.seams.find(s=>s.id===forward?.id&&s.side==="near"&&s.other.kind==="chunk"&&
    s.other.column===chunk.address.column&&s.other.row===chunk.address.row);
  if(next&&reverse&&forward&&next.ownerId===chunk.ownerId&&next.minX===chunk.minX&&next.minZ===chunk.minZ+48*S&&
    reverse.widthM===forward.widthM&&reverse.clearanceM===forward.clearanceM&&reverse.point.every((v,i)=>v===forward.point[i])){
   const admitted=certify(next);
   if(admitted){
    let count=0,valid=true;
    for(let i=0;i<48;i++){
     const A=cells.get(key(i,47)),B=admitted.cells.get(key(i,0));
     if(Boolean(A)!==Boolean(B)){valid=false;break;}
     if(!A||!B)continue;
     if(Math.abs(A.x-forward.point[0])>=forward.widthM*.5||A.ownerId!==B.ownerId||
       Math.abs(A.floorCorners[3]-B.floorCorners[0])>1e-8||Math.abs(A.floorCorners[2]-B.floorCorners[1])>1e-8||
       Math.abs(A.ceilingCorners[3]-B.ceilingCorners[0])>1e-8||Math.abs(A.ceilingCorners[2]-B.ceilingCorners[1])>1e-8){valid=false;break;}
     count++;
    }
    if(valid&&count===Math.round(forward.widthM/S)&&count>=3)neighbor=admitted;
   }
  }
 }
 const certified={plan,chunk,cells,cover,minimumCoverM,neighbor};certifiedCandidates.add(certified);return certified;
}

/** Legacy first-only native control; production requires the stamped pair
 * preparation below so the two current native tiles are proven together. */
export function prepareFirstMineExtension(seed:string,mouth:CaveMouthReceipt,roofSupport:RoofSupport){
 return prepareMineExtension(seed,mouth,roofSupport,false);
}
export function prepareReciprocalMineExtension(seed:string,mouth:CaveMouthReceipt,roofSupport:StampedRoofSupport,allowPair=true){
 const stamps=new Map<string,number>();let stale=false;
 const candidate=prepareMineExtension(seed,mouth,(x,z)=>{
  const tile=inspectionTile(x,z),r=roofSupport(x,z);
  if(!r)return;
  if(!tile||r.tileKey!==tile.key||!Number.isSafeInteger(r.serial)||r.serial<=0||!Number.isFinite(r.heightM)){stale=true;return;}
  const old=stamps.get(r.tileKey);if(old!==undefined&&old!==r.serial){stale=true;return;}
  stamps.set(r.tileKey,r.serial);return r.heightM;
 },allowPair);
 return stale?undefined:candidate;
}
export type PreparedMineExtension=NonNullable<ReturnType<typeof prepareFirstMineExtension>>;
/** One bounded cell map. Match the exact old WORK far wall, remove only its
 * contiguous native opening, and use the original roof vertices at the seam.
 * All other edges, including not-yet-loaded neighbour chunks, emit wall/contact.
 * The returned geometry and ground closure are one atomic candidate. */
function appendMineExtension(stock:Shell,admission:PreparedMineExtension,active:readonly string[],allowPair:boolean): (Shell & {extension:{chunkId:string;chunkIds:readonly string[];lanterns:readonly MineLantern[]}})|undefined {
 const {plan,chunk,cover}=admission;
 if(!certifiedCandidates.has(admission)||stock.interiorId!==plan.ownerId||!active.includes(plan.stock.workChamber)||active.length+1>MAX_WORLD_SECTIONS||
  new Set(active).size!==active.length||!active.every(id=>plan.stock.shell.rooms.some(r=>r.id===id)))return;
 const neighbor=allowPair&&active.length+2<=MAX_WORLD_SECTIONS?admission.neighbor:undefined;
 const cells=new Map(admission.cells);
 if(neighbor)for(const cell of neighbor.cells.values())cells.set(key(cell.i,cell.j+48),{...cell,j:cell.j+48});
 const g=stock.geometry,removed=new Set<number>(),seamRoofs=new Map<number,number>(),seamCells=new Set<number>();
 // Stock cave shell emits six indices per quad. Exact native far wall is
 // identified by its four positions, floor grade and WORK footprint.
 for(let i=0;i<g.indices.length;i+=6){
  const verts=[...new Set(g.indices.subarray(i,i+6))].map(j=>[g.positions[j*3],g.positions[j*3+1],g.positions[j*3+2]] as XYZ);
  if(verts.length!==4||verts.some(v=>Math.abs(v[2]-plan.startZ)>1e-6))continue;
  const xs=[...new Set(verts.map(v=>v[0]))].sort((a,b)=>a-b);
  if(xs.length!==2||xs[0]<-plan.bridge.widthM*.5||xs[1]>plan.bridge.widthM*.5||xs[1]-xs[0]!==S)continue;
  const col=(xs[0]-chunk.minX)/S;if(!Number.isInteger(col)||!cells.has(key(col,0)))continue;
  if(stock.ground((xs[0]+xs[1])*.5,plan.startZ-.25,plan.ownerId)?.owner!==plan.stock.workChamber)continue;
  for(const x of xs){const ys=verts.filter(v=>v[0]===x).map(v=>v[1]).sort((a,b)=>a-b);
   if(ys.length!==2||Math.abs(ys[0]-plan.entranceY)>1e-5||ys[1]-ys[0]<2.2||!cover(x,plan.startZ,ys[1]))return;
   if(seamRoofs.has(x)&&seamRoofs.get(x)!==ys[1])return;seamRoofs.set(x,ys[1]);}
  removed.add(i);seamCells.add(col);
 }
 if(seamCells.size<3||seamCells.size!==removed.size)return;
 const cols=[...seamCells].sort((a,b)=>a-b);if(cols.at(-1)!-cols[0]+1!==cols.length)return;
 const positions=Array.from(g.positions),normals=Array.from(g.normals),colors=Array.from(g.colors),indices:number[]=[],supports:StructureSurfaceRange[]=[];
 const ranges=new Map(stock.supports.map(r=>[r[0],r[1]]));
 for(let i=0;i<g.indices.length;i+=6){if(removed.has(i))continue;
  if(ranges.has(i)){if(ranges.get(i)!==i+6)return;supports.push([indices.length,indices.length+6]);}
  indices.push(...g.indices.subarray(i,i+6));}
 const quad=(a:XYZ,b:XYZ,c:XYZ,d:XYZ,color:readonly number[],ground=false)=>{
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);
  if(len<1e-9)return false;
  const p=positions.length/3,start=indices.length;for(const q of [a,b,c,d]){positions.push(...q);normals.push(...n.map(a=>a/len));colors.push(...color);}
  indices.push(p,p+1,p+2,p,p+2,p+3);if(ground)supports.push([start,indices.length]);return true;
 };
 const rock=[91,86,76,255],earth=[102,88,73,255],roof=[68,65,57,255];
 let frontier=0;
 const mounts:{x:number;z:number;facingX:1|-1;facingZ?:1|-1;y:number;key:string;owner:string}[]=[];
 for(const cell of cells.values()){
  const {i,j,floorCorners:f,ceilingCorners:r}=cell,x=cell.x-.25,z=cell.z-.25,X=x+S,Z=z+S;
  const a:XYZ=[x,f[0],z],b:XYZ=[X,f[1],z],c:XYZ=[X,f[2],Z],d:XYZ=[x,f[3],Z];
  const E=j===0?seamRoofs.get(x)??r[0]:r[0],F=j===0?seamRoofs.get(X)??r[1]:r[1];
  const e:XYZ=[x,E,z],h:XYZ=[x,r[3],Z],g1:XYZ=[X,r[2],Z],f1:XYZ=[X,F,z];
  if(!quad(a,d,c,b,earth,true)||!quad(e,f1,g1,h,roof))return;
  for(const [di,dj,A,B,C,D] of [[-1,0,a,e,h,d],[1,0,b,c,g1,f1],[0,1,d,h,g1,c],[0,-1,a,b,f1,e]] as const){
   if(cells.has(key(i+di,j+dj))||(j===0&&dj===-1&&seamCells.has(i)))continue;
   if(!quad(A,B,C,D,rock))return;frontier++;
   // Only permanent side boundaries; never mount on a capped seam that
   // may become a passable frontier in a future window.
   if(i+di<0||i+di>=48||j%48+dj<0||j%48+dj>=48)continue;
   const mx=(A[0]+C[0])*.5, mz=(A[2]+C[2])*.5, floorYM=Math.min(A[1],B[1],C[1],D[1]);
   mounts.push({x:mx-di*.057,z:mz-dj*.057,y:floorYM+1.65,facingX:(di===1?-1:1),
     ...(dj?{facingZ:(dj===1?-1:1) as 1|-1}:{}),key:`${i}/${j%48}/${di}/${dj}`,owner:cell.sectionId});
  }
 }
 const combined:Geometry={positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),indices:Uint32Array.from(indices)};
 // Exact triangular interpolation matches the same diagonal as quad(a,d,c,b).
 // No conceptual floor may return support outside the emitted cell map.
 const locate=(x:number,z:number)=>cells.get(key(Math.floor((x-chunk.minX)/S),Math.floor((z-chunk.minZ)/S)));
 // Route stations along the main axis and lateral branch. Select actual
 // native wall faces (not plan-guide coordinates) nearest each station.
 const lanterns:MineLantern[]=[];
 const activeChunks=neighbor?[chunk,neighbor.chunk]:[chunk];
 for(const nativeChunk of activeChunks){
  const [cx,cz]=nativeChunk.center,sign=plan.xSign;
  // Preserve the first native chunk's seven relative wall stations. The
  // neighboring hall uses identical bounded local routes and actual mounts,
  // never a light on the reciprocal or a still-capped outer face.
  const guides:readonly (readonly [number,number])[]=[[cx,cz-8.5],[cx,cz-2.5],[cx-4*sign,cz],[cx,cz+3.5],[cx,cz+9.5],[cx+8*sign,cz],[cx+11*sign,cz]];
  for(const [x,z] of guides){
   const choices=mounts.filter(m=>m.owner===nativeChunk.id&&!lanterns.some(l=>Math.hypot(l.center[0]-m.x,l.center[2]-m.z)<2.5))
    .map(m=>({m,dist:Math.hypot(x-m.x,z-m.z)})).sort((a,b)=>a.dist-b.dist||a.m.key.localeCompare(b.m.key));
   const m=choices[0]?.m;if(!m||choices[0].dist>5.8)return;
   const fx=m.facingZ?0:m.facingX,fz=m.facingZ??0,k={kind:"light" as const,x0:m.x-.063,x1:m.x+.063,z0:m.z-.063,z1:m.z+.063};
   lanterns.push({id:nativeChunk.id+"/wall-lantern/"+m.key,owner:nativeChunk.id,frameId:nativeChunk.id+"/wall/"+m.key,
    center:[m.x,m.y,m.z],head:[m.x+fx*.052,m.y,m.z+fz*.052],stationM:Math.hypot(m.x,m.z),facingX:m.facingX,
    ...(m.facingZ?{facingZ:m.facingZ}:{}),keepout:k});
  }
 }
 return {...stock,extension:{chunkId:chunk.id,chunkIds:activeChunks.map(c=>c.id),lanterns},geometry:combined,supports,cellCount:stock.cellCount+cells.size,frontierFaces:stock.frontierFaces+frontier,
  nativeCellOwner(x,z){return stock.nativeCellOwner(x,z)??locate(x,z)?.sectionId;},
  loadedNativeWall(i,j,di,dj){if(j===Math.round(plan.startZ/S)-1&&dj===1&&seamCells.has(i-chunk.minX/S))return;
   const ci=i-Math.round(chunk.minX/S),cj=j-Math.round(chunk.minZ/S),cell=cells.get(key(ci,cj));
   if(cell&&Math.abs(di)+Math.abs(dj)===1){if(cells.has(key(ci+di,cj+dj))||(cj===0&&dj===-1&&seamCells.has(ci)))return;return cell.sectionId;}
   return stock.loadedNativeWall(i,j,di,dj);},
  ground(x,z,id){const old=stock.ground(x,z,id);if(old)return old;if(id!==plan.ownerId||!Number.isFinite(x)||!Number.isFinite(z))return;
   const a=locate(x,z);if(!a)return;const u=(x-(a.x-.25))/S,v=(z-(a.z-.25))/S,[f0,f1,f2,f3]=a.floorCorners;
   const dx=v>=u?f2-f3:f1-f0,dz=v>=u?f3-f0:f2-f1;
   return {owner:a.sectionId,heightM:f0+dx*u+dz*v,slope:Math.hypot(dx,dz)/S};}
 };
}

/** A failed reciprocal geometry/light admission preserves the independently
 * certified first chunk and its real cap instead of losing stock access. */
export function appendFirstMineExtension(stock:Shell,admission:PreparedMineExtension,active:readonly string[]){
 return appendMineExtension(stock,admission,active,true)??(admission.neighbor?appendMineExtension(stock,admission,active,false):undefined);
}
