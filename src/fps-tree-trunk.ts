import type {InspectionBounds,InspectionSolid} from "./inspection-contact.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";

type Point=readonly [number,number,number];
export type TreeTrunkForm="Y"|"V"|"J"|"L";
export type TrunkSegment=Readonly<{a:Point;b:Point;r0:number;r1:number}>;
export type TreeTrunkProfile=Readonly<{form:TreeTrunkForm;segments:readonly TrunkSegment[]}>;
const forms=["Y","V","J","L"] as const;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
/** Stable trunk skeleton in physical metres. Canopies remain independent
 * and share the original SEED dimensions and wind; one material, one batch. */
export function fpsTreeTrunkProfile(tree:{variant:number;radiusM:number},crown:{firstFoliageM:number;heightM:number}):TreeTrunkProfile{
 const v=tree.variant>>>0,form=forms[(v>>>24)&3],yaw=(((v>>>8)%4096)/4096)*2*Math.PI,
   c=Math.cos(yaw),s=Math.sin(yaw),h=crown.firstFoliageM+(crown.heightM-crown.firstFoliageM)*.52,
   w=clamp(tree.radiusM*.36,.7,1.6),r=.25+((v>>>15)%5)*.018,
   pt=(x:number,y:number,z=0):Point=>[x*c-z*s,y,x*s+z*c],root=pt(0,-.05);
 const segments:TrunkSegment[]=[];const add=(a:Point,b:Point,r0:number,r1:number)=>segments.push({a,b,r0,r1});
 if(form==="Y"){
  const fork=pt(0,clamp(crown.firstFoliageM*.77,2.2,h*.6)),left=pt(-w,h*.93),right=pt(w*.85,h);
  add(root,fork,r,r*.81);add(fork,left,r*.79,r*.28);add(fork,right,r*.76,r*.29);
 }else if(form==="V"){
  const fork=pt(0,.52+((v>>>3)%4)*.13),left=pt(-w,h*.88),right=pt(w*.88,h);
  add(root,fork,r,r*.96);add(fork,left,r*.77,r*.25);add(fork,right,r*.77,r*.27);
 }else if(form==="J"){
  const bend=pt(w*.58,.65),mid=pt(w*.91,h*.39),upper=pt(w*.72,h*.72),tip=pt(w*.18,h);
  add(root,bend,r,r*.91);add(bend,mid,r*.91,r*.72);add(mid,upper,r*.72,r*.48);add(upper,tip,r*.48,r*.26);
 }else{
  // Some L trees have a knee below head height; others give genuine room
  // for upright passage. The horizontal limb is physical only where drawn.
  const knee=pt(0,((v>>>19)&1)?2.35:1.25),elbow=pt(w,knee[1]+.16),tip=pt(w*.87,h);
  add(root,knee,r,r*.88);add(knee,elbow,r*.88,r*.64);add(elbow,tip,r*.64,r*.25);
 }
 return {form,segments};
}
/** One low cutout crown on selected seeded limbs. The ordinary upper canopy
 * is unchanged and remains visible at all LODs. Leaves are visual only. */
export function fpsLowTreeCanopy(tree:{variant:number;radiusM:number},crown:{firstFoliageM:number;heightM:number}){
 const p=fpsTreeTrunkProfile(tree,crown),v=tree.variant>>>0;
 if(p.form==="Y"||p.form==="L"&&((v>>>19)&1)||p.form==="J"&&!((v>>>12)&1))return;
 const segment=p.segments[1],t=clamp((1.42-segment.a[1])/(segment.b[1]-segment.a[1]||1),.12,.8);
 return {x:segment.a[0]+(segment.b[0]-segment.a[0])*t,z:segment.a[2]+(segment.b[2]-segment.a[2])*t,
  bottom:.77,top:2.22,radius:clamp(tree.radiusM*.37,.7,1.35)};
}
const cross=(a:Point,b:Point):Point=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(p:Point):Point=>{const d=Math.hypot(...p)||1;return[p[0]/d,p[1]/d,p[2]/d]};
export const FPS_TRUNK_SIDES=5;
export const FPS_TRUNK_MAX_FACES=80;
type TrunkRing=Readonly<{point:Point;radius:number}>;
const lerpPoint=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const sub=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const length=(a:Point,b:Point)=>Math.hypot(...sub(a,b));
const mixRing=(a:TrunkRing,b:TrunkRing,t:number):TrunkRing=>({point:lerpPoint(a.point,b.point,t),radius:a.radius+(b.radius-a.radius)*t});
/** One bounded bevel around each actual skeleton joint. L gets one additional
 * quadratic midring at the knee/elbow; J already has three natural bend joints.
 * The middle of the low/high L limb remains at its certified original height. */
function roundChain(chain:readonly TrunkRing[],midring:boolean):TrunkRing[]{
 const rings=[chain[0]];
 for(let i=1;i<chain.length-1;i++){
  const a=chain[i-1],b=chain[i],c=chain[i+1],ab=length(a.point,b.point),bc=length(b.point,c.point),d=Math.min(.36,ab*.27,bc*.27);
  if(d<.025){rings.push(b);continue;}
  const left=mixRing(b,a,d/ab),right=mixRing(b,c,d/bc);rings.push(left);
  if(midring)rings.push(mixRing(mixRing(left,b,.5),mixRing(b,right,.5),.5));rings.push(right);
 }
 return [...rings,chain.at(-1)!];
}
/** Exact centerlines used for both emitted visible mesh and native receipt.
 * A fork starts its two branches just inside the stem, hiding their closed
 * root caps. Stable shallow bow per branch avoids three straight bars. */
export function fpsTrunkPaths(profile:TreeTrunkProfile):readonly (readonly TrunkRing[])[]{
 const s=profile.segments;
 if(profile.form==="Y"||profile.form==="V"){
  const stem=s[0],a:TrunkRing={point:stem.a,radius:stem.r0},b:TrunkRing={point:stem.b,radius:stem.r1};
  const plane=unit(cross(sub(stem.b,stem.a),sub(s[1].b,s[1].a)));
  const bend=(p:TrunkRing,q:TrunkRing,amount:number):TrunkRing=>{const m=mixRing(p,q,.5);return {...m,point:[m.point[0]+plane[0]*amount,m.point[1]+plane[1]*amount,m.point[2]+plane[2]*amount]};};
  return [[a,bend(a,b,Math.min(.12,length(a.point,b.point)*.08)),b],...s.slice(1).map((seg,i)=>{
   const root:TrunkRing={point:lerpPoint(stem.b,stem.a,Math.min(.15/length(stem.a,stem.b),.25)),radius:seg.r0*.92},tip:TrunkRing={point:seg.b,radius:seg.r1};
   return [root,bend(root,tip,(i===0?1:-1)*Math.min(.22,length(root.point,tip.point)*.06)),tip];})];
 }
 return [roundChain([{point:s[0].a,radius:s[0].r0},...s.map(seg=>({point:seg.b,radius:seg.r1}))],profile.form==="L")];
}
export function fpsTrunkFaceCount(profile:TreeTrunkProfile){return fpsTrunkPaths(profile).reduce((n,p)=>n+(p.length-1)*2*FPS_TRUNK_SIDES+2*(FPS_TRUNK_SIDES-2),0);}
/** Closed tapered pentagonal paths with shared rings, no independent internal
 * segment caps or bar-shaped seams. Straight mesh facets are authoritative
 * physical contacts; no extra collider approximation or render batch. */
export function emitFpsTrunk(profile:TreeTrunkProfile,emit:(a:Point,b:Point,c:Point)=>void){
 for(const path of fpsTrunkPaths(profile)){
  const axis0=unit(sub(path[1].point,path[0].point));
  let normal:Point=unit(cross(axis0,sub(path.at(-1)!.point,path[0].point)));
  if(Math.hypot(...normal)<.1)normal=unit(cross(axis0,Math.abs(axis0[1])>.9?[1,0,0]:[0,1,0]));
  const rings=path.map((r,j)=>{
   const tangent=unit(sub(path[Math.min(path.length-1,j+1)].point,path[Math.max(0,j-1)].point)),v=unit(cross(tangent,normal)),u=cross(v,tangent);
   return Array.from({length:FPS_TRUNK_SIDES},(_,i):Point=>{const t=i*2*Math.PI/FPS_TRUNK_SIDES+.13,rad=r.radius*(1+.055*Math.sin(i*2.3+j*.6)),q=Math.cos(t)*rad,z=Math.sin(t)*rad;
    return [r.point[0]+u[0]*q+v[0]*z,r.point[1]+u[1]*q+v[1]*z,r.point[2]+u[2]*q+v[2]*z];});
  });
  for(let k=1;k<rings.length;k++){const A=rings[k-1],B=rings[k];for(let i=0;i<FPS_TRUNK_SIDES;i++){const j=(i+1)%FPS_TRUNK_SIDES;emit(A[i],A[j],B[j]);emit(A[i],B[j],B[i]);}}
  const A=rings[0],B=rings.at(-1)!;for(let i=1;i<FPS_TRUNK_SIDES-1;i++){emit(A[0],A[i+1],A[i]);emit(B[0],B[i],B[i+1]);}
 }
}
export type TreeTrunkGeometry=Readonly<{positions:Float32Array;indices:Uint32Array;trunkRanges?:Uint32Array}>;
export type TrunkContactReceipt=Readonly<{positions:Float32Array;ranges:Uint32Array;boxes:Float32Array;bytes:number}>;
/** Capture only native emitted opaque trunk faces after tile ENU conversion.
 * Retain one compact receipt per close tile upload, not the canopy or a body
 * object per tree. Ranges are actual render index prefix boundaries. */
export function captureFpsTrunkContact(g:TreeTrunkGeometry):TrunkContactReceipt|undefined{
 const r=g.trunkRanges;if(!r||!r.length||r.length%2||r.length>256)return;
 let faces=0,last=0;for(let i=0;i<r.length;i+=2){if(r[i]%3||r[i+1]%3||r[i]<last||r[i+1]<=r[i]||r[i+1]>g.indices.length||r[i+1]-r[i]>FPS_TRUNK_MAX_FACES*3)return;faces+=(r[i+1]-r[i])/3;last=r[i+1];}
 const positions=new Float32Array(faces*9),boxes=new Float32Array(r.length*3);let cursor=0;
 for(let i=0;i<r.length;i+=2){let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
  for(let j=r[i];j<r[i+1];j++){const q=g.indices[j]*3;if(q+2>=g.positions.length)return;
   const x=g.positions[q]*SCALE,y=g.positions[q+1]*SCALE,z=g.positions[q+2]*SCALE;if(![x,y,z].every(Number.isFinite))return;
   positions.set([x,y,z],cursor);cursor+=3;minX=Math.min(minX,x);minY=Math.min(minY,y);minZ=Math.min(minZ,z);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);maxZ=Math.max(maxZ,z);}
  // small numeric pad prevents Float32 representational narrowing.
  boxes.set([minX-.001,minY-.001,minZ-.001,maxX+.001,maxY+.001,maxZ+.001],i*3);
 }
 return {positions,ranges:r.slice(),boxes,bytes:positions.byteLength+r.byteLength+boxes.byteLength};
}
type Patch=Readonly<{x:number;z:number;yawDegrees:number}>;
const overlaps=(a:InspectionBounds,b:InspectionBounds)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ;
/** Only call with the owner serial's enabled close replacement and actual
 * mesh primitive count. Prefix promotions never grant unseen collision. */
export function fpsTrunkSolids(receipt:TrunkContactReceipt,patch:Patch,visibleIndices:number,query:InspectionBounds):InspectionSolid[]{
 if(!Number.isInteger(visibleIndices)||visibleIndices<0)return [];
 const yaw=patch.yawDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw),ox=patch.x*SCALE,oz=patch.z*SCALE;
 const local=(x:number,z:number)=>{const dx=x-ox,dz=z-oz;return{x:c*dx-s*dz,z:s*dx+c*dz}};
 const corners=[[query.minX,query.minZ],[query.minX,query.maxZ],[query.maxX,query.minZ],[query.maxX,query.maxZ]].map(([x,z])=>local(x,z));
 const localQuery={minX:Math.min(...corners.map(q=>q.x)),maxX:Math.max(...corners.map(q=>q.x)),minY:query.minY,maxY:query.maxY,minZ:Math.min(...corners.map(q=>q.z)),maxZ:Math.max(...corners.map(q=>q.z))};
 const global=(x:number,y:number,z:number)=>({x:ox+c*x+s*z,y,z:oz-s*x+c*z});
 const {positions:p,ranges:r,boxes:b}=receipt,result:InspectionSolid[]=[];let offset=0;
 for(let i=0;i<r.length;i+=2){const end=offset+(r[i+1]-r[i])*3,j=i*3;
  if(r[i+1]<=visibleIndices&&overlaps(localQuery,{minX:b[j],minY:b[j+1],minZ:b[j+2],maxX:b[j+3],maxY:b[j+4],maxZ:b[j+5]}))for(let k=offset;k<end;k+=9){
   const triangle=[global(p[k],p[k+1],p[k+2]),global(p[k+3],p[k+4],p[k+5]),global(p[k+6],p[k+7],p[k+8])] as const;
   const bounds={minX:Math.min(...triangle.map(q=>q.x)),maxX:Math.max(...triangle.map(q=>q.x)),minY:Math.min(...triangle.map(q=>q.y)),maxY:Math.max(...triangle.map(q=>q.y)),minZ:Math.min(...triangle.map(q=>q.z)),maxZ:Math.max(...triangle.map(q=>q.z))};
   if(overlaps(query,bounds))result.push({...bounds,triangle});
  }offset=end;
 }return result;
}

/** Exact current draw authority, separate from the candidate receipt. The
 * mesh identity and upload serial must both match; never grant invisible
 * collision from an evicted, disabled, or unrelated replacement. */
export type PresentedTrunkAuthority=Readonly<{
 receipt:TrunkContactReceipt;serial:number;currentSerial:number;mesh:object;currentMesh:object|undefined;
 enabled:boolean;primitiveBase:number;visibleIndices:number;fullIndices:number;
}>;
export function presentedFpsTrunkSolids(authority:PresentedTrunkAuthority,patch:Patch,query:InspectionBounds){
 if(!authority.enabled||!Number.isSafeInteger(authority.serial)||authority.serial<=0||authority.serial!==authority.currentSerial||
    authority.mesh!==authority.currentMesh||authority.primitiveBase!==0||authority.visibleIndices>authority.fullIndices)return [];
 return fpsTrunkSolids(authority.receipt,patch,authority.visibleIndices,query);
}

/** Narrow default native pilot: five individually witnessed broadleaf trees.
 * Other stock trunk receipts (including fungal supports) stay untouched. */
export function activeFpsTrunkPilot(seed:string,owner:string):((id:string)=>boolean)|undefined{
 const s="ADVISOR-0126-ALDERWICK";if(seed!==s)return;
 const suffix=owner.slice((s+"/PLANET/v5/F1/L21/").length);
 if(!owner.startsWith(s+"/PLANET/v5/F1/L21/"))return;
 const ids=suffix==="613151/1874590/PATCH"?["-52482/291414","-52483/291412","-52482/291413"]:suffix==="613210/1874573/PATCH"?["-52483/291414"]:suffix==="613269/1874557/PATCH"?["-52481/291423"]:undefined;
 return ids?tree=>ids.some(id=>tree===s+"/FOREST/TREE/"+id):undefined;
}
