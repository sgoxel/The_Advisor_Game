import {featuresFor,type Tile} from "./world.ts";
/** Native renderer's only optional assetFor consumer is yard-props. */
export function assetIndependentWolfHalo(tiles:readonly Tile[]){
  return tiles.length>0&&tiles.every(t=>t.size===2&&!featuresFor(t).some(f=>f.kind==="yard-prop"));
}
