import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";

type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type Row=Readonly<{roomKey:string;storey:number;id:string}>;
type Point=Readonly<{acrossM:number;inwardM:number;aboveFloorM:number}>;
export type ResidenceDressingStreamRoom=Readonly<{key:string;storey:number;rect:readonly [number,number,number,number];floorYM:number;preferredLantern?:readonly [number,number]}>;
export const HOME_DRESSING_STREAM=Object.freeze({lookaheadM:2.5,verticalLookaheadM:1.20,intervalMs:125,maxRooms:12});
/** Rooms/floors come from the actual prepared shell, not a generated box or a
 * new owner. Legacy full-floor halls use stable existing furnishing room IDs. */
export function residenceDressingRooms(packet:Pick<Packet,"shell">,interiorId:string):readonly ResidenceDressingStreamRoom[]{
 const {shell}=packet,outer=shell.floors[0]?.panels[0];if(!interiorId||!outer||shell.floors.length>(shell.fortificationRoomPlans?5:3))return [];
 const result:ResidenceDressingStreamRoom[]=shell.fortificationRoomPlans?
    shell.fortificationRoomPlans.flatMap((p,level)=>p.rooms.map(r=>({key:r.id,storey:level,rect:[r.lateral![0],r.near,r.lateral![1],r.far] as const,
      floorYM:shell.floors[level].yM}))):shell.roomPlan?.layout==="circulation-rects"&&shell.upperRoomPlan?.layout==="circulation-rects"?
    [shell.roomPlan,shell.upperRoomPlan].flatMap((p,level)=>p.rooms.map(r=>({key:r.id,storey:level,rect:[r.lateral![0],r.near,r.lateral![1],r.far] as const,floorYM:shell.floors[level].yM}))):shell.upperRoomPlan?
    [{key:interiorId+"/FLOOR/0/OPEN-HALL",storey:0,rect:outer,floorYM:0},
     ...shell.upperRoomPlan.rooms.map(r=>({key:r.id,storey:1,rect:[r.lateral![0],r.near,r.lateral![1],r.far] as const,
      floorYM:shell.floors[1].yM,...(r.id.endsWith("/OPEN-HALL")?{preferredLantern:[0,(outer[1]+outer[3])*.5] as const}:{})}))]:
    shell.roomPlan?shell.roomPlan.rooms.map(r=>({key:r.id,storey:0,rect:[r.lateral?.[0]??outer[0],r.near,r.lateral?.[1]??outer[2],r.far],floorYM:0})):
  shell.floors.map(f=>({key:interiorId+"/FLOOR/"+f.level+"/OPEN-HALL",storey:f.level,rect:outer,floorYM:f.yM}));
 if(result.length>(shell.fortificationRoomPlans?15:HOME_DRESSING_STREAM.maxRooms)||new Set(result.map(r=>r.key)).size!==result.length||result.some(r=>!r.key||![...r.rect,r.floorYM].every(Number.isFinite)||r.rect[0]>=r.rect[2]||r.rect[1]>=r.rect[3]))return [];
 return result;
}
/** Stand on/within one actual room first, then bounded near-room lookahead.
 * Generated placements stay admitted for this exact open owner; never delete
 * or recreate a room because the camera turned or moved across its boundary. */
export function createResidenceDressingStream<T extends Row>(packet:Pick<Packet,"shell">,interiorId:string,
 generate:(roomKeys?:ReadonlySet<string>)=>readonly T[],toProp:(row:T)=>ThemedWorldProp,roomFixture?:(room:ResidenceDressingStreamRoom)=>ThemedWorldProp|readonly ThemedWorldProp[]|undefined,perRoom=false){
 const rooms=residenceDressingRooms(packet,interiorId),independent=perRoom||packet.shell.roomPlan?.layout==="circulation-rects"||(!packet.shell.roomPlan&&packet.shell.storeys===2);
 const generated=new Set<string>(),ids=new Set<string>(),lightsOff=new Set<string>();let legacy:readonly T[]|undefined,props:readonly ThemedWorldProp[]=[],next=0;
 return {update(point:Point,now:number,admit:boolean){
  if(!admit||![point.acrossM,point.inwardM,point.aboveFloorM,now].every(Number.isFinite)||now<next||point.inwardM<=.12)return props;
  const dist=(r:ResidenceDressingStreamRoom)=>{const [l,n,R,f]=r.rect,dx=Math.max(l-point.acrossM,0,point.acrossM-R),dz=Math.max(n-point.inwardM,0,point.inwardM-f),dy=Math.abs(point.aboveFloorM-r.floorYM);return {r,h:Math.hypot(dx,dz),v:dy};};
  const candidate=rooms.map(dist).filter(q=>!generated.has(q.r.key)&&q.h<=HOME_DRESSING_STREAM.lookaheadM&&q.v<=HOME_DRESSING_STREAM.verticalLookaheadM)
    .sort((a,b)=>(a.h*a.h+4*a.v*a.v)-(b.h*b.h+4*b.v*b.v)||(a.r.key<b.r.key?-1:1))[0];
  if(!candidate)return props;
  next=now+HOME_DRESSING_STREAM.intervalMs;
  const r=candidate.r,key=r.key;
  const rows=independent?generate(new Set([key])):(legacy??=generate());
  // Legacy Millwell's bespoke receipt ID is not the open hall key. It is a
  // certified one-room stock fixture; accept only its single actual floor.
  const own=rows.filter(q=>q.storey===r.storey&&(q.roomKey===key||(!independent&&rooms.length===1)));
  const add:ThemedWorldProp[]=[];
  for(const row of own){if(ids.has(row.id))continue;const prop=toProp(row);if(prop.id!==row.id)continue;ids.add(prop.id);add.push(prop);}
  const fixture=roomFixture?.(r),fixtures=fixture?("id" in fixture?[fixture]:fixture):[];for(const f of fixtures)if(!ids.has(f.id)){ids.add(f.id);add.push(f.residenceLight?{...f,residenceLight:{...f.residenceLight,enabled:!lightsOff.has(key)}}:f);}
  generated.add(key);if(add.length)props=[...props,...add];
  return props;
 },activeRoom(point:Point){
  if(![point.acrossM,point.inwardM,point.aboveFloorM].every(Number.isFinite))return;
  const inside=rooms.filter(r=>Math.abs(point.aboveFloorM-r.floorYM)<=1.2&&
    point.acrossM>=r.rect[0]&&point.acrossM<=r.rect[2]&&point.inwardM>=r.rect[1]&&point.inwardM<=r.rect[3]);
  if(inside.length)return inside[0].key;
  if(Math.abs(point.aboveFloorM)<=1.2&&packet.shell.roomPlan?.circulation?.some(([l,n,r,f])=>point.acrossM>=l&&point.acrossM<=r&&point.inwardM>=n&&point.inwardM<=f))return rooms[0]?.key;
 },lightSwitches(){return rooms.map((r,i)=>{
   const purpose=(r.storey===1?packet.shell.upperRoomPlan:packet.shell.roomPlan)?.rooms.find(q=>q.id===r.key)?.purpose;
   const label=purpose?purpose.replaceAll("-"," "):`Floor ${r.storey+1} room ${i+1}`;
   return {roomKey:r.key,label,enabled:!lightsOff.has(r.key)};
  });},setRoomLight(key:string,enabled:boolean){
  if(!rooms.some(r=>r.key===key))return false;
  if(enabled)lightsOff.delete(key);else lightsOff.add(key);
  if(props.some(p=>p.residenceLight?.roomKey===key&&p.residenceLight.enabled!==enabled))
    props=props.map(p=>p.residenceLight?.roomKey===key?{...p,residenceLight:{...p.residenceLight,enabled}}:p);
  return true;
 },get props(){return props;},evidence(){return {roomCount:rooms.length,generated:[...generated],renderReceiptIds:[...ids],lightSwitchOff:[...lightsOff],independent};}};
}
