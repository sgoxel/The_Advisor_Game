import type {Geometry} from "./geometry-core.ts";
import {buildCaveShell} from "./cave-shell-mesh.ts";
import {caveFloorAtDepth} from "./cave-room-plan.ts";
import type {MinePlan} from "./mine-route-plan.ts";

type Point=readonly [number,number,number];

/** Append only miner support timber in the chosen loaded sections. The
 * braces are physical faces in the same mesh used by the collision caster,
 * and never tagged as floors. No rail is removed, and no outside terrain
 * render data is mutated. */
export function buildMineShell(plan:MinePlan,activeSectionIds:readonly string[]){
 const shell=buildCaveShell(plan.shell,activeSectionIds);
 if(!shell)return;
 const geometry=shell.geometry,frames=plan.braces.filter(f=>activeSectionIds.includes(f.section));
 if(!frames.length)return {...shell,braces:[]};
 if(frames.length>8)return;
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
 const wood=[102,74,47,255] as const,endGrain=[116,86,53,255] as const;
 const quad=(normal:Point,a:Point,b:Point,c:Point,d:Point,end=false)=>{
  const i=geometry.positions.length/3+positions.length/3;
  for(const p of [a,b,c,d]){positions.push(...p);normals.push(...normal);colors.push(...(end?endGrain:wood));}
  indices.push(i,i+1,i+2,i,i+2,i+3);
 };
 const beam=(x:number,X:number,y:number,Y:number,z:number,Z:number)=>{
  const a:Point=[x,y,z],b:Point=[X,y,z],c:Point=[X,Y,z],d:Point=[x,Y,z];
  const e:Point=[x,y,Z],f:Point=[X,y,Z],g:Point=[X,Y,Z],h:Point=[x,Y,Z];
  quad([0,0,-1],a,d,c,b);quad([0,0,1],e,f,g,h);
  quad([-1,0,0],a,e,h,d);quad([1,0,0],b,c,g,f);
  quad([0,-1,0],a,b,f,e,true);quad([0,1,0],d,h,g,c,true);
 };
 for(const f of frames){
  const z=f.z-.10,Z=f.z+.10,y=Math.min(caveFloorAtDepth(z),caveFloorAtDepth(Z))-.04;
  // Measure overhead clearance from the highest swept tread, not frame centre.
  const top=Math.max(caveFloorAtDepth(z),caveFloorAtDepth(Z))+f.clearanceM;
  const x=f.clearHalfWidthM;
  beam(-x-.19,-x,y,top+.14,z,Z);beam(x,x+.19,y,top+.14,z,Z);
  beam(-x-.19,x+.19,top,top+.19,z,Z);
 }
 const expand=<T extends Float32Array|Uint8Array|Uint32Array>(base:T,add:readonly number[]):T=>{
  const next=(base instanceof Float32Array?new Float32Array(base.length+add.length):
    base instanceof Uint32Array?new Uint32Array(base.length+add.length):new Uint8Array(base.length+add.length)) as T;
  next.set(base);next.set(add,base.length);return next;
 };
 const braced:Geometry={positions:expand(geometry.positions,positions),normals:expand(geometry.normals,normals),
  colors:expand(geometry.colors,colors),indices:expand(geometry.indices,indices)};
 return {...shell,geometry:braced,braces:frames};
}

