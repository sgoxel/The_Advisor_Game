/** #994: a bounded first plan for compatible one-storey homes.
 * Metres in the already-loaded residence coordinate system, not world units. */
export interface RoomPartition {
  readonly doorKey: string;
  readonly floor: 0;
  readonly rooms: readonly [string, string];
  readonly z: number;
  readonly opening: Readonly<{ left: number; right: number; height: number }>;
}
export interface ResidenceRoomPlan {
  readonly rooms: ReadonlyArray<Readonly<{ id: string; near: number; far: number }>>;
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
