import {CONTACT_LIMIT,CONTACT_SECTORS,CONTACT_PENUMBRA_M,CONTACT_ALPHA,CONTACT_LIFT_M,exactContactPlane,type InteriorContactPatch} from "./enclosed-contact-cues.ts";
import {wrapSourceX} from "./planet.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import {MEDIEVAL_POI_DRESSING_ART} from "./medieval-poi-dressing-art.ts";
import type {CaveDressingWorldReceipt,CaveDressingCommit} from "./cave-dressing-runtime-source.ts";
import type {AshDungeonDressingReceipt} from "./ash-dungeon-dressing.ts";
import type {buildCaveShell} from "./cave-shell-mesh.ts";
import type {cavePortalFrame} from "./cave-runtime-packet.ts";
import type {ThemedWorldSource} from "./themed-world-scene.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
type P=readonly[number,number];
type Face={p:readonly[P,P,P];h:readonly[number,number,number]};
type Shell=NonNullable<ReturnType<typeof buildCaveShell>>;
type Movement=NonNullable<ReturnType<typeof cavePortalFrame>>;
const cross=(a:P,b:P,c:P)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function plane(face:Face){const [a,b,c]=face.p,[h0,h1,h2]=face.h,det=cross(a,b,c);if(Math.abs(det)<1e-7)return;
 const dx=((h1-h0)*(c[1]-a[1])-(h2-h0)*(b[1]-a[1]))/det,dz=((b[0]-a[0])*(h2-h0)-(c[0]-a[0])*(h1-h0))/det;
 return (p:P)=>h0+dx*(p[0]-a[0])+dz*(p[1]-a[1]);}
const contains=(f:Face,p:P)=>{const w=Math.sign(cross(...f.p));return f.p.every((a,i)=>w*cross(a,f.p[(i+1)%3],p)>=-1e-7);};
/** Complete native upward triangles only. Clip coverage in local metres after
 * flattening a genuine sloped receiver; reject any intersecting distinct plane,
 * step, hole, overlapping support, or unrelated native room. */
export function undergroundContactPatches(shell:Shell,movement:Movement,mouth:CaveMouthReceipt,commit:CaveDressingCommit,
 source:ThemedWorldSource,receipts:readonly (CaveDressingWorldReceipt|AshDungeonDressingReceipt)[],
 selected:ReadonlySet<string>,viewer:Readonly<{acrossM:number;inwardM:number;feetHeightM:number}>,excluded?:ReadonlySet<string>):readonly InteriorContactPatch[]{
 if(!commit.open||commit.side!=="underground"||source.serial!==commit.nativeSerial||
 !["cave","mine","sunken-stair"].some(k=>source.id===k+"/"+mouth.interiorId)||source.props.length>256||receipts.length>CONTACT_LIMIT||
 ![viewer.acrossM,viewer.inwardM,viewer.feetHeightM].every(Number.isFinite))return [];
 const ground=(p:P)=>shell.ground(p[0],p[1],mouth.interiorId),vg=ground([viewer.acrossM,viewer.inwardM]);
 if(vg?.owner!==commit.sectionId||Math.abs(vg.heightM+mouth.thresholdHeightM-viewer.feetHeightM)>.25)return [];
 const g=shell.geometry,faces:Face[]=[];
 // Scan only native tagged supports, no wall/roof/embedded rail/fixture faces.
 // A larger streamed layout fails closed rather than uncapped frame work.
 if(shell.supports.length>4096)return [];
 for(const [start,end] of shell.supports)for(let i=start;i+2<end;i+=3){
  const q=[g.indices[i],g.indices[i+1],g.indices[i+2]].map(k=>k*3);
  if(q.some(k=>g.normals[k+1]<.9))continue;
  const p=q.map(k=>[g.positions[k],g.positions[k+2]] as P) as unknown as Face["p"];
  if(p.every(q=>q[0]<viewer.acrossM-7.2)||p.every(q=>q[0]>viewer.acrossM+7.2)||p.every(q=>q[1]<viewer.inwardM-7.2)||p.every(q=>q[1]>viewer.inwardM+7.2))continue;
  if(ground([(p[0][0]+p[1][0]+p[2][0])/3,(p[0][1]+p[1][1]+p[2][1])/3])?.owner!==commit.sectionId)continue;
  const h=q.map(k=>g.positions[k+1]) as unknown as Face["h"];
  if([...p.flat(),...h].every(Number.isFinite))faces.push({p,h});
 }
 const out:InteriorContactPatch[]=[],claimed:{x:number;z:number;r:number}[]=[];
 const candidates=receipts.flatMap(r=>{
  const row=source.props.find(p=>p.id===r.id);
  if(!row||!selected.has(r.id)||excluded?.has(r.id)||row.x!==r.x||row.z!==r.z||row.yaw!==r.yaw||row.scale!==undefined||row.heightScale!==undefined||row.mineLightTier!==("model" in r?r.mineLightTier:undefined))return [];
  let spec:{footprintM:readonly[number,number];heightM:number},base:number;
  if("model" in r){
   if(r.interiorId!==mouth.interiorId||r.sectionId!==commit.sectionId||row.art.family!=="natural"||row.art.kind!==r.model||row.art.variant!==r.variant)return [];
   spec=MEDIEVAL_WORLD_PROP_RECIPES[r.model];base=r.y;
  }else{
   if(row.art.family!=="poi"||row.art.kind!==r.art.kind||row.art.variant!==r.art.variant)return [];
   spec=MEDIEVAL_POI_DRESSING_ART[r.art.kind];base=mouth.thresholdHeightM+r.support.floorBaseM;
  }
  if(Math.abs(row.y-base-spec.heightM/2)>.001)return [];
  const s=movement.toSource(0,0); // exact portal movement owns ENU origin
  // Recover native position from known canonical source transform, not guessed renderer bounds.
  // The receipt's x/z are source coordinates; inverse exact affine portal transform.
  const east=movement.toSource(1,0),north=movement.toSource(0,1),a=wrapSourceX(east.x-s.x),b=wrapSourceX(north.x-s.x),c=east.z-s.z,d=north.z-s.z,det=a*d-b*c;
  if(!Number.isFinite(det)||Math.abs(det)<1e-12)return [];
  const dx=wrapSourceX(row.x-s.x),dz=row.z-s.z,x=(dx*d-dz*b)/det,z=(a*dz-c*dx)/det;
  const distance=Math.hypot(x-viewer.acrossM,z-viewer.inwardM),fg=ground([x,z]);
  if(!fg||fg.owner!==commit.sectionId||distance>6||Math.abs(fg.heightM+mouth.thresholdHeightM-base)>.12)return [];
  return [{r,row,x,z,spec,distance}];
 }).sort((a,b)=>a.distance-b.distance||a.r.id.localeCompare(b.r.id));
 for(const {r,row,x,z,spec} of candidates){
  if(out.length>=CONTACT_LIMIT)break;
  const [w,d]=spec.footprintM,rad=Math.hypot(w/2+CONTACT_PENUMBRA_M,d/2+CONTACT_PENUMBRA_M);
  if(rad>1.2||claimed.some(q=>Math.hypot(x-q.x,z-q.z)<q.r+rad))continue;
  const heading=row.yaw+mouth.yawRad,fx=Math.sin(heading),fz=Math.cos(heading);
  const ring=(extra:number)=>Array.from({length:CONTACT_SECTORS},(_,i)=>{const a=i*2*Math.PI/CONTACT_SECTORS,u=Math.cos(a)*(w/2+extra),v=Math.sin(a)*(d/2+extra);return [x+u*fz+v*fx,z-u*fx+v*fz] as P;});
  const inner=ring(0),outer=ring(CONTACT_PENUMBRA_M),center:P=[x,z];
  const first=faces.find(f=>contains(f,center)),floor=first&&plane(first);
  if(!floor||Math.abs(floor(center)-ground(center)!.heightM)>.003)continue;
  const points=[center,...inner,...outer];
  if(points.some(p=>{const h=ground(p);return h?.owner!==commit.sectionId||Math.abs(h.heightM-floor(p))>.003;}))continue;
  const near=faces.filter(f=>Math.max(...f.p.map(p=>p[0]))>=x-rad&&Math.min(...f.p.map(p=>p[0]))<=x+rad&&Math.max(...f.p.map(p=>p[1]))>=z-rad&&Math.min(...f.p.map(p=>p[1]))<=z+rad);
  const level=exactContactPlane(outer,near.map(f=>({p:f.p,height:f.h.every((h,i)=>Math.abs(h-floor(f.p[i]))<=.003)?0:999})));
  if(level!==0)continue;
  const vertices=points.map((p,i)=>({...movement.toSource(...p),y:mouth.thresholdHeightM+floor(p)+CONTACT_LIFT_M,alpha:i<=CONTACT_SECTORS?CONTACT_ALPHA:0}));
  const indices:number[]=[];
  for(let i=0;i<CONTACT_SECTORS;i++){const j=(i+1)%CONTACT_SECTORS,a=1+i,b=1+j,c=1+CONTACT_SECTORS+i,d=1+CONTACT_SECTORS+j;indices.push(0,b,a,a,b,d,a,d,c);}
  for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3).map(k=>points[k]);if(cross(a,b,c)>0)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];}
  out.push({id:r.id,vertices,indices});claimed.push({x,z,r:rad});
 }
 return out;
}
