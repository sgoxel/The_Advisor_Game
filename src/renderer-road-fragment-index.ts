/** Candidate acceleration of the EXACT renderer AABB fragment enumerator
 * (continuity-corridor.ts roadFragmentsInBounds), not the narrower swept-road
 * surface/clearance index. Build once for a sealed immutable road registry;
 * no global recurring road/centreline scan or native activation.
 *
 * Keep the AABB false positives: surface-refinement uses matches.length to
 * choose resolution, so pruning to actual segment hits could change terrain.
 */
import {SOURCE_PRESENTATION_WIDTH as WIDTH,wrapSourceX} from "./planet.ts";
const PAD=6,HALF=WIDTH/2,MAX_QUERY_SIZE=512;
const SHIFTS=[-WIDTH,0,WIDTH] as const;
const MAX_FRAGMENTS=200_000,MAX_REFERENCES=3*MAX_FRAGMENTS,LEAF=8;
// A pathological entirely-overlapping registry must not become an implicit
// global scan. Explicitly refuse if the finite local proof budget is exceeded.
const MAX_QUERY_NODES=16_384,MAX_QUERY_REFERENCES=32_768,MAX_QUERY_CANDIDATES=8_192;
// Conservative prefilter-only roundoff margin (<2e-6m). Final exact oldAccept
// retains the original expression order and no tolerance was added there.
const AABB_ROUNDING_PAD=1e-7;
type Point=Readonly<{x:number;z:number}>;
export type FragmentSource=Readonly<{code:string;fromX:number;fromZ:number;toX:number;toZ:number;minX:number;minZ:number;maxX:number;maxZ:number;centerline?:readonly Point[]}>;
type Box=Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>;
type Bounds=Box&Readonly<{fromX:number;fromZ:number;toX:number;toZ:number}>;
type Entry<T>=Readonly<{road:T;bounds:Bounds;ordinal:number}>;
type Alias=Box&Readonly<{ordinal:number;shift:number}>;
type Node=Box&({refs:readonly Alias[]}|{left:Node;right:Node});
type Reject=Readonly<{ok:false;reason:"unsupported-no-centerline"|"invalid-source"|"fragment-budget"|"reference-budget"}>;
type QueryReject=Readonly<{ok:false;reason:"invalid-query"|"query-node-budget"|"query-reference-budget"|"query-candidate-budget"}>;
const finite=(v:number)=>Number.isFinite(v);
const pointValid=(p:Point)=>!!p&&finite(p.x)&&finite(p.z)&&Math.abs(p.x)<=WIDTH&&Math.abs(p.z)<=HALF;
/** Exactly the legacy short seam treatment, including the half-world tie.
 * Do not replace with segmentIntersectsBox or infer a normalized road id. */
function fragment(a:Point,b:Point):Bounds{
 const deltaX=b.x-a.x,toX=Math.abs(deltaX)<WIDTH/2?b.x:a.x+wrapSourceX(deltaX);
 return {fromX:a.x,fromZ:a.z,toX,toZ:b.z,minX:Math.min(a.x,toX),maxX:Math.max(a.x,toX),minZ:Math.min(a.z,b.z),maxZ:Math.max(a.z,b.z)};
}
function oldAccept(f:Bounds,minX:number,minZ:number,size:number){
 return !(f.maxZ<minZ-PAD||f.minZ>minZ+size+PAD)&&SHIFTS.some(s=>f.maxX+s>=minX-PAD&&f.minX+s<=minX+size+PAD);
}
const intersects=(a:Box,b:Box)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ;
/** Original unlined road branch yields *every* such road unconditionally;
 * presenting an indexed subset as equivalence would be false. Current
 * generated macro roads, continuity and access branches provide centerlines.
 * Unsupported registry/query explicitly refuses this candidate optimization.
 */
export function createRendererRoadFragmentIndex<T extends FragmentSource>(roads:readonly T[]){
 if(!Array.isArray(roads))return {ok:false,reason:"invalid-source"} as Reject;
 const entries:Entry<T>[]=[],aliases:Alias[]=[];
 let nodes=0,leaves=0;
 for(const road of roads){
  if(!road||!road.centerline)return {ok:false,reason:"unsupported-no-centerline"} as Reject;
  if(!Array.isArray(road.centerline)||!road.centerline.every(pointValid))return {ok:false,reason:"invalid-source"} as Reject;
  for(let i=0;i<road.centerline.length-1;i++){
   if(entries.length>=MAX_FRAGMENTS)return {ok:false,reason:"fragment-budget"} as Reject;
   const bounds=fragment(road.centerline[i],road.centerline[i+1]),ordinal=entries.length;
   entries.push({road,bounds,ordinal});
   // One AABB reference per intersecting canonical shifted alias, NOT one
   // reference per covered grid cell. Long diagonal AABB areas can be huge,
   // but the hierarchy contains at most three aliases per source fragment.
   const z0=Math.max(-HALF,bounds.minZ-PAD-AABB_ROUNDING_PAD),z1=Math.min(HALF,bounds.maxZ+PAD+AABB_ROUNDING_PAD);
   if(z0>z1)continue;
   for(const shift of SHIFTS){
    const x0=Math.max(-HALF,bounds.minX+shift-PAD-AABB_ROUNDING_PAD),x1=Math.min(HALF,bounds.maxX+shift+PAD+AABB_ROUNDING_PAD);
    if(x0>x1)continue;
    if(aliases.length>=MAX_REFERENCES)return {ok:false,reason:"reference-budget"} as Reject;
    aliases.push({ordinal,shift,minX:x0,maxX:x1,minZ:z0,maxZ:z1});
   }
  }
 }
 /** Static median-split bounding-volume hierarchy. Axis is the longer
  * spread of centres; median splits guarantee logarithmic tree depth and
  * deterministic tie ordering even for identical boxes. */
 function build(rows:Alias[]):Node{
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity,cx0=Infinity,cx1=-Infinity,cz0=Infinity,cz1=-Infinity;
  for(const r of rows){
   minX=Math.min(minX,r.minX);maxX=Math.max(maxX,r.maxX);minZ=Math.min(minZ,r.minZ);maxZ=Math.max(maxZ,r.maxZ);
   const cx=(r.minX+r.maxX)/2,cz=(r.minZ+r.maxZ)/2;
   cx0=Math.min(cx0,cx);cx1=Math.max(cx1,cx);cz0=Math.min(cz0,cz);cz1=Math.max(cz1,cz);
  }
  nodes++;const box={minX,maxX,minZ,maxZ};
  if(rows.length<=LEAF){leaves++;return {...box,refs:rows};}
  const xAxis=cx1-cx0>=cz1-cz0,centre=(r:Alias)=>xAxis?r.minX+r.maxX:r.minZ+r.maxZ;
  rows.sort((a,b)=>centre(a)-centre(b)||a.ordinal-b.ordinal||a.shift-b.shift);
  const mid=Math.floor(rows.length/2);
  return {...box,left:build(rows.slice(0,mid)),right:build(rows.slice(mid))};
 }
 const references=aliases.length,root=aliases.length?build(aliases):null;
 /** Re-materialize legacy fragment objects with exact original ordinal and
  * source road metadata (including its unchanged centerline, id, class and
  * any bridge dependencies). Do not reorder or deduplicate distinct edges
  * of one road: renderer index spans/bridge provenance depend on order. */
 function queryDetailed(minX:number,minZ:number,size:number){
  if(![minX,minZ,size].every(finite)||size<=0||size>MAX_QUERY_SIZE||minX< -HALF||minZ< -HALF||minX+size>HALF||minZ+size>HALF)return {ok:false,reason:"invalid-query"} as QueryReject;
  const box={minX,minZ,maxX:minX+size,maxZ:minZ+size},seen=new Set<number>(),stack:Node[]=root?[root]:[];
  let nodesRead=0,leavesRead=0,referenceTests=0;
  while(stack.length){
   const node=stack.pop()!;
   if(++nodesRead>MAX_QUERY_NODES)return {ok:false,reason:"query-node-budget"} as QueryReject;
   if(!intersects(node,box))continue;
   if("refs" in node){
    leavesRead++;
    for(const ref of node.refs){
     if(++referenceTests>MAX_QUERY_REFERENCES)return {ok:false,reason:"query-reference-budget"} as QueryReject;
     if(intersects(ref,box)){seen.add(ref.ordinal);if(seen.size>MAX_QUERY_CANDIDATES)return {ok:false,reason:"query-candidate-budget"} as QueryReject;}
    }
   }else stack.push(node.right,node.left);
  }
  const candidates=[...seen].sort((a,b)=>a-b),fragments:T[]=[];
  for(const ordinal of candidates){
   const e=entries[ordinal];if(oldAccept(e.bounds,minX,minZ,size))fragments.push({...e.road,...e.bounds});
  }
  return {ok:true as const,fragments,candidates:candidates.length,nodesRead,leavesRead,referenceTests,
    // compatibility for the initial staged harness; these are now leaf reads,
    // not grid bucket reads. New measurements should use explicit names.
    bucketsRead:leavesRead,totalFragments:entries.length};
 }
 function query(minX:number,minZ:number,size:number){const result=queryDetailed(minX,minZ,size);return result.ok?result:null;}
 return {ok:true as const,query,queryDetailed,stats:()=>({roads:roads.length,fragments:entries.length,nodes,leaves,buckets:leaves,references})};
}
