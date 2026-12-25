/** #994: a bounded first plan for compatible one-storey homes.
 * Metres in the already-loaded residence coordinate system, not world units. */
export interface RoomPartition {
  readonly doorKey: string;
  readonly floor: number;
  readonly rooms: readonly [string, string];
  /** Historic plane-coordinate field: on a legacy/Z wall it is Z; on an explicit X wall it is X. Do not read directly for hinges. */
  readonly z: number;
  readonly axis?: "x"|"z";
  readonly span?: readonly [left: number, right: number];
  readonly opening: Readonly<{ left: number; right: number; height: number }>;
}
export interface ResidenceRoomPlan {
  readonly rooms: ReadonlyArray<Readonly<{ id: string; near: number; far: number; lateral?: readonly [number, number]; purpose?: "shared-living"|"sleeping"|"wash"|"storage"|"trade-storage"|"tool-storage" }>>;
  readonly layout?: "ironley-compact"|"circulation-rects"|"upper-private";
  readonly style?: "compact"|"I"|"L"|"H";
  /** Explicit common walk strips; no furniture can occupy these. */
  readonly circulation?: readonly (readonly [number,number,number,number])[];
  /** Additional continuous native partition rectangles. */
  readonly solidWalls?: readonly (readonly [number,number,number,number])[];
  readonly divider?: readonly [left: number, near: number, right: number, far: number];
  readonly partitions: readonly RoomPartition[];
}

const MIN_ROOM_DEPTH = 2.15;
const MIN_HALF_WIDTH = 1.6;
const HALF_DOOR = .5;

/** No new house, slab or prewarm job is created. Incompatible programmes
 * retain the first playable shell until stairs/partitions can be fitted jointly. */
export function planResidenceRooms(
  homeId: string, storeys: number, authoredRoomCount: number | undefined,
  halfWidth: number, depth: number, clearHeight: number,
): ResidenceRoomPlan | undefined {
  if (!homeId || storeys !== 1 || (authoredRoomCount !== 2 && authoredRoomCount !== 3)
      || ![halfWidth, depth, clearHeight].every(Number.isFinite)
      || halfWidth < MIN_HALF_WIDTH || depth < MIN_ROOM_DEPTH * authoredRoomCount
      || clearHeight < 2.23) return;
  const base = homeId + "/FLOOR/0";
  const span = depth / authoredRoomCount;
  const rooms = Array.from({length: authoredRoomCount}, (_, index) => ({
    id: base + "/ROOM/" + index, near: index * span,
    far: index + 1 === authoredRoomCount ? depth : (index + 1) * span,
  }));
  const partitions: RoomPartition[] = rooms.slice(0, -1).map((room, index) => ({
    doorKey: base + "/CONNECTION/" + index + "-" + (index + 1),
    floor: 0, rooms: [room.id, rooms[index+1].id], z: room.far,
    opening: {left:-HALF_DOOR, right: HALF_DOOR, height: Math.min(2.1, clearHeight - .13)},
  }));
  return {rooms, partitions};
}


export const IRONLEY_COMPACT_SEED="ADVISOR-0126-ALDERWICK";
export const IRONLEY_COMPACT_ACTOR=IRONLEY_COMPACT_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/7";
export const IRONLEY_COMPACT_HOME=IRONLEY_COMPACT_SEED+"/v5/F/0/0/0/0/"+IRONLEY_COMPACT_ACTOR.replace("/RESIDENT/","/RESIDENCE/");
export const IRONLEY_COMPACT_TILE=IRONLEY_COMPACT_SEED+"/PLANET/v5/F1/L21/1488958/723576/PATCH";

/** First compact layout: the existing large front living space gives each
 * rear room its own door. The retained z=5.8 wall hosts the stock rack. */
export function planIronleyCompact(homeId:string,storeys:number,count:number|undefined,w:number,d:number,h:number):ResidenceRoomPlan|undefined{
 if(homeId!==IRONLEY_COMPACT_HOME||storeys!==1||count!==3||Math.abs(w-3.2)>1e-8||
    Math.abs(d-8.7)>1e-8||Math.abs(h-2.63)>1e-8||![w,d,h].every(Number.isFinite))return;
 const key=homeId+"/FLOOR/0",z=2*d/3,division=-.42,half=.06;
 // Negative offset leaves the right pivot room through its stock 105-degree
 // overtravel while both 1 m leaves and the physical rack stay unchanged.
 const rooms=[
  {id:key+"/ROOM/0",near:0,far:z,lateral:[-w,w] as const},
  {id:key+"/ROOM/1",near:z,far:d,lateral:[-w,division-half] as const},
  {id:key+"/ROOM/2",near:z,far:d,lateral:[division+half,w] as const},
 ];
 const partitions:RoomPartition[]=[-1.04,.47].map((x,i)=>({
  doorKey:key+"/CONNECTION/0-"+(i+1),floor:0,rooms:[rooms[0].id,rooms[i+1].id],z,
  span:i===0?[-w,division]:[division,w],
  opening:{left:x-HALF_DOOR,right:x+HALF_DOOR,height:Math.min(2.1,h-.13)},
 }));
 return {rooms,partitions,layout:"ironley-compact",divider:[division-half,z+.06,division+half,d]};
}

/** One bounded upper room for the certified native owner envelopes whose existing
 * stock furnishing slots have been independently certified. Never claim a
 * third storey or the authored six-room programme. */
export function planUpperPrivateRoom(home:string,w:number,d:number,h:number,role:"artisan"|"innkeeper"|"farmer"):ResidenceRoomPlan|undefined{
 if(!home||Math.abs(w-3.7)>1e-8||Math.abs(d-9)>1e-8||Math.abs(h-2.63)>1e-8)return;
 const key=home+"/FLOOR/1",plane=-.9,mid=role==="artisan"?6.65:7.15;
 const hall={id:key+"/OPEN-HALL",near:0,far:d,lateral:[plane+.06,w] as const,purpose:"shared-living" as const};
 const room={id:key+"/PRIVATE-SLEEPING",near:0,far:d,lateral:[-w,plane-.06] as const,purpose:"sleeping" as const};
 return {layout:"upper-private",rooms:[hall,room],partitions:[{doorKey:key+"/CONNECTION/0-1",floor:1,
   rooms:[hall.id,room.id],axis:"x",z:plane,span:[0,d],opening:{left:mid-.5,right:mid+.5,height:2.1}}]};
}
