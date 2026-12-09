import { WORLD_SEED,WORLD_FOUNDATION_VERSION } from "./config.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE,SOURCE_PRESENTATION_WIDTH } from "./planet.ts";

/** Addresses deliberately match the existing wild-wolf habitat resolver. */
export const WOLF_OWNER_CELL_SIZE=8;
const LONGITUDE_COLUMNS=SOURCE_PRESENTATION_WIDTH/WOLF_OWNER_CELL_SIZE;
const POLE_ROWS=SOURCE_PRESENTATION_POLE_DISTANCE/WOLF_OWNER_CELL_SIZE;
/** Pilot scarcity: compare 169 neighboring addresses at most. Winners are
 * strictly separated by at least seven cells in one axis (about 855 m north/
 * south or at the equator east/west). This is not a physical global wolf range;
 * east/west spacing contracts with latitude. Habitat can only reduce occupancy. */
export const WOLF_OWNER_NEIGHBOUR_RADIUS=6;
const VERSION="wolf-owner-rank-v1";
type Cell=Readonly<{x:number;z:number}>;
type Ranked=Readonly<Cell & {rank:number}>;

function canonical(x:number,z:number):Cell|null{
  if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||z < -POLE_ROWS||z>=POLE_ROWS)return null;
  return {x:((x%LONGITUDE_COLUMNS)+LONGITUDE_COLUMNS)%LONGITUDE_COLUMNS,z};
}

/** Same avalanche style as the game's deterministic household-dog owner rank.
 * No shared mutable PRNG state; final tie uses canonical coordinates, not order. */
function ownerRank(prefix:string,cell:Cell):Ranked{
  const key=`${prefix}/${cell.x}/${cell.z}`;
  let h=2166136261;
  for(let i=0;i<key.length;i++) h=Math.imul(h^key.charCodeAt(i),16777619);
  h=Math.imul(h^(h>>>16),0x85ebca6b);
  h=Math.imul(h^(h>>>13),0xc2b2ae35);
  return {...cell,rank:(h^(h>>>16))>>>0};
}
const compare=(a:Ranked,b:Ranked)=>a.rank-b.rank||a.z-b.z||a.x-b.x;

export function wolfOwnerElection(cellX:number,cellZ:number,seed=WORLD_SEED,foundation=WORLD_FOUNDATION_VERSION){
  const cell=canonical(cellX,cellZ);
  if(!cell||!seed||!foundation||seed.length>128||foundation.length>40)return null;
  const prefix=`${seed}/${foundation}/${VERSION}`,entry=ownerRank(prefix,cell);
  let best=entry,count=0;
  for(let dz=-WOLF_OWNER_NEIGHBOUR_RADIUS;dz<=WOLF_OWNER_NEIGHBOUR_RADIUS;dz++)
    for(let dx=-WOLF_OWNER_NEIGHBOUR_RADIUS;dx<=WOLF_OWNER_NEIGHBOUR_RADIUS;dx++){
      const other=canonical(cell.x+dx,cell.z+dz);
      if(!other)continue;
      const ranked=ownerRank(prefix,other);
      if(compare(ranked,best)<0)best=ranked;
      count++;
    }
  // Another address can suppress this one. It is not a fallback spawn target;
  // its own neighborhood election and habitat authority would be required.
  return {seed,foundation,cell:entry,neighborhoodBest:best,compared:count,
    selected:compare(entry,best)===0};
}
