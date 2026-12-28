import type {Geometry} from "./geometry-core.ts";
import type {InspectionBounds,InspectionSolid} from "./inspection-contact.ts";
import {rotateRoomLeaf} from "./residence-door-hinge.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {PatchTransform,RenderPoint} from "./render-frame.ts";
/** Partition exactly one authored leaf without changing vertex or triangle order. */
export function splitResidenceDetailLeaf(
  indices:Uint32Array,
  leaves:readonly (readonly [start:number,end:number,id:string])[],
  selectedId:string,
):{remainder:Uint32Array;leaf:Uint32Array}|undefined {
  if(!selectedId||indices.length%3!==0)return;
  let end=0, selected:readonly [number,number,string]|undefined;
  const ids=new Set<string>();
  for(const entry of leaves){
    const [a,b,id]=entry;
    if(!id||ids.has(id)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||
       a%3!==0||b%3!==0||a<end||b<=a||b>indices.length)return;
    ids.add(id);end=b;
    if(id===selectedId)selected=entry;
  }
  if(!selected)return;
  const [a,b]=selected;
  const remainder=new Uint32Array(indices.length-(b-a));
  remainder.set(indices.subarray(0,a));
  remainder.set(indices.subarray(b),a);
  return {remainder,leaf:indices.slice(a,b)};
}

/** A verified generic keep may own an entire detail layer consisting only
 * of its doorway leaf. Its native index/owner and detail entity stay alive;
 * the host hides that one mesh instance, never uploads an empty index buffer.
 * All other source types retain the existing nonempty split gate. */
export function residenceLeafDrawSwap(
  original:Uint32Array,leaves:readonly (readonly [number,number,string])[],source:ResidenceInteriorSource
){
  const split=splitResidenceDetailLeaf(original,leaves,source.interiorId);
  if(!split?.leaf.length)return;
  if(split.remainder.length)return {...split,mode:"replace-index-range" as const};
  const range=source.closedLeafDetailRange;
  if(!source.keepInteriorPilot||source.ownerId||source.authoredStoreys!==3||source.authoredWallHeightM!==10||
     source.halfWidthM!==7.5||source.halfDepthM!==6.5||source.hasWindowOpenings!==true||
     !Number.isFinite(source.entranceAcrossM)||Math.abs(source.entranceAcrossM!)>2.2||
     original.length!==30||range?.[0]!==0||range[1]!==30||leaves.length!==1||
     leaves[0][0]!==0||leaves[0][1]!==30||leaves[0][2]!==source.interiorId)return;
  return {...split,mode:"hide-exclusive-keep-detail" as const};
}

/** Copy only the exact authored leaf's referenced vertices. The original
 * facade remains in the native index until the replacement is installed. */
export function retainResidenceLeaf(g:Geometry,range:readonly [number,number]):Geometry|undefined{
  const [start,end]=range;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>g.indices.length||
     start%3||![30,36].includes(end-start))return;
  const vertices=g.positions.length/3;
  if(!Number.isInteger(vertices)||g.normals.length!==vertices*3||g.colors.length!==vertices*4||
     (g.uvs&&g.uvs.length!==vertices*2))return;
  const map=new Map<number,number>(),indices:number[]=[],positions:number[]=[],normals:number[]=[],colors:number[]=[],uvs:number[]=[];
  for(const i of g.indices.subarray(start,end)){
    if(i>=vertices)return;
    if(!map.has(i)){
      map.set(i,map.size);
      positions.push(...g.positions.subarray(i*3,i*3+3));
      normals.push(...g.normals.subarray(i*3,i*3+3));
      colors.push(...g.colors.subarray(i*4,i*4+4));
      if(g.uvs)uvs.push(...g.uvs.subarray(i*2,i*2+2));
    }
    indices.push(map.get(i)!);
  }
  if(!positions.every(Number.isFinite)||!normals.every(Number.isFinite))return;
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Uint8Array(colors),
    indices:new Uint32Array(indices),...(g.uvs?{uvs:new Float32Array(uvs)}:{})};
}

/** The same pivot-relative vertices and angle are used by the GPU child and
 * the small native contact list; never rebuild the stock index during motion. */
export function prepareExteriorLeaf(geometry:Geometry,pivot:RenderPoint,patch:PatchTransform){
  const positions=geometry.positions.map((v,i)=>v-[pivot.x,pivot.y,pivot.z][i%3]);
  const visual={...geometry,positions};
  const yaw=patch.yawDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  let last=NaN,solids:InspectionSolid[]=[];
  function solidsAt(angle:number,bounds:InspectionBounds):readonly InspectionSolid[]{
    if(angle!==last){
      const transformed=Array.from({length:positions.length/3},(_,i)=>{
        const j=i*3,q=rotateRoomLeaf({x:positions[j],z:positions[j+2]},{x:0,z:0},angle);
        const x=q.x+pivot.x,z=q.z+pivot.z;
        return {x:(patch.x+c*x+s*z)*SCALE,y:(positions[j+1]+pivot.y)*SCALE,z:(patch.z-s*x+c*z)*SCALE};
      });
      solids=[];
      for(let i=0;i<geometry.indices.length;i+=3){
        const a=transformed[geometry.indices[i]],b=transformed[geometry.indices[i+1]],c=transformed[geometry.indices[i+2]];
        solids.push({triangle:[a,b,c],minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
          minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y),minZ:Math.min(a.z,b.z,c.z),maxZ:Math.max(a.z,b.z,c.z)});
      }
      last=angle;
    }
    return solids.filter(a=>a.minX<=bounds.maxX&&a.maxX>=bounds.minX&&a.minY<=bounds.maxY&&a.maxY>=bounds.minY&&
      a.minZ<=bounds.maxZ&&a.maxZ>=bounds.minZ);
  }
  return {geometry:visual,solidsAt};
}
