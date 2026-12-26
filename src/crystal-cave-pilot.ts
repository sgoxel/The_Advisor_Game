import type {Geometry} from "./geometry-core.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
import type {CaveInteriorPlan} from "./cave-room-plan.ts";
import type {buildCaveShell} from "./cave-shell-mesh.ts";

export const CRYSTAL_CAVE_ID="ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-193/84/0/ENTRANCE";
export const CRYSTAL_CAVE_TILE="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1478236/403147/PATCH";
const END=CRYSTAL_CAVE_ID+"/INTERIOR/TURN-END";
const RANGE=3.1;
type Shell=NonNullable<ReturnType<typeof buildCaveShell>>;
type P=readonly [number,number,number];
type Crystal=Readonly<{id:string;cell:readonly [number,number,number,number];wall:P;head:P;color:P;inward:number}>;
export function crystalCaveAdmitted(mouth:CaveMouthReceipt,plan:CaveInteriorPlan){
 const r=plan.rooms.find(q=>q.id===END);
 return mouth.interiorId===CRYSTAL_CAVE_ID&&mouth.tileKey===CRYSTAL_CAVE_TILE&&
  plan.interiorId===mouth.interiorId&&plan.recipeVersion==="cave-mouth-v1"&&r?.role==="turn"&&
  r.point[0]===.7&&r.point[1]===27&&r.radiusM===2;
}
/** Only exact real wall faces in the loaded end chamber; no frontier or synthetic owner. */
export function crystalCaveFixtures(shell:Shell):readonly Crystal[]{
 if(shell.interiorId!==CRYSTAL_CAVE_ID)return [];
 const sites=[{cell:[4,53,1,0],color:[64,226,255]},{cell:[-3,53,-1,0],color:[178,94,255]}] as const;
 return sites.flatMap(({cell,color},i)=>{
  if(shell.loadedNativeWall(cell[0],cell[1],cell[2],cell[3])!==END)return [];
  const [a,b,di]=cell,x=(a+.5+di*.5)*.5,z=(b+.5)*.5,inward=-di;
  const g=shell.ground(x+inward*.12,z,shell.interiorId);
  if(g?.owner!==END)return [];
  return [{id:END+"/mineral-v1/"+i,cell,wall:[x,g.heightM,z],head:[x+inward*.36,g.heightM+1.25,z],color,inward}];
 });
}
/** Existing cave vertex alpha emission technique: the original rock receives
 * local colored diffuse contribution and a bounded neutral emissive lift.
 * Only END-owned visible points are illuminated. No dynamic light or draw. */
export function bakeCrystalCave(shell:Shell,fixtures:readonly Crystal[]):Geometry{
 const base=shell.geometry,colors=Array.from(base.colors),positions=Array.from(base.positions),normals=Array.from(base.normals),indices=Array.from(base.indices);
 for(let i=0,k=0;i<positions.length;i+=3,k+=4){
  const [x,y,z]=positions.slice(i,i+3),[nx,ny,nz]=normals.slice(i,i+3);
  let strength=0,added=[0,0,0];
  for(const f of fixtures){
   const dx=f.head[0]-x,dy=f.head[1]-y,dz=f.head[2]-z,d=Math.hypot(dx,dy,dz);
   if(d<.01||d>=RANGE||shell.ground(x+nx*.04+dx*.008,z+nz*.04+dz*.008,shell.interiorId)?.owner!==END)continue;
   let visible=true;
   for(let t=.12;t<1;t+=.35/d)if(shell.ground(x+dx*t,z+dz*t,shell.interiorId)?.owner!==END){visible=false;break}
   if(!visible)continue;
   const g=(1-d/RANGE)**2*(.30+.70*Math.max(0,(dx*nx+dy*ny+dz*nz)/d));
   strength=Math.max(strength,g);for(let c=0;c<3;c++)added[c]=Math.max(added[c],f.color[c]*g*.55);
  }
  for(let c=0;c<3;c++)colors[k+c]=Math.min(255,Math.round(colors[k+c]+added[c]));
  colors[k+3]=Math.round(190*strength);
 }
 function tri(a:P,b:P,c:P,color:P,alpha:number){
  const u=b.map((v,i)=>v-a[i]),v=c.map((q,i)=>q-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);
  if(len<1e-8)return;
  const start=positions.length/3;for(const p of [a,b,c]){positions.push(...p);normals.push(...n.map(q=>q/len));colors.push(...color,alpha);}indices.push(start,start+1,start+2);
 }
 for(const f of fixtures){
  const [x,y,z]=f.wall,s=f.inward;
  // Three distinct faceted quartz prisms fused into the real wall cell.
  // Ring bases penetrate the wall slightly; all exposed triangles are
  // included in native contact, and no new support surfaces are admitted.
  for(const [level,rise,r,depth] of [[.64,.25,.12,.24],[1.14,.39,.16,.34],[1.69,.25,.105,.21]]){
   const ring=(inset:number,shift:number,radius:number):P[]=>Array.from({length:6},(_,i)=>{
    const a=i*Math.PI/3;return [x+s*inset,y+level+shift+radius*Math.cos(a),z+radius*Math.sin(a)];
   });
   const a=ring(-.018,0,r),b=ring(depth*.66,rise*.33,r*.78),tip:P=[x+s*depth,y+level+rise,z+.035];
   for(let i=0;i<6;i++){
    const j=(i+1)%6,tone=.65+(i%3)*.17,col=f.color.map(q=>Math.round(q*tone)) as unknown as P;
    tri(a[i],a[j],b[i],col,170);tri(a[j],b[j],b[i],col,170);tri(b[i],b[j],tip,col,245);
    tri(a[i],[x-s*.018,y+level,z],a[j],col,100);
   }
  }
 }
 return {...base,positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),indices:Uint32Array.from(indices)};
}
