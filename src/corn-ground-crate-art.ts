import {cornCounterEligible,CORN_COUNTER_STALLS} from "./corn-counter-produce.ts";
import type {TileGeometry,StructureSurfaceRange} from "./geometry-core.ts";

export const CORN_GROUND_STOCK_TRIS=12;
export const CORN_GROUND_DRAW_TRIS=30;
type P=readonly [number,number,number];
type RGB=readonly [number,number,number];
type Face=Readonly<{a:P;b:P;c:P;color:RGB}>;
type Span=Readonly<{start:number;end:number;stock:Uint32Array}>;
export type CornCrateContact=Readonly<{baseVertices:number;spans:readonly Span[]}>;

/** Match the existing, expressly rendered two-row Corn platform, then
 * choose only its original grounded box ordinal/pose, not any tray. */
export function cornGroundCrateEligible(seed:string,owner:string,tile:string,w:number,d:number,variant:number,
  count:number,row:number,stall:number,x:number,z:number,tilt:number){
 if(!cornCounterEligible(seed,owner,tile,w,d,variant,2*count)||!Number.isInteger(stall)||stall<0||stall>=count||
   (row!==0&&row!==1)||!Number.isFinite(tilt)||Math.abs(tilt)>.1||
   Math.abs(x-((stall-(count-1)*.5)*3.3-.95))>1e-8||z!==1.05)return false;
 const cx=row?-x:x,cz=row ? .1*d-z : -.33*d+z,s=Math.abs(Math.sin(tilt)),c=Math.abs(Math.cos(tilt)),
   a=.25*c+.2*s,b=.25*s+.2*c,aisleLo=-.33*d+1.45,aisleHi=.1*d-1.45;
 // Whole, unexpanded footprint on original flat .18 platform strips, not
 // the two ramps or the native foot lane. The body is NEVER relocated.
 return Math.abs(cx)+a<w*.5-.5&&Math.abs(cz)+b<d*.5-.5&&
   (row?cz-b>aisleHi+.10:cz+b<aisleLo-.10);
}

/** A truly recessed open crate with a folded textile, using the old
 * palette and exactly the same local extents at the platform. */
export function cornGroundCrateFaces(color:RGB):readonly Face[]{
 const out:Face[]=[],tri=(a:P,b:P,c:P,color:RGB)=>out.push({a,b,c,color});
 const quad=(a:P,b:P,c:P,d:P,color:RGB)=>{tri(a,b,c,color);tri(a,c,d,color);};
 const wood:RGB=[124,89,56],end:RGB=[118,84,55],upper:RGB=[163,119,73],floor:RGB=[88,65,44];
 const rim:P[]=[[-.25,.3,-.2],[-.25,.3,.2],[.25,.3,.2],[.25,.3,-.2]];
 const inner:P[]=[[-.199,.191,-.151],[-.199,.191,.151],[.199,.191,.151],[.199,.191,-.151]];
 const at=(p:P,y:number):P=>[p[0],y,p[2]];
 for(let i=0;i<4;i++){
  const j=(i+1)%4,a=rim[i],b=rim[j],A=inner[i],B=inner[j];
  if(i%2){
    const y=.145;
    quad(at(a,0),at(b,0),at(b,y),at(a,y),wood);
    quad(at(a,y),at(b,y),b,a,upper); // distinct horizontal stock timber slats
  }else quad(at(a,0),at(b,0),b,a,end);
  quad(a,b,B,A,i%2?wood:upper); // actual raised edge, no painted false lid
 }
 quad(...inner as [P,P,P,P],floor);
 const shade=(gain:number):RGB=>color.map((v,i)=>Math.round(v*gain+[5,3,2][i])) as [number,number,number];
 const rows=[
  [[-.154,.191,-.107],[-.012,.191,-.13]],
  [[-.151,.262,-.061],[.033,.255,-.067]],
  [[-.142,.288,.007],[.048,.281,-.01]],
  [[-.146,.229,.093],[.018,.239,.088]],
 ] as const;
 for(let i=0;i<3;i++)quad(rows[i][0],rows[i+1][0],rows[i+1][1],rows[i][1],shade([.73,1,.84][i]));
 // Overhanging fabric edge comes down toward the actual recessed base.
 quad(rows[3][0],[-.14,.192,.089],[.015,.192,.087],rows[3][1],shade(.63));
 return out;
}

/** Restore only the original index spans and their order on native receipt
 * capture. All foliage, stalls, paths, normals and reservations are separate. */
export function restoreCornGroundCrateContact(data:TileGeometry){
 const d=data.inspectionCornGroundCrateContact,mesh=data.closeDetail;
 if(!d||!mesh||d.spans.length!==CORN_COUNTER_STALLS||!Number.isSafeInteger(d.baseVertices)||d.baseVertices<=0||
  d.baseVertices+CORN_COUNTER_STALLS*CORN_GROUND_DRAW_TRIS*3!==mesh.positions.length/3)return;
 const delta=(CORN_GROUND_DRAW_TRIS-CORN_GROUND_STOCK_TRIS)*3,
  indices=new Uint32Array(mesh.indices.length-d.spans.length*delta);
 let old=0,newIndex=0;
 for(const {start,end,stock} of d.spans){
  if(!Number.isSafeInteger(start)||start<old||start%3||end!==start+CORN_GROUND_DRAW_TRIS*3||end>mesh.indices.length||
      !(stock instanceof Uint32Array)||stock.length!==CORN_GROUND_STOCK_TRIS*3||stock.some(i=>i>=d.baseVertices)||
      mesh.indices.subarray(start,end).some(i=>i<d.baseVertices||i>=mesh.positions.length/3)||
      data.inspectionCloseGroundOverlays?.some(([a,b])=>b>start&&a<end))return;
  indices.set(mesh.indices.subarray(old,start),newIndex);newIndex+=start-old;
  indices.set(stock,newIndex);newIndex+=stock.length;old=end;
 }
 indices.set(mesh.indices.subarray(old),newIndex);
 if(indices.some(i=>i>=d.baseVertices))return;
 const groundOverlays=data.inspectionCloseGroundOverlays?.map(([a,b]):StructureSurfaceRange=>{
  const gap=d.spans.filter(s=>s.end<=a).length*delta;
  return [a-gap,b-gap];
 });
 return {positions:mesh.positions.subarray(0,d.baseVertices*3),indices,groundOverlays};
}
