import type {Geometry} from "./geometry-core.ts";
import type {buildSunkenStairShell} from "./sunken-stair-plan.ts";
import {MINE_SURFACE_KIND,packedMineSurface} from "./mine-surface-encoding.ts";
import {SUNKEN_STAIR_LANDING_START_M} from "./sunken-stair-approach.ts";

type Shell=NonNullable<ReturnType<typeof buildSunkenStairShell>>;
type P=readonly [number,number,number];
const INNER=1.495,OUTER=1.68,STEP=.5,END=SUNKEN_STAIR_LANDING_START_M;
/** Certify each exact native shaft wall row and retained fine terrain outside
 * the cut before adding a narrow continuous masonry coping. Missing support
 * preserves the stock entrance; no roof, tread or terrain range is changed. */
export function makeSunkenShaftCoping(shell:Shell,terrainHeight:(x:number,z:number)=>number|undefined):Geometry|undefined {
 const g=shell.geometry,rows=END/STEP;
 const sideHeights=new Map<number,{tops:number[];terrain:number[];origin:number;slope:number;offset:number}>();
 for(const side of [-1,1]){
  const tops=Array<number>(rows).fill(-Infinity),ground:number[]=[];
  for(let i=0;i<g.indices.length;i+=3){const vs=[0,1,2].map(j=>g.indices[i+j]*3),ps=vs.map(k=>g.positions.subarray(k,k+3));
   if(!ps.every(p=>Math.abs(p[0]-side*1.5)<.0001)||!vs.every(k=>g.normals[k]*side<-.99))continue;
   const low=Math.min(...ps.map(p=>p[2])),high=Math.max(...ps.map(p=>p[2])),row=Math.round(low/STEP);
   if(row<0||row>=rows||Math.abs(low-row*STEP)>.0001||Math.abs(high-low-STEP)>.0001)continue;
   tops[row]=Math.max(tops[row],...ps.map(p=>p[1]));
  }
  for(let j=0;j<=rows;j++){
   const b=j*STEP,a=terrainHeight(side*OUTER,b),near=terrainHeight(side*1.57,b);
   if(a===undefined||near===undefined||!Number.isFinite(a)||!Number.isFinite(near)||Math.abs(a-near)>.14)return;
   ground.push(Math.max(a,near));
  }
  if(!tops.every(Number.isFinite)||tops.some((h,i)=>i>0&&Math.abs(h-tops[i-1])>.27))return;
  const origin=tops[0],slope=(tops.at(-1)!-origin)/END;
  let offset=.035;
  for(let j=0;j<rows;j++)for(const b of [j*STEP,(j+1)*STEP])offset=Math.max(offset,tops[j]-(origin+slope*b)+.035);
  for(let j=0;j<=rows;j++)offset=Math.max(offset,ground[j]-(origin+slope*j*STEP)+.045);
  if(offset>.45||Math.abs(slope)>.55)return;
  sideHeights.set(side,{tops,terrain:ground,origin,slope,offset});
 }
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
 const alpha=packedMineSurface(MINE_SURFACE_KIND.stone,0);
 const quad=(a:P,b:P,c:P,d:P,color:readonly number[],reverse:boolean)=>{
  if(reverse){[b,d]=[d,b];}
  const u=b.map((v,i)=>v-a[i]),v=c.map((q,i)=>q-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);
  if(len<1e-8)return;const k=positions.length/3;
  for(const p of [a,b,c,d]){positions.push(...p);normals.push(...n.map(x=>x/len));colors.push(...color,alpha);}
  indices.push(k,k+1,k+2,k,k+2,k+3);
 };
 const crown=[139,132,112],wall=[113,109,92],outside=[101,97,83];
 for(const [side,r] of sideHeights){const x=side*INNER,X=side*OUTER,reverse=side<0;
  for(let j=0;j<rows;j++){
   const z=j*STEP,Z=z+STEP,y=r.origin+r.slope*z+r.offset,Y=r.origin+r.slope*Z+r.offset;
   const bottom=r.tops[j]-.065,outerBottom=Math.min(bottom,r.terrain[j]-.065),outerEnd=Math.min(bottom,r.terrain[j+1]-.065);
   // 5mm inset masks the actual join, outside the ordinary clear lane.
   quad([x,bottom,z],[x,bottom,Z],[x,Y,Z],[x,y,z],wall,reverse);
   quad([x,y,z],[x,Y,Z],[X,Y,Z],[X,y,z],crown,reverse);
   quad([X,outerBottom,z],[X,y,z],[X,Y,Z],[X,outerEnd,Z],outside,reverse);
   if(j===0)quad([x,bottom,z],[x,y,z],[X,y,z],[X,outerBottom,z],wall,reverse);
   if(j===rows-1)quad([x,bottom,Z],[X,outerEnd,Z],[X,Y,Z],[x,Y,Z],wall,reverse);
  }
 }
 return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),indices:Uint32Array.from(indices)};
}


/** Immutable owner rim remains part of every streamed section of this open
 * packet, including the entrance when the adjoining landing is unloaded. */
export function appendSunkenShaftCoping(shell:Shell,coat:Geometry):Shell {
 const g=shell.geometry,n=g.positions.length/3;
 const join32=(a:Float32Array,b:Float32Array)=>{const c=new Float32Array(a.length+b.length);c.set(a);c.set(b,a.length);return c;};
 const colors=new Uint8Array(g.colors.length+coat.colors.length);colors.set(g.colors);colors.set(coat.colors,g.colors.length);
 const indices=new Uint32Array(g.indices.length+coat.indices.length);indices.set(g.indices);for(let i=0;i<coat.indices.length;i++)indices[g.indices.length+i]=n+coat.indices[i];
 return {...shell,geometry:{...g,positions:join32(g.positions,coat.positions),normals:join32(g.normals,coat.normals),colors,indices}};
}
