import {caveFloorAtDepth,type CaveInteriorPlan} from "./cave-room-plan.ts";
import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import {mineNativeSurfaceKinds,packedMineSurface,MINE_SURFACE_KIND,type MineSurfaceKind} from "./mine-surface-encoding.ts";
import {MINE_ENTRY_VERSION} from "./mine-route-plan.ts";
import {enclosedBakedSurfaceEnergy} from "./enclosed-light-tone.ts";
import type {MineTimberBox} from "./mine-shell-geometry.ts";
import type {UndergroundDressingKeepout,UndergroundDressingReceipt} from "./underground-themed-dressing.ts";
import {SHALLOW_ORE_TUB,SHALLOW_WATER_PAIL} from "./mine-grade-rack.ts";

export const SHALLOW_MINE_LANTERN_ID="ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-194/30/0/ENTRANCE";
const names=["THRESHOLD","ENTRY","TIMBER-A","TIMBER-B","TIMBER-C","WORK"] as const;
const depths=[0,4.2,8,12.7,17.4,22.6] as const;
const stations=[{section:"TIMBER-A",z:6.95},{section:"TIMBER-B",z:11.65},{section:"TIMBER-C",z:16.35},{section:"TIMBER-C",z:18.45}] as const;
const entryStation={section:"ENTRY",z:3.75} as const;
const near=(a:number,b:number,eps=1e-4)=>Math.abs(a-b)<=eps;
type P=readonly [number,number,number];
type Ground=(x:number,z:number)=>{owner:string;heightM:number;slope:number}|undefined;
export type MineLantern=Readonly<{id:string;owner:string;frameId:string;center:P;head:P;stationM:number;facingX:1|-1;facingZ?:1|-1;mount?:MineTimberBox;wallCell?:readonly [number,number,number,number];keepout:UndergroundDressingKeepout}>;
export const shallowMineLanternRoute=(p:CaveInteriorPlan)=>{
 if(p.interiorId!==SHALLOW_MINE_LANTERN_ID||p.recipeVersion!==MINE_ENTRY_VERSION||p.shape!=="s-corridor"||p.topology!=="tree"||p.rooms.length!==6||p.links.length!==5)return;
 const prefix=p.interiorId+"/MINE/",rooms=names.map((name,i)=>p.rooms.find(r=>r.id===prefix+name&&near(r.point[0],0)&&near(r.point[1],depths[i])&&near(r.point[2],caveFloorAtDepth(depths[i]))));
 if(!rooms.every(r=>!!r)||rooms[0]!.id!==p.entranceId||rooms.slice(0,-1).some((r,i)=>!p.links.some(l=>l.from===r!.id&&l.to===rooms[i+1]!.id&&near(l.grade,-.18))))return;
 const length=(z:number)=>Math.hypot(z,caveFloorAtDepth(z)),route=[0,length(entryStation.z),...stations.map(s=>length(s.z)),length(depths[5])];
 const gaps=route.slice(1).map((v,i)=>v-route[i]);if(gaps.some(g=>g<=0||g>9.8))return;
 return {totalM:route.at(-1)!,gaps,stations:[entryStation,...stations]};
};
const intersects=(a:UndergroundDressingKeepout,b:UndergroundDressingKeepout)=>a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0;
/** Actual emitted stock post receipt, not synthetic walls or uninstalled section plans. */
export function planShallowMineLanterns(plan:CaveInteriorPlan,ids:readonly string[],timber:readonly MineTimberBox[],ground:Ground,reserved:readonly UndergroundDressingKeepout[],wallOwner:(i:number,j:number,di:number,dj:number)=>string|undefined):readonly MineLantern[]|undefined{
 if(!shallowMineLanternRoute(plan)||new Set(ids).size!==ids.length||!ids.every(i=>plan.rooms.some(r=>r.id===i)))return;
 const result:MineLantern[]=[];
 // Behind the aperture's narrow 1.55m corridor, the actual widened ENTRY
 // has a native left wall at x=-2. Mount outside the reserved mouth footprint.
 const entry=plan.interiorId+"/MINE/ENTRY";
 if(ids.includes(entry)){
  const cell=[-4,7,-1,0] as const,x=-2-.006+.063,z=entryStation.z;
  if(wallOwner(...cell)!==entry)return;
  const support=ground(x+.04,z);
  if(!support||support.owner!==entry||!near(support.slope,.18)||!near(support.heightM,caveFloorAtDepth(z)))return;
  const y=support.heightM+1.65,k:UndergroundDressingKeepout={kind:"light",x0:x-.063,x1:x+.063,z0:z-.06,z1:z+.06};
  if(reserved.some(r=>intersects(k,r)))return;
  result.push({id:entry+"/lantern-v1/entry-wall",owner:entry,frameId:entry+"/wall/-4/7/-1/0",center:[x,y,z],head:[x+.052,y,z],stationM:Math.hypot(z,caveFloorAtDepth(z)),facingX:1,wallCell:cell,keepout:k});
 }
 for(const st of stations){
  const owner=plan.interiorId+"/MINE/"+st.section;if(!ids.includes(owner))continue;
  const matches=timber.filter(q=>q.kind==="left-post"&&q.sectionId===owner&&near((q.z0+q.z1)/2,st.z));if(matches.length!==1)return;
  const mount=matches[0],x=mount.x1-.006+.063,z=(mount.z0+mount.z1)/2;
  const support=ground(x+.04,z);if(!support||support.owner!==owner||!near(support.slope,.18)||!near(support.heightM,caveFloorAtDepth(z)))return;
  const y=support.heightM+1.65;
  if(!near(mount.x1,-1.24)||x-.063<mount.x0||x+.063> -1.11||y-.11<mount.y0||y+.11>mount.y1||z-.06<mount.z0||z+.06>mount.z1)return;
  const k:UndergroundDressingKeepout={kind:"light",x0:x-.063,x1:x+.063,z0:z-.06,z1:z+.06};
  if(reserved.some(r=>intersects(k,r))||result.some(r=>intersects(k,r.keepout)))return;
  result.push({id:owner+"/lantern-v1/"+st.z,owner,frameId:mount.frameId,center:[x,y,z],head:[x+.052,y,z],stationM:Math.hypot(st.z,caveFloorAtDepth(st.z)),facingX:1,mount,keepout:k});
 }
 // One extra work-face lamp: native visible grid wall at x=2.5,z=23.75,
 // inward from the right wall, not an invented timber or a fixture on the pail.
 const work=plan.interiorId+"/MINE/WORK";
 if(ids.includes(work)){
  const cell=[4,47,1,0] as const,x=2.5+.006-.063,z=23.75;
  if(wallOwner(...cell)!==work)return;
  const support=ground(x-.04,z);if(!support||support.owner!==work||!near(support.slope,.18)||!near(support.heightM,caveFloorAtDepth(z)))return;
  const y=support.heightM+1.65,k:UndergroundDressingKeepout={kind:"light",x0:x-.063,x1:x+.063,z0:z-.06,z1:z+.06};
  if(reserved.some(r=>intersects(k,r))||result.some(r=>intersects(k,r.keepout)))return;
  result.push({id:work+"/lantern-v1/work-wall",owner:work,frameId:work+"/wall/4/47/1/0",center:[x,y,z],head:[x-.052,y,z],stationM:Math.hypot(22.6,caveFloorAtDepth(22.6)),facingX:-1,wallCell:cell,keepout:k});
 }
 return result;
}
/** Native floor/cell visibility plus actual stock beam occlusion, no runtime lights. */
export function mineLanternGlow(point:P,normal:P,lamp:MineLantern,allowed:(x:number,z:number)=>boolean,beams:readonly MineTimberBox[]){
 const [x,y,z]=point,[nx,ny,nz]=normal,[lx,ly,lz]=lamp.head,dx=lx-x,dy=ly-y,dz=lz-z,d=Math.hypot(dx,dy,dz);
 if(z<=0||d<.01||d>=5.8||!allowed(x+nx*.045+dx*.008,z+nz*.045+dz*.008))return 0;
 for(let t=Math.min(.12,.14/d);t<1;t+=.25/d){const a=x+dx*t,b=y+dy*t,c=z+dz*t;if(!allowed(a,c)||beams.some(q=>a>q.x0+.002&&a<q.x1-.002&&b>q.y0+.002&&b<q.y1-.002&&c>q.z0+.002&&c<q.z1-.002))return 0;}
 const lambert=Math.max(0,(dx*nx+dy*ny+dz*nz)/d),f=1-d/5.8;return Math.pow(f,1.4)*(.18+.82*lambert)*Math.min(1,z/.65);
}
/** Only the two authentic WORK art receipts receive a quantised static
 * contribution from the actual loaded work wall fixture. No fallback ambient. */
export function mineWorkPropLightTier(row:UndergroundDressingReceipt,lamps:readonly MineLantern[],ground:Ground,beams:readonly MineTimberBox[]):number|undefined{
 const work=SHALLOW_MINE_LANTERN_ID+"/MINE/WORK",recipe=row.model===SHALLOW_WATER_PAIL.model?SHALLOW_WATER_PAIL:row.model===SHALLOW_ORE_TUB.model?SHALLOW_ORE_TUB:undefined;
 if(!recipe||row.interiorId!==SHALLOW_MINE_LANTERN_ID||row.sectionId!==work||!near(row.x,recipe.x)||!near(row.z,recipe.z)||ground(row.x,row.z)?.owner!==work)return;
 const lamp=lamps.find(l=>l.owner===work&&l.id===work+"/lantern-v1/work-wall"&&l.wallCell);
 if(!lamp)return;
 const f=mineLanternGlow([row.x,row.floorYM+recipe.heightM*.55,row.z],[0,1,0],lamp,(x,z)=>ground(x,z)?.owner===work,beams);
 return f>0?Math.min(4,Math.ceil(f*10)):undefined;
}
/** Six closed low-poly iron/glass boxes and a closed roof (80 triangles each).
 * Baked into the existing shell's vertex-colored material, not contact data. */
export function bakeShallowMineLanterns(base:Geometry,lamps:readonly MineLantern[],allowed:(x:number,z:number)=>boolean,beams:readonly MineTimberBox[],supports:readonly StructureSurfaceRange[]):Geometry{
 const tags=mineNativeSurfaceKinds(base,supports,beams.length);
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],stone=new Uint8Array(base.colors);
 for(let i=0,k=0;i<base.positions.length;i+=3,k+=4){const point=[base.positions[i],base.positions[i+1],base.positions[i+2]] as const,normal=[base.normals[i],base.normals[i+1],base.normals[i+2]] as const;let f=0;for(const l of lamps)f=Math.max(f,mineLanternGlow(point,normal,l,allowed,beams));stone[k+3]=packedMineSurface((tags?.[i/3]??MINE_SURFACE_KIND.stone) as MineSurfaceKind,enclosedBakedSurfaceEnergy(165*f/255));}
 const iron=[76,81,77] as const,dark=[64,69,67] as const,amber=[205,156,89] as const;
 for(const l of lamps){
  const tr=([x,y,z]:P):P=>l.facingZ?[l.center[0]+l.facingZ*x,l.center[1]+y,l.center[2]+l.facingZ*z]:[l.center[0]+l.facingX*z,l.center[1]+y,l.center[2]-l.facingX*x];
  function face(A:P,B:P,C:P,tint:P,emission:number){const a=tr(A),b=tr(B),c=tr(C),u=b.map((v,i)=>v-a[i]),v=c.map((q,i)=>q-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);if(len<1e-12)return;const start=(base.positions.length+positions.length)/3;for(const p of [a,b,c]){positions.push(...p);normals.push(...n.map(x=>x/len));colors.push(...tint,packedMineSurface(MINE_SURFACE_KIND.fixture,emission/255));}indices.push(start,start+1,start+2);}
  function box(cx:number,cy:number,cz:number,w:number,h:number,d:number,tint:P,emission=0){const x=cx-w/2,X=cx+w/2,y=cy-h/2,Y=cy+h/2,z=cz-d/2,Z=cz+d/2;const q=(a:P,b:P,c:P,d:P)=>{face(a,b,c,tint,emission);face(a,c,d,tint,emission);};q([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]);q([X,y,z],[x,y,z],[x,Y,z],[X,Y,z]);q([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z]);q([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z]);q([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z]);q([x,y,z],[X,y,z],[X,y,Z],[x,y,Z]);}
  box(0,0,-.059,.104,.2,.008,dark);box(0,.065,-.0065,.100,.010,.099,iron);box(0,-.085,-.0065,.100,.010,.099,iron);box(-.045,-.010,.035,.010,.154,.010,dark);box(.045,-.010,.035,.010,.154,.010,dark);box(0,-.009,.035,.086,.146,.006,amber,210);
  const v:readonly P[]=[[-.05,.068,-.043],[.05,.068,-.043],[0,.108,-.043],[-.05,.068,.043],[.05,.068,.043],[0,.108,.043]];for(const [a,b,c] of [[0,2,1],[3,4,5],[0,1,4],[0,4,3],[1,2,5],[1,5,4],[2,0,3],[2,3,5]])face(v[a],v[b],v[c],iron,0);
 }
 const p=new Float32Array(base.positions.length+positions.length),n=new Float32Array(base.normals.length+normals.length),c=new Uint8Array(stone.length+colors.length),i=new Uint32Array(base.indices.length+indices.length);
 p.set(base.positions);p.set(positions,base.positions.length);n.set(base.normals);n.set(normals,base.normals.length);c.set(stone);c.set(colors,stone.length);i.set(base.indices);i.set(indices,base.indices.length);return {...base,positions:p,normals:n,colors:c,indices:i};
}