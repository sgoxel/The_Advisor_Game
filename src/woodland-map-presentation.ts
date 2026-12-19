import {forestCoverForTile} from "./forest-cover.ts";
import {convertTileGeometryToEnu,elevationToRenderY} from "./render-frame.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {emitWoodlandCrownCards,foliageBatchUvs,type FoliageUvSlice} from "./foliage-cards.ts";
import type {Geometry} from "./geometry-core.ts";
import type {Tile} from "./world.ts";

/** Replace only verified closest-map crown slices in the render upload, not
 * in the worker packet used for native scenery or collision. One allocation
 * per output buffer, with all unaffected source vertices copied bit-for-bit. */
export function buildNearWoodlandMapGeometry(tile:Tile,stock:Geometry) {
  if (tile.size!==2 || stock.uvs || stock.indices.length*3!==stock.positions.length) return;
  const trees=forestCoverForTile(tile).patches;
  const crown=(family:string)=>family==="conifer-boreal"?36:57;
  let start=stock.indices.length-trees.reduce((n,tree)=>n+30+crown(tree.family),0);
  if (start<0) return;
  const edits:{start:number;end:number;expectedY:number}[]=[];
  const positions:number[]=[], colors:number[]=[], slices:FoliageUvSlice[]=[], sways:number[]=[];
  for (const tree of trees) {
    start+=30;
    const end=start+crown(tree.family);
    if (tree.family==="warm-dry-woodland") {
      const metric=sourceUnitsPerMetreAt(tree.z), ox=tree.x-tile.minX-tile.size/2,
        oz=tree.z-tile.minZ-tile.size/2, y=elevationToRenderY(tree.y),
        expectedY=y+tree.heightM*.4*metric.z;
      const orient=((tree.variant>>>8)%4096)/4096*Math.PI*2;
      if (Math.abs(stock.positions[start*3+1]-expectedY)>elevationToRenderY(.02)) return;
      const outputStart=start-edits.length*33;
      const shades=[stock.colors.subarray(start*4,start*4+4), stock.colors.subarray((start+21)*4,(start+21)*4+4)];
      emitWoodlandCrownCards(orient,tree.radiusM,tree.heightM*.4,tree.heightM*.93,(p,uv,side)=>{
        slices.push({offset:outputStart+side*6,uv});
        for (const i of [0,1,2,0,2,3]) {
          const [x,h,z]=p[i];
          positions.push(ox+x*metric.x,y+h*metric.z,oz+z*metric.z);
          colors.push(...shades[side%2]);
          // The leaf card bends from its base (0) to its tip (1) with the shared
          // breeze, so the cutout foliage sways like the surrounding crowns.
          sways.push(Math.max(0, Math.min(1, (h-tree.heightM*.4)/(tree.heightM*.53))));
        }
      });
      edits.push({start,end,expectedY});
    }
    start=end;
  }
  if (!edits.length || stock.indices.some((index,i)=>index!==i)) return;
  const patch:Geometry={positions:new Float32Array(positions),normals:new Float32Array(positions.length),
    colors:new Uint8Array(colors),indices:Uint32Array.from({length:positions.length/3},(_,i)=>i)};
  const patchSway=new Float32Array(sways);
  const empty={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
  convertTileGeometryToEnu(tile,{terrain:empty,structures:empty,nature:patch,detail:empty});
  const count=stock.indices.length-edits.length*33;
  const replace=<T extends Float32Array|Uint8Array>(source:T,replacement:T,stride:number):T=>{
    const C=source.constructor as new (n:number)=>T, out=new C(count*stride);
    let cursor=0, destination=0;
    for (const [i,edit] of edits.entries()) {
      out.set(source.subarray(cursor*stride,edit.start*stride),destination*stride);
      destination+=edit.start-cursor;
      out.set(replacement.subarray(i*24*stride,(i+1)*24*stride),destination*stride);
      destination+=24;
      cursor=edit.end;
    }
    out.set(source.subarray(cursor*stride),destination*stride);
    return out;
  };
  return {positions:replace(stock.positions,patch.positions,3),normals:replace(stock.normals,patch.normals,3),
    colors:replace(stock.colors,patch.colors,4),indices:Uint32Array.from({length:count},(_,i)=>i),uvs:foliageBatchUvs(count,slices),
    leafSway:replace(stock.leafSway ?? new Float32Array(stock.positions.length/3),patchSway,1)};
}
