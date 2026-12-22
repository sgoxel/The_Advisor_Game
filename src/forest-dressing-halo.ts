import {FOREST_DRESSING_MIN_INPUT_HALO_M} from "./forest-themed-dressing.ts";
import {SOURCE_PRESENTATION_POLE_DISTANCE,SOURCE_PRESENTATION_WIDTH,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {tileForPosition,type Tile} from "./world-core.ts";

const TILE_SIZE=2,TILE_LEVEL=17,HALF_WORLD=SOURCE_PRESENTATION_WIDTH*.5;

export function canonicalForestDressingTile(tile:Tile){
  if(tile.level!==TILE_LEVEL||tile.size!==TILE_SIZE||!Number.isSafeInteger(tile.minX)||!Number.isSafeInteger(tile.minZ)||
     tile.minX< -HALF_WORLD||tile.minX+TILE_SIZE>HALF_WORLD||tile.minZ< -SOURCE_PRESENTATION_POLE_DISTANCE||
     tile.minZ+TILE_SIZE>SOURCE_PRESENTATION_POLE_DISTANCE)return;
  const exact=tileForPosition(tile.minX+1,tile.minZ+1);
  if(exact.key===tile.key&&exact.x===tile.x&&exact.z===tile.z)return exact;
}

/** Source bounds use the widest inverse metre scale over the entire padded
 * latitude interval. A seam is wrapped by canonical tile identity, not
 * clamped away. Fail closed if the 3 m extent would be unbounded/past a pole. */
export function nativeForestDressingHalo(tile:Tile){
  const t=canonicalForestDressingTile(tile);
  if(!t)return;
  const m=FOREST_DRESSING_MIN_INPUT_HALO_M,zPad=m*sourceUnitsPerMetreAt(t.minZ).z;
  const z0=t.minZ-zPad,z1=t.minZ+t.size+zPad;
  if(z0< -SOURCE_PRESENTATION_POLE_DISTANCE||z1> SOURCE_PRESENTATION_POLE_DISTANCE)return;
  const xPad=m*Math.max(sourceUnitsPerMetreAt(z0).x,sourceUnitsPerMetreAt(z1).x);
  if(xPad>=TILE_SIZE||zPad>=TILE_SIZE)return;
  const bounds={x0:t.minX-xPad,x1:t.minX+t.size+xPad,z0,z1};
  const tiles:Tile[]=[t];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    if(i===0&&j===0)continue;
    tiles.push(tileForPosition(wrapSourceX(t.minX+i*TILE_SIZE+1),t.minZ+j*TILE_SIZE+1));
  }
  return {bounds,tiles};
}
