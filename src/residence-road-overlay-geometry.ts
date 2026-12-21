import type { Geometry, StructureSurfaceRange } from "./geometry-core.ts";
import { cutRoadInsideRoom, type ClipVertex } from "./residence-road-overlay-cut.ts";
type Point = Readonly<{x:number;z:number}>;
type Bounds = Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>;

/** Clone a visual batch only when an explicitly tagged ground triangle crosses
 * the room. The original render source (including collision offsets) is read-only. */
export function clipResidenceRoadGeometry(
  g:Geometry,ranges:readonly StructureSurfaceRange[],
  project:(x:number,z:number)=>Point, room:Bounds,
) {
  const n=g.positions.length/3;
  if(!Number.isInteger(n)||g.colors.length!==n*4||g.normals.length!==n*3||
     (g.uvs&&g.uvs.length!==n*2)||g.forestCoarseTint||g.leafSway||g.leafyWind||
     g.leafyDensityEnds||g.indices.length%3!==0||!ranges.length)return;
  let end=0;
  for(const [a,b] of ranges){
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<end||
       a%3!==0||b%3!==0||b<=a||b>g.indices.length)return;
    end=b;
  }
  const positions:number[]=[],normals:number[]=[],colors:number[]=[],uvs:number[]=[],indices:number[]=[];
  let previous=0,changedTriangles=0;
  const copy=(a:number,b:number)=>{for(let i=a;i<b;i++)indices.push(g.indices[i]);};
  const append=(p:ClipVertex,ids:readonly number[])=>{
    const vertex=p.w.findIndex(w=>w===1);
    if(vertex>=0)return ids[vertex];
    const i=n+positions.length/3;
    const at=(v:ArrayLike<number>,stride:number,c:number)=>
      p.w[0]*v[ids[0]*stride+c]+p.w[1]*v[ids[1]*stride+c]+p.w[2]*v[ids[2]*stride+c];
    for(let c=0;c<3;c++){positions.push(at(g.positions,3,c));normals.push(at(g.normals,3,c));}
    for(let c=0;c<4;c++)colors.push(Math.round(at(g.colors,4,c)));
    if(g.uvs) for(let c=0;c<2;c++)uvs.push(at(g.uvs,2,c));
    return i;
  };
  for(const [a,b] of ranges)for(let i=a;i<b;i+=3){
    const ids=[g.indices[i],g.indices[i+1],g.indices[i+2]];
    if(ids.some(j=>j>=n))return;
    const p=ids.map(j=> project(g.positions[j*3],g.positions[j*3+2])) as [Point,Point,Point];
    const outside=cutRoadInsideRoom(p,room);
    if(!outside)continue;
    const weightArea=(a:ClipVertex,b:ClipVertex,c:ClipVertex)=>{
      const [u,v,w]=[a.w,b.w,c.w];
      return (v[1]-u[1])*(w[2]-u[2])-(v[2]-u[2])*(w[1]-u[1]);
    };
    const kept=outside.reduce((sum,poly)=>sum+poly.slice(1,-1).reduce(
      (area,v,j)=>area+weightArea(poly[0],v,poly[j+2]),0),0);
    if(kept>=1-1e-12)continue; // touching the boundary alone changes nothing
    copy(previous,i);
    changedTriangles++;
    for(const poly of outside){
      const used=new Map<number,number>();
      const index=(j:number)=>{
        const hit=used.get(j);if(hit!==undefined)return hit;
        const k=append(poly[j],ids);used.set(j,k);return k;
      };
      for(let j=1;j+1<poly.length;j++){
        // Weight-space determinant rejects zero-area fans even for vertical faces.
        if(Math.abs(weightArea(poly[0],poly[j],poly[j+1]))<1e-12)continue;
        indices.push(index(0),index(j),index(j+1));
      }
    }
    previous=i+3;
  }
  if(!changedTriangles)return;
  copy(previous,g.indices.length);
  const extend=<T extends Float32Array|Uint8Array>(input:T,extra:readonly number[])=>{
    const next=input instanceof Float32Array ? new Float32Array(input.length+extra.length) : new Uint8Array(input.length+extra.length);
    next.set(input);next.set(extra,input.length);return next as T;
  };
  const geometry:Geometry={positions:extend(g.positions,positions),normals:extend(g.normals,normals),
    colors:extend(g.colors,colors),indices:Uint32Array.from(indices),
    ...(g.uvs?{uvs:extend(g.uvs,uvs)}:{})};
  return {geometry,changedTriangles};
}