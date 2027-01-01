import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ResidenceDressingRuntimeReceipt} from "./residence-dressing-runtime.ts";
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
/** Split the authored circulation into uncovered rectangles. Room-owned
 * space keeps its existing circuit; stairs and physically unsupported slabs
 * still have to pass the exact native pendant proof. */
export function residenceCirculationLightRooms(packet:Pick<Packet,"shell">,interiorId:string):readonly ResidenceDressingStreamRoom[]{
 const {shell}=packet,rooms=residenceDressingRooms(packet,interiorId);
 if(!rooms.length||shell.fortificationRoomPlans)return [];
 type Rect=ResidenceDressingStreamRoom["rect"];
 const valid=([l,n,r,f]:Rect)=>[l,n,r,f].every(Number.isFinite)&&r-l>.001&&f-n>.001;
 const subtract=(a:Rect,b:Rect):Rect[]=>{
  const [l,n,r,f]=a,L=Math.max(l,b[0]),N=Math.max(n,b[1]),R=Math.min(r,b[2]),F=Math.min(f,b[3]);
  if(R<=L||F<=N)return [a];
  return ([[l,n,L,f],[R,n,r,f],[L,n,R,N],[L,F,R,f]] as Rect[]).filter(valid);
 };
 const out:ResidenceDressingStreamRoom[]=[];
 for(const [level,plan] of [shell.roomPlan,shell.upperRoomPlan].entries()){
  const floor=shell.floors[level],outer=shell.floors[0]?.panels[0];
  if(plan?.layout!=="circulation-rects"||!floor||!outer)continue;
  const cuts=rooms.filter(r=>r.storey===level).map(r=>r.rect);
  for(const area of (plan.circulation??[]).slice(0,6)){
   if(!valid(area)||area[0]<outer[0]||area[1]<outer[1]||area[2]>outer[2]||area[3]>outer[3])continue;
   let pieces=[area];
   for(const cut of [...cuts,...out.filter(r=>r.storey===level).map(r=>r.rect)]){
    pieces=pieces.flatMap(p=>subtract(p,cut));if(pieces.length>24)return [];
   }
   for(const rect of pieces){
    if(Math.min(rect[2]-rect[0],rect[3]-rect[1])<1.2||Math.max(rect[2]-rect[0],rect[3]-rect[1])>10)continue;
    if(rooms.length+out.length>=HOME_DRESSING_STREAM.maxRooms)return out;
    out.push({key:interiorId+"/FLOOR/"+level+"/CIRCULATION-LIGHT/"+out.length,storey:level,rect,floorYM:floor.yM});
   }
  }
 }
 return out;
}

/** Manual switch choices live in the session, not the disposable geometry
 * stream. Hydration may supply durable OFF keys for the exact native owner;
 * explicit session overrides also survive a failed/blocked durable write.
 * A newer stream or uninstalled owner cannot write through an old lease. */
export function createResidenceRoomLightSession(){
 const choices=new Map<string,Map<string,boolean>>();
 let latest:object|undefined;
 return {bind(interiorId:string,current:()=>boolean,hydrate?:(keys:readonly string[])=>ReadonlySet<string>,hydrateChoices?:(keys:readonly string[])=>ReadonlyMap<string,boolean>){
  const token={};latest=token;
  return {
   initialOff:(keys:readonly string[]=[])=>{
    const off=new Set(hydrate?.(keys));
    for(const [key,enabled] of choices.get(interiorId)??[]){
     if(enabled)off.delete(key);else off.add(key);
    }
    return off;
   },
   initialChoices:(keys:readonly string[]=[])=>{
    const result=new Map(hydrateChoices?.(keys)??[...hydrate?.(keys)??[]].map(key=>[key,false] as const));
    for(const [key,enabled] of choices.get(interiorId)??[])if(keys.includes(key))result.set(key,enabled);
    return result;
   },
   write(key:string,enabled:boolean){
    if(latest!==token||!current())return false;
    let own=choices.get(interiorId);
    if(!own){own=new Map();choices.set(interiorId,own);}
    own.set(key,enabled);
    return true;
   }
  };
 }};
}
type RoomLightSessionLease=ReturnType<ReturnType<typeof createResidenceRoomLightSession>["bind"]>;
/** Optional selected-room read-through. Undefined/rejection means use the
 * original generator, not an empty room. The current native open-owner
 * token is required again at admission, never persisted in the record. */
export type ResidenceDressingAsyncProvider<T>=Readonly<{
 lease:()=>object|undefined;
 load:(room:ResidenceDressingStreamRoom)=>Promise<readonly T[]|undefined>;
}>;

/** Stand on/within one actual room first, then bounded near-room lookahead.
 * Generated placements stay admitted for this exact open owner; never delete
 * or recreate a room because the camera turned or moved across its boundary. */
export function createResidenceDressingStream<T extends Row>(packet:Pick<Packet,"shell">,interiorId:string,
 generate:(roomKeys?:ReadonlySet<string>)=>readonly T[],toProp:(row:T)=>ThemedWorldProp,roomFixture?:(room:ResidenceDressingStreamRoom)=>ThemedWorldProp|readonly ThemedWorldProp[]|undefined,perRoom=false,lightCirculation=false,lightSession?:RoomLightSessionLease,readOnlyPower?:()=>boolean,asyncProvider?:ResidenceDressingAsyncProvider<T>,wholeHomeLights=false){
 const rooms=residenceDressingRooms(packet,interiorId),groundRoomKeys=new Set(rooms.filter(r=>r.storey===0).map(r=>r.key)),independent=perRoom||packet.shell.roomPlan?.layout==="circulation-rects"||(!packet.shell.roomPlan&&packet.shell.storeys===2);
 const halls=lightCirculation&&roomFixture?residenceCirculationLightRooms(packet,interiorId):[],
  circuits=[...rooms,...halls],hallKeys=new Set(halls.map(r=>r.key));
 const generated=new Set<string>(),ids=new Set<string>(),lightsOff=new Set([...lightSession?.initialOff(circuits.map(r=>r.key))??[]].filter(key=>circuits.some(r=>r.key===key)));let groundRows:readonly ResidenceDressingRuntimeReceipt[]=[],groundRowsComplete=true,legacy:readonly T[]|undefined,props:readonly ThemedWorldProp[]=[],next=0;
 type Pending={key:string;lease:object;settled:boolean;rows?:readonly T[]};
 let pending:Pending|undefined;
 const manualChoices=new Map(wholeHomeLights?lightSession?.initialChoices(circuits.map(r=>r.key)):undefined);
 let defaultPower=false,wholeFixturesInstalled=false,lightRevision=0,wholeShownSource:readonly ThemedWorldProp[]|undefined,wholeShown:readonly ThemedWorldProp[]=[],wholeShownPower:boolean|undefined,wholeShownRevision=-1;
 const effective=(key:string)=>manualChoices.get(key)??defaultPower;
 const installWholeFixtures=()=>{
  if(!wholeHomeLights||wholeFixturesInstalled)return;
  wholeFixturesInstalled=true;
  const additions:ThemedWorldProp[]=[];
  for(const c of circuits){
   const f=roomFixture?.(c),rows=f?("id" in f?[f]:f):[];
   for(const row of rows)if(row.residenceLight?.roomKey===c.key&&!ids.has(row.id)){
    ids.add(row.id);additions.push(row);
   }
  }
  if(additions.length)props=[...props,...additions];
 };

 let daylightSource:readonly ThemedWorldProp[]|undefined,daylight:readonly ThemedWorldProp[]=[],unpoweredSource:readonly ThemedWorldProp[]|undefined,unpowered:readonly ThemedWorldProp[]=[];
 const beginRead=(r:ResidenceDressingStreamRoom,lease:object)=>{
  const record:Pending={key:r.key,lease,settled:false};pending=record;
  Promise.resolve().then(()=>asyncProvider&&asyncProvider.lease()===lease?asyncProvider.load(r):undefined).then(
   value=>{record.rows=value;record.settled=true;},()=>{record.settled=true;});
 };
 const shown=(night:boolean)=>{
  if(wholeHomeLights){
   defaultPower=night&&(!readOnlyPower||readOnlyPower());
   if(wholeShownSource!==props||wholeShownPower!==defaultPower||wholeShownRevision!==lightRevision){
    wholeShownSource=props;wholeShownPower=defaultPower;wholeShownRevision=lightRevision;
    wholeShown=props.map(p=>p.residenceLight?{...p,residenceLight:{...p.residenceLight,enabled:effective(p.residenceLight.roomKey)}}:p);
   }
   return wholeShown;
  }
  let visible=props;
  if(!night&&halls.length){
   if(daylightSource!==props){daylightSource=props;daylight=props.filter(p=>!p.residenceLight||!hallKeys.has(p.residenceLight.roomKey));}
   visible=daylight;
  }
  if(!readOnlyPower||night&&readOnlyPower())return visible;
  if(unpoweredSource!==visible){unpoweredSource=visible;unpowered=visible.map(p=>p.residenceLight&&p.residenceLight.enabled!==false?{...p,residenceLight:{...p.residenceLight,enabled:false}}:p);}
  return unpowered;
 };
 return {update(point:Point,now:number,admit:boolean,night=false){
  if(!admit||![point.acrossM,point.inwardM,point.aboveFloorM,now].every(Number.isFinite)||(now<next&&!pending?.settled)||point.inwardM<=.12)return shown(night);
  installWholeFixtures();
  const dist=(r:ResidenceDressingStreamRoom)=>{const [l,n,R,f]=r.rect,dx=Math.max(l-point.acrossM,0,point.acrossM-R),dz=Math.max(n-point.inwardM,0,point.inwardM-f),dy=Math.abs(point.aboveFloorM-r.floorYM);return {r,h:Math.hypot(dx,dz),v:dy};};
  const candidate=(night?circuits:rooms).map(dist).filter(q=>!generated.has(q.r.key)&&q.h<=HOME_DRESSING_STREAM.lookaheadM&&q.v<=HOME_DRESSING_STREAM.verticalLookaheadM)
    .sort((a,b)=>(a.h*a.h+4*a.v*a.v)-(b.h*b.h+4*b.v*b.v)||(a.r.key<b.r.key?-1:1))[0];
  if(!candidate){if(pending?.settled)pending=undefined;return shown(night);}
  next=now+HOME_DRESSING_STREAM.intervalMs;
  const r=candidate.r,key=r.key;
  const original=()=>hallKeys.has(key)?[]:independent?generate(new Set([key])):(legacy??=generate());
  let rows:readonly T[];
  // The original whole-home path remains synchronous except an actual
  // single room: no partial caching of the legacy multi-room generator.
  if(asyncProvider&&!hallKeys.has(key)&&(independent||rooms.length===1)){
   const lease=asyncProvider.lease();
   if(!lease){if(pending?.settled)pending=undefined;return shown(night);}
   if(pending){
    if(!pending.settled)return shown(night);
    const result=pending;pending=undefined;
    if(result.key===key&&result.lease===lease){
     // A malformed or rejected read never becomes a fabricated empty room.
     const received=result.rows;
     rows=Array.isArray(received)&&received.every(row=>row&&row.roomKey===key&&row.storey===r.storey&&typeof row.id==="string"&&row.id.length>0)&&
      new Set(received.map(row=>row.id)).size===received.length?received:original();
     if(asyncProvider.lease()!==lease)return shown(night);
    }else{
     // Settlement only updates the private record, not rendered props.
     beginRead(r,lease);
     return shown(night);
    }
   }else{
    beginRead(r,lease);
    return shown(night);
   }
  }else rows=original();
  // Legacy Millwell's bespoke receipt ID is not the open hall key. It is a
  // certified one-room stock fixture; accept only its single actual floor.
  const own=rows.filter(q=>q.storey===r.storey&&(q.roomKey===key||(!independent&&rooms.length===1)));
  const add:ThemedWorldProp[]=[];
  for(const row of own){if(ids.has(row.id))continue;const prop=toProp(row);if(prop.id!==row.id)continue;ids.add(prop.id);add.push(prop);if(row.storey===0){if("owner" in row&&"bounds" in row)groundRows=[...groundRows,row as T & ResidenceDressingRuntimeReceipt];else groundRowsComplete=false;}}
  const fixture=wholeHomeLights?undefined:roomFixture?.(r),fixtures=fixture?("id" in fixture?[fixture]:fixture):[];for(const f of fixtures)if(!ids.has(f.id)){ids.add(f.id);add.push(f.residenceLight?{...f,residenceLight:{...f.residenceLight,enabled:!lightsOff.has(key)}}:f);}
  generated.add(key);if(add.length)props=[...props,...add];
  return shown(night);
 },activeRoom(point:Point,night=false){
  if(![point.acrossM,point.inwardM,point.aboveFloorM].every(Number.isFinite))return;
  const inside=(night||wholeHomeLights?circuits:rooms).filter(r=>Math.abs(point.aboveFloorM-r.floorYM)<=1.2&&
    point.acrossM>=r.rect[0]&&point.acrossM<=r.rect[2]&&point.inwardM>=r.rect[1]&&point.inwardM<=r.rect[3]);
  if(inside.length)return inside[0].key;
  if(Math.abs(point.aboveFloorM)<=1.2&&packet.shell.roomPlan?.circulation?.some(([l,n,r,f])=>point.acrossM>=l&&point.acrossM<=r&&point.inwardM>=n&&point.inwardM<=f))return rooms[0]?.key;
 },hasEnabledLight(){return wholeHomeLights?circuits.some(c=>effective(c.key)):(!readOnlyPower||readOnlyPower())&&props.some(p=>p.residenceLight&&p.residenceLight.enabled!==false);},
 lightChoices():ReadonlyMap<string,boolean>|undefined{return wholeHomeLights?manualChoices:undefined;},
 lightSwitches(){return circuits.map((r,i)=>{
   const purpose=(r.storey===1?packet.shell.upperRoomPlan:packet.shell.roomPlan)?.rooms.find(q=>q.id===r.key)?.purpose;
   const label=hallKeys.has(r.key)?`Floor ${r.storey+1} hall ${i-rooms.length+1}`:purpose?purpose.replaceAll("-"," "):`Floor ${r.storey+1} room ${i+1}`;
   return {roomKey:r.key,label,enabled:wholeHomeLights?effective(r.key):!lightsOff.has(r.key)};
  });},setRoomLight(key:string,enabled:boolean){
  if(wholeHomeLights){
   if(readOnlyPower||!circuits.some(r=>r.key===key)||typeof enabled!=="boolean"||enabled===effective(key)||lightSession&&!lightSession.write(key,enabled))return false;
   manualChoices.set(key,enabled);lightRevision++;return true;
  }
  if(readOnlyPower||!circuits.some(r=>r.key===key)||typeof enabled!=="boolean"||enabled===!lightsOff.has(key)||
     lightSession&&!lightSession.write(key,enabled))return false;
  if(enabled)lightsOff.delete(key);else lightsOff.add(key);
  if(props.some(p=>p.residenceLight?.roomKey===key&&p.residenceLight.enabled!==enabled))
    props=props.map(p=>p.residenceLight?.roomKey===key?{...p,residenceLight:{...p.residenceLight,enabled}}:p);
  return true;
 },groundFixtureRows(roomKey:string){if(!groundRowsComplete||!groundRoomKeys.has(roomKey)||!generated.has(roomKey))return;return groundRows;},get props(){return props;},evidence(){return {roomCount:rooms.length,generated:[...generated],renderReceiptIds:[...ids],lightSwitchOff:[...lightsOff],independent};}};
}
