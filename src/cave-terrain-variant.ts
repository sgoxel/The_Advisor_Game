import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import {cutCaveVestibule,type CaveClipVertex,type CaveCutVolume,type PortalPoint} from "./cave-vestibule-cut.ts";

export type CaveTerrainProvenance=Readonly<
  {kind:"tagged";ranges:readonly StructureSurfaceRange[]} |
  {kind:"adaptive-prefix";surfaceVertices:number}
>;
const weightsArea=(a:CaveClipVertex,b:CaveClipVertex,c:CaveClipVertex)=>
  (b.weights[1]-a.weights[1])*(c.weights[2]-a.weights[2])-
  (b.weights[2]-a.weights[2])*(c.weights[1]-a.weights[1]);

type Indices=readonly [number,number,number];
type Record=Readonly<{start:number;ids:Indices;pieces:readonly (readonly CaveClipVertex[])[]}>;

/** Derive one fine-terrain variant from the actual immutable render packet.
 * Render and native contact must consume the returned geometry together.
 * Clipped vertices may live after the old adaptive prefix, so use the returned
 * exact surface ranges (topVertexCount=0), never the old numeric prefix. */
export function buildCaveTerrainVariant(
  g:Geometry,provenance:CaveTerrainProvenance,
  toLocal:(x:number,y:number,z:number)=>PortalPoint,v:CaveCutVolume,
){
  const n=g.positions.length/3;
  if(!Number.isSafeInteger(n)||g.indices.length%3||g.normals.length!==n*3||g.colors.length!==n*4||
     (g.uvs&&g.uvs.length!==n*2)||(g.forestCoarseTint&&g.forestCoarseTint.length!==n*4)||
     g.leafSway||g.leafyWind||g.leafyDensityEnds)return;
  const ranges=provenance.kind==="tagged"?provenance.ranges:undefined;
  const prefix=provenance.kind==="adaptive-prefix"?provenance.surfaceVertices:0;
  if(ranges){
    if(!ranges.length)return;
    let last=0;
    for(const [start,end] of ranges){
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
        start<last||end<=start||end>g.indices.length||start%3||end%3)return;
      last=end;
    }
  }else if(!Number.isSafeInteger(prefix)||prefix<3||prefix>n)return;
  const edits:Record[]=[];
  let topCursor=0;
  const top=(i:number,ids:Indices)=>{
    if(!ranges)return Math.max(...ids)<prefix;
    while(topCursor<ranges.length&&i>=ranges[topCursor][1])topCursor++;
    return topCursor<ranges.length&&i>=ranges[topCursor][0];
  };
  for(let i=0;i<g.indices.length;i+=3){
    const ids:Indices=[g.indices[i],g.indices[i+1],g.indices[i+2]];
    if(ids.some(j=>j>=n))return;
    if(!top(i,ids))continue;
    const p=ids.map(j=>toLocal(g.positions[j*3],g.positions[j*3+1],g.positions[j*3+2])) as [PortalPoint,PortalPoint,PortalPoint];
    if(p.some(a=>![a.x,a.inward,a.y].every(Number.isFinite)))return;
    // Fast bounds check: avoid assigning clip polygons for other cells.
    if(p.every(a=>a.inward<=0)||p.every(a=>a.inward>=v.depth)||
       p.every(a=>a.x<=-v.halfWidth)||p.every(a=>a.x>=v.halfWidth))continue;
    const pieces=cutCaveVestibule(p,v);
    if(!pieces)continue;
    const kept=pieces.reduce((a,poly)=>a+poly.slice(1,-1).reduce((b,q,j)=>b+weightsArea(poly[0],q,poly[j+2]),0),0);
    if(kept>=1-1e-10)continue;
    if(edits.length>=768)return; // hard per-owner aperture work cap, fail closed.
    edits.push({start:i,ids,pieces});
  }
  if(!edits.length)return;
  let e=0;topCursor=0;
  const indices:number[]=[],positions:number[]=[],normals:number[]=[],colors:number[]=[],uvs:number[]=[],tints:number[]=[];
  const surfaceRanges:[number,number][]=[];
  const extend=<T extends Float32Array|Uint8Array>(original:T,suffix:readonly number[]):T=>{
    const next=original instanceof Float32Array?new Float32Array(original.length+suffix.length):new Uint8Array(original.length+suffix.length);
    next.set(original);next.set(suffix,original.length);return next as T;
  };
  const vertex=(p:CaveClipVertex,ids:Indices)=>{
    const original=p.weights.findIndex(q=>q===1);
    if(original>=0)return ids[original];
    const at=(arr:ArrayLike<number>,stride:number,c:number)=>p.weights.reduce((a,q,j)=>a+q*arr[ids[j]*stride+c],0);
    const next=n+positions.length/3;
    for(let c=0;c<3;c++){positions.push(at(g.positions,3,c));normals.push(at(g.normals,3,c));}
    for(let c=0;c<4;c++){
      colors.push(Math.round(at(g.colors,4,c)));
      if(g.forestCoarseTint)tints.push(Math.round(at(g.forestCoarseTint,4,c)));
    }
    if(g.uvs)for(let c=0;c<2;c++)uvs.push(at(g.uvs,2,c));
    return next;
  };
  for(let i=0;i<g.indices.length;i+=3){
    const edit=edits[e], start=indices.length;
    const ids:Indices=[g.indices[i],g.indices[i+1],g.indices[i+2]];
    if(edit?.start===i){
      e++;
      for(const p of edit.pieces){
        let first:number|undefined;
        let prev:number|undefined;
        for(let j=1;j+1<p.length;j++){
          if(weightsArea(p[0],p[j],p[j+1])<=1e-12){prev=undefined;continue;}
          const a=first??=vertex(p[0],ids),b=prev??vertex(p[j],ids),c=vertex(p[j+1],ids);
          indices.push(a,b,c);prev=c;
        }
      }
    }else indices.push(...ids);
    if(!top(i,ids)||start===indices.length)continue;
    const last=surfaceRanges.at(-1);
    if(last?.[1]===start)last[1]=indices.length;
    else surfaceRanges.push([start,indices.length]);
  }
  if(!surfaceRanges.length)return;
  const geometry:Geometry={positions:extend(g.positions,positions),normals:extend(g.normals,normals),
    colors:extend(g.colors,colors),indices:Uint32Array.from(indices),
    ...(g.uvs?{uvs:extend(g.uvs,uvs)}:{}),
    ...(g.forestCoarseTint?{forestCoarseTint:extend(g.forestCoarseTint,tints)}:{})};
  return {geometry,surfaceRanges,topVertexCount:0 as const,changedTriangles:edits.length};
}
