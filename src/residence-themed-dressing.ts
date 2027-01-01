import { RESIDENCE_DRESSING_KINDS, residenceDressingCenterOffset, residenceDressingRecipe, seededResidenceDressing,
 type ResidenceDressingCondition, type ResidenceDressingKind, type ResidenceDressingRecipe } from "./residence-dressing-art.ts";

/** Shell-local physical metres (x across the opening, y up from the authored
 * shell origin, z inward). Never pass a camera/wrapped source position. */
export type DressingVolume=Readonly<{x0:number;x1:number;y0:number;y1:number;z0:number;z1:number}>;
type FloorRectangle=Pick<DressingVolume,"x0"|"x1"|"z0"|"z1">;
type Zone=ResidenceDressingRecipe["zones"][number];
type QuarterTurn=0|1|2|3;
type Ownership=Readonly<{roomKey:string;storey:number}>;
export type DressingRoom=Readonly<{key:string;storey:number;bounds:DressingVolume;
 zones:readonly Zone[];condition?:ResidenceDressingCondition}>;
type SupportIdentity=Ownership & Readonly<{key:string}>;
/** A wall support describes one uninterrupted, solid patch, never the entire
 * facade by default. along is z on an x plane, x on a z plane. wall.direction
 * is the quarter-turn facing *into* the room: 0 +z, 1 +x, 2 -z, 3 -x. */
export type DressingSupport=SupportIdentity & (
 Readonly<{kind:"floor"|"surface"; y:number; contact:FloorRectangle}> |
 Readonly<{kind:"wall";direction:QuarterTurn;plane:number;along0:number;along1:number;y0:number;y1:number}>
);
export type DressingSlot=Ownership & Readonly<{
 key:string;supportKey:string;zone:Zone;allowed:readonly ResidenceDressingKind[];
 x:number;y:number;z:number;direction:QuarterTurn;priority?:number
}>;
export type DressingExclusion=Readonly<{kind:"door"|"passage"|"stair"|"window"|"fixture";bounds:DressingVolume}>;
export type ResidenceDressingInput=Readonly<{
 seed:string;interiorId:string;room:DressingRoom;
 /** Include externally authored entry, room doorway/passage, stair and window
  * omissions when they affect this room; fixtures include current furniture. */
 exclusions:readonly DressingExclusion[];
 supports:readonly DressingSupport[];anchors:readonly DressingSlot[];limit?:number;
}>;
export type ResidenceDressingPlacement=Readonly<{
 id:string;roomKey:string;storey:number;slotKey:string;supportKey:string;
 centerM:readonly [number,number,number]; yawRad:number;
 recipe:ResidenceDressingRecipe; bounds:DressingVolume;
}>;

const EPS=1e-6, DEFAULT_LIMIT=8, MAX_LIMIT=12, OBJECT_GAP=.06;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const keyOK=(x:string)=>typeof x==="string"&&x.length>0&&x.length<=512;
const finite=(...values:number[])=>values.every(n=>Number.isFinite(n)&&Math.abs(n)<1000);
const directionOK=(n:number):n is QuarterTurn=>Number.isInteger(n)&&n>=0&&n<=3;
const near=(a:number,b:number)=>Math.abs(a-b)<=EPS;
const rectOK=(r:FloorRectangle)=>finite(r.x0,r.x1,r.z0,r.z1)&&r.x0+EPS<r.x1&&r.z0+EPS<r.z1;
const boundsOK=(v:DressingVolume)=>rectOK(v)&&finite(v.y0,v.y1)&&v.y0+EPS<v.y1;
function withinRect(inner:FloorRectangle,outer:FloorRectangle){
 return inner.x0>=outer.x0-EPS&&inner.x1<=outer.x1+EPS&&inner.z0>=outer.z0-EPS&&inner.z1<=outer.z1+EPS;
}
function within(inner:DressingVolume,outer:DressingVolume){
 return withinRect(inner,outer)&&inner.y0>=outer.y0-EPS&&inner.y1<=outer.y1+EPS;
}
const overlapY=(a:DressingVolume,b:DressingVolume)=>a.y0<b.y1-EPS&&a.y1>b.y0+EPS;
const overlapXZ=(a:FloorRectangle,b:FloorRectangle,margin:number)=>
 a.x0<b.x1+margin-EPS&&a.x1>b.x0-margin+EPS&&a.z0<b.z1+margin-EPS&&a.z1>b.z0-margin+EPS;

function infringes(box:DressingVolume,other:DressingExclusion,egressMargin:number){
 switch(other.kind){
  // Circulation is deliberately excluded even at proposed shelf height.
  case "door":case "passage":case "stair":return overlapXZ(box,other.bounds,egressMargin);
  // Raised window envelopes reject items at their real aperture height; a
  // low trunk entirely below the opening does not occlude glass or shutters.
  case "window":return overlapY(box,other.bounds)&&overlapXZ(box,other.bounds,.11);
  case "fixture":return overlapY(box,other.bounds)&&overlapXZ(box,other.bounds,.035);
 }
}
function seedOrder(parts:readonly unknown[]){
 let h=2166136261;
 const raw=JSON.stringify(parts);
 for(let i=0;i<raw.length;i++)h=Math.imul(h^raw.charCodeAt(i),16777619);
 return (h^(h>>>16))>>>0;
}
function inspectedSupport(s:DressingSupport,room:DressingRoom){
 const b=room.bounds;
 if(s.kind==="wall"){
  if(!directionOK(s.direction)||!finite(s.plane,s.along0,s.along1,s.y0,s.y1)||s.along0+EPS>=s.along1||s.y0+EPS>=s.y1||
    s.y0<b.y0-EPS||s.y1>b.y1+EPS)return false;
  const usesX=(s.direction&1)===1, t0=usesX?b.z0:b.x0, t1=usesX?b.z1:b.x1;
  const plane=usesX?(s.direction===1?b.x0:b.x1):(s.direction===0?b.z0:b.z1);
  return near(s.plane,plane)&&s.along0>=t0-EPS&&s.along1<=t1+EPS;
 }
 if(!finite(s.y)||!rectOK(s.contact)||!withinRect(s.contact,b)||s.y<b.y0-EPS||s.y>=b.y1-EPS)return false;
 return s.kind==="floor"?near(s.y,b.y0):s.kind==="surface"&&s.y>b.y0+EPS;
}
function shapeFor(slot:DressingSlot,recipe:ResidenceDressingRecipe){
 const [,dy,dz]=residenceDressingCenterOffset(recipe),d=slot.direction;
 const dx=[0,dz,0,-dz][d],inward=[dz,0,-dz,0][d];
 const [hw,hd]=recipe.footprintHalfM, rx=(d&1)?hd:hw,rz=(d&1)?hw:hd;
 const center=[slot.x+dx,slot.y+dy,slot.z+inward] as const;
 const box={x0:center[0]-rx,x1:center[0]+rx,y0:slot.y,y1:slot.y+recipe.sizeM[1],z0:center[2]-rz,z1:center[2]+rz};
 return {center,box};
}
function onSupport(slot:DressingSlot,recipe:ResidenceDressingRecipe,s:DressingSupport,box:DressingVolume,room:DressingRoom){
 if(s.kind==="wall"){
  if(recipe.anchor!=="wall-lower-back"||slot.direction!==s.direction||
    slot.y<room.bounds.y0+(recipe.mountHeightM??Infinity)-EPS)return false;
  const usesX=!!(s.direction&1),normalAt=usesX?slot.x:slot.z,along=usesX?slot.z:slot.x;
  const [half]=recipe.footprintHalfM;
  return near(normalAt,s.plane)&&along-half>=s.along0-EPS&&along+half<=s.along1+EPS&&
   box.y0>=s.y0-EPS&&box.y1<=s.y1+EPS;
 }
 return ((s.kind==="floor"&&recipe.anchor==="ground-center")||(s.kind==="surface"&&recipe.anchor==="surface-center"))&&
  near(slot.y,s.y)&&withinRect(box,s.contact);
}

/** Only the exact selected slot and art kind are durable. Native placement
 * receipts are reconstructed from the current validated room inputs. */
export type ResidenceDressingDescriptor=Readonly<{slotKey:string;kind:ResidenceDressingKind}>;
function prepareDressing(input:ResidenceDressingInput){
 const {seed,interiorId,room,exclusions,supports,anchors}=input,limit=input.limit??DEFAULT_LIMIT;
 if(!keyOK(seed)||!keyOK(interiorId)||!keyOK(room.key)||!Number.isInteger(room.storey)||room.storey<0||room.storey>2||
   !boundsOK(room.bounds)||!Number.isInteger(limit)||limit<1||limit>MAX_LIMIT||
   supports.length>64||anchors.length>64||exclusions.length>128||
   exclusions.some(x=>!["door","passage","stair","window","fixture"].includes(x.kind)||!boundsOK(x.bounds)))return;
 const owned=(a:Ownership)=>a.roomKey===room.key&&a.storey===room.storey;
 const counts=<T extends {key:string}>(xs:readonly T[])=>{
  const count=new Map<string,number>();for(const x of xs)count.set(x.key,(count.get(x.key)??0)+1);return count;
 };
 const ss=supports.filter(owned),as=anchors.filter(owned),supportCount=counts(ss),slotCount=counts(as);
 const known=new Map(ss.filter(s=>keyOK(s.key)&&supportCount.get(s.key)===1&&inspectedSupport(s,room)).map(s=>[s.key,s]));
 const candidates=as.filter(a=>keyOK(a.key)&&slotCount.get(a.key)===1&&directionOK(a.direction)&&
  finite(a.x,a.y,a.z,a.priority??0)&&room.zones.includes(a.zone));
 candidates.sort((a,b)=>(b.priority??0)-(a.priority??0)||cmp(a.key,b.key));
 const owner=JSON.stringify([interiorId,room.key,room.storey]);
 const condition=room.condition??seededResidenceDressing("simple-shelf",seed,owner,0).condition;
 if(condition!=="maintained"&&condition!=="worn")return;
 return {seed,interiorId,room,exclusions,limit,known,candidates,owner,condition};
}
type PreparedDressing=NonNullable<ReturnType<typeof prepareDressing>>;
function placementFor(prepared:PreparedDressing,slot:DressingSlot,kind:ResidenceDressingKind,placed:readonly ResidenceDressingPlacement[]):ResidenceDressingPlacement|undefined{
 const {seed,interiorId,room,exclusions,known,condition}=prepared,support=known.get(slot.supportKey);
 if(!support||!RESIDENCE_DRESSING_KINDS.includes(kind)||!slot.allowed.includes(kind))return;
 const recipe=residenceDressingRecipe(kind,condition);
 if(!recipe.zones.includes(slot.zone))return;
 const {center,box}=shapeFor(slot,recipe);
 if(!within(box,room.bounds)||!onSupport(slot,recipe,support,box,room)||
   exclusions.some(x=>infringes(box,x,recipe.doorClearanceM))||
   placed.some(x=>overlapXZ(box,x.bounds,OBJECT_GAP)&&overlapY(box,x.bounds)))return;
 return {id:JSON.stringify(["home-dressing-v1",seed,interiorId,room.key,room.storey,slot.key]),
  roomKey:room.key,storey:room.storey,slotKey:slot.key,supportKey:support.key,
  centerM:center,yawRad:slot.direction*Math.PI/2,recipe,bounds:box};
}
/** Validate the stored selected rows against the current supports, exclusions,
 * slot identity and recipe; never repeat selection of the unchosen slots.
 * The caller must first verify the complete immutable input and content digest.
 * A malformed row causes the entire record to miss, never partial hydration. */
export function hydrateResidenceDressingDescriptors(input:ResidenceDressingInput,raw:unknown):readonly ResidenceDressingPlacement[]|undefined{
 const prepared=prepareDressing(input);
 if(!prepared||!Array.isArray(raw)||raw.length>prepared.limit)return;
 const placed:ResidenceDressingPlacement[]=[];
 let previous=-1;
 for(const value of raw){
  if(!value||typeof value!=="object"||Object.keys(value).length!==2||
    typeof value.slotKey!=="string"||!RESIDENCE_DRESSING_KINDS.includes(value.kind))return;
  const i=prepared.candidates.findIndex(slot=>slot.key===value.slotKey);
  if(i<=previous)return;
  const row=placementFor(prepared,prepared.candidates[i],value.kind,placed);
  if(!row)return;
  placed.push(row);previous=i;
 }
 return placed;
}
/** Select only supported room furniture. Unrecognized, floating, duplicate or
 * wrong-owner proposals never acquire an object ID or geometry. Sort by
 * authored priority then canonical slot key rather than loader order. */
export function planResidenceThemedDressing(input:ResidenceDressingInput):readonly ResidenceDressingPlacement[]{
 const prepared=prepareDressing(input);
 if(!prepared)return [];
 const {seed,owner,known,candidates,limit}=prepared,placed:ResidenceDressingPlacement[]=[];
 for(const slot of candidates){
  if(!known.has(slot.supportKey))continue;
  const keyOrder=[...new Set(slot.allowed.filter(key=>RESIDENCE_DRESSING_KINDS.includes(key)))];
  keyOrder.sort((a,b)=>seedOrder([seed,owner,slot.key,a])-seedOrder([seed,owner,slot.key,b])||cmp(a,b));
  for(const kind of keyOrder){
   const row=placementFor(prepared,slot,kind,placed);
   if(!row)continue;
   placed.push(row);break;
  }
  if(placed.length>=limit)break;
 }
 return placed;
}
