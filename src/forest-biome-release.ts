import type {Tile} from "./world-core.ts";

/** Narrow normal-game pilot; no hostname, diagnostic mode, URL parameter or
 * extra texture. These native owners have real refined terrain/trunk evidence.
 * The shared native validators still decide whether each row actually exists. */
export const FOREST_BIOME_RELEASE_SEED="ADVISOR-0126-ALDERWICK";
const prefix=FOREST_BIOME_RELEASE_SEED+"/PLANET/v5/";
const MARSH=new Set([prefix+"F3/L21/446451/2081191/PATCH",prefix+"F3/L21/446509/2081091/PATCH"]);
const FUNGAL=new Set([prefix+"F1/L21/613210/1874490/PATCH",prefix+"F1/L21/613210/1874407/PATCH",prefix+"F3/L21/446451/2081191/PATCH"]);
export function marshReleaseOwner(seed:string,tile:Tile){return seed===FOREST_BIOME_RELEASE_SEED&&MARSH.has(tile.key);}
export function fungalForestReleaseOwner(seed:string,tile:Tile){return seed===FOREST_BIOME_RELEASE_SEED&&FUNGAL.has(tile.key);}
// Complete two tested core tiles, plus a continuous one-fine-tile fringe.
// This is a release gate, not a new terrain authority or synthetic wetness.
const X0=-22026,X1=-22024,Z0=30042,Z1=30046,TAPER=2;
export function swampReleaseWeight(seed:string,x:number,z:number){
 if(seed!==FOREST_BIOME_RELEASE_SEED||!Number.isFinite(x)||!Number.isFinite(z))return 0;
 const d=Math.max(0,X0-x,x-X1,Z0-z,z-Z1),t=Math.max(0,Math.min(1,d/TAPER));
 return 1-t*t*(3-2*t);
}
export function swampReleaseTile(seed:string,tile:Tile){
 return seed===FOREST_BIOME_RELEASE_SEED&&tile.size===2&&tile.minX<X1+TAPER&&tile.minX+tile.size>X0-TAPER&&tile.minZ<Z1+TAPER&&tile.minZ+tile.size>Z0-TAPER;
}
