import {verifyStockFloorRoutes,retainedFixtureClearOfDoorSweep} from "./residence-layout-admission.ts";
import {buildWindowWallFaces,residenceWindowPlan,stockUpperLeftResidenceWindowPlan} from "./residence-window-plan.ts";
import {roomDoorPoint} from "./residence-door-frame.ts";
import {HEARTHBROOK_FURNISHED_HOME,HEARTHBROOK_FURNISHED_TILE,type ResidenceLayoutFacts} from "./residence-seeded-layout.ts";
import {rectangularCirculationBounds} from "./residence-circulation-bounds.ts";
import {IRONLEY_COMPACT_ACTOR,IRONLEY_COMPACT_HOME,IRONLEY_COMPACT_SEED,IRONLEY_COMPACT_TILE} from "./residence-room-plan.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "./planet.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {residenceCondition,MILLWELL_PILOT_ID} from "./residence-lived-in-plan.ts";
import {BRIAR_ROUND_STOOL_VISUAL} from "./briar-round-stool-art.ts";
import {residenceDressingRecipe,type ResidenceDressingKind} from "./residence-dressing-art.ts";
import type {ResidenceEntryWorldPoint} from "./residence-entry-placement.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {planResidenceThemedDressing,type DressingExclusion,type DressingRoom,type DressingSlot,
 type DressingSupport,type DressingVolume,type ResidenceDressingPlacement,type ResidenceDressingInput} from "./residence-themed-dressing.ts";
import type {Tile} from "./world.ts";

type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type Rect=readonly [number,number,number,number];
type NativeTile=Pick<Tile,"key"|"minX"|"minZ"|"size">;
export type GenericHomeStamp=Readonly<{tileKey:string;serial:number;seed:string;interiorId:string}>;
export type GenericHomeInventory=Readonly<{
 /** Supplied by the installed home owner only, including every existing
  * presentation/physical fixture. An empty confirmed register is legal for
  * an unfurnished admitted shell; missing/partial occupancy is not. */
 stamp:GenericHomeStamp;complete:true;fixtures:readonly DressingVolume[];
}>;
export type GenericHomeAccess=Readonly<{ok:true;scope:"camera-only";actor:string;home:string;portal:string}>;
export type GenericHomeDressingInput=Readonly<{
 tile:NativeTile; packet:Packet; source:ResidenceInteriorSource;
 installed?:GenericHomeStamp; opened?:GenericHomeStamp;
 access?:GenericHomeAccess; inventory?:GenericHomeInventory;
 /** Presentation only, supplied for the actual already-open native Debug view. Never a resident access or mutation grant. */
 debugReadOnly?:GenericHomeStamp;
 /** Optional measured rectangular room or stock two-storey open hall. Other historical layouts retain
  * their existing plan dependencies and are admitted by the stream adapter. */
 roomKeys?:ReadonlySet<string>;
 /** Canonical resident identity from the authorized native owner. */
 layoutFacts?:ResidenceLayoutFacts;
 /** Internal preflight only: stock semantic fixture receipts to relocate. */
 relocation?:readonly GenericHomeDressingReceipt[];
 relocationFloor?:number;
}>;
export type GenericHomeDressingReceipt=ResidenceDressingPlacement & Readonly<{
 visual?:typeof BRIAR_ROUND_STOOL_VISUAL;
 owner:GenericHomeStamp;sceneCenterM:readonly [number,number,number];
 worldCenter:ResidenceEntryWorldPoint;worldFront:ResidenceEntryWorldPoint;
}>;
export type RetainedResidenceFixture=Pick<GenericHomeDressingReceipt,"id"|"slotKey"|"centerM"|"yawRad"|"recipe"|"bounds">;
const EPS=.001,STANDARD_CAP=2,EXTERIOR_APERTURE_M=.68;
const BRIAR_HOME="ADVISOR-0126-KERRAN/v5/F/0/0/0/0/ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENCE/27";
const BRIAR_UPPER_SUPPORT="floor/1/panel/1";
const finite=(...n:number[])=>n.every(Number.isFinite);
const close=(a:number,b:number)=>finite(a,b)&&Math.abs(a-b)<EPS;
const goodRect=([x,z,X,Z]:Rect)=>finite(x,z,X,Z)&&X-x>EPS&&Z-z>EPS;
const validVolume=(p:DressingVolume)=>goodRect([p.x0,p.z0,p.x1,p.z1])&&finite(p.y0,p.y1)&&p.y1>p.y0;
const equal=(a:GenericHomeStamp,b:GenericHomeStamp)=>
 a.tileKey===b.tileKey&&a.serial===b.serial&&a.seed===b.seed&&a.interiorId===b.interiorId;
const validStamp=(x:GenericHomeStamp)=>Number.isSafeInteger(x.serial)&&x.serial>0&&!!x.tileKey&&!!x.seed&&!!x.interiorId;
/** This token describes a current native presentation lease, not a user's
 * access grant. A disabled, locked/stale or different open view cannot get one. */
const debugHomeViews=new WeakSet<object>();
export function debugHomeDressingView(installed:GenericHomeStamp|undefined,opened:GenericHomeStamp|undefined,debugOnly:boolean,debugEnabled:boolean,canonicalOwner:boolean){
 if(!debugOnly||!debugEnabled||!canonicalOwner||!installed||!opened||!validStamp(installed)||!validStamp(opened)||!equal(installed,opened))return;
 const view=Object.freeze({...opened});debugHomeViews.add(view);return view;
}
export function genericHomeDressingCurrent(row:GenericHomeDressingReceipt,installed:GenericHomeStamp|undefined,opened:GenericHomeStamp|undefined){
 return !!installed&&!!opened&&validStamp(installed)&&validStamp(opened)&&equal(row.owner,installed)&&equal(row.owner,opened);
}

function contains(outer:Rect,inner:Rect) {
 return inner[0]>=outer[0]-EPS&&inner[1]>=outer[1]-EPS&&inner[2]<=outer[2]+EPS&&inner[3]<=outer[3]+EPS;
}
function clip(a:Rect,b:Rect):Rect{
 return [Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
}
function physicalVolume(rect:Rect,y0:number,y1:number):DressingVolume{
 const [x0,z0,x1,z1]=rect;
 return {x0,x1,z0,z1,y0,y1};
}

/** Exact quad for a panel on the owning tile. Indices, normals and all
 * four physical corners must agree, not merely a centre support ray. */
function measureQuad(p:Packet,frame:LocalRenderFrame,rect:Rect,level:number,start:number,normal:1|-1,toleranceLift:number):number|undefined{
 const g=p.mesh.geometry,C=SCALE;
 if(!Number.isSafeInteger(start)||start<0||start+6>g.indices.length||!goodRect(rect))return;
 const [l,n,r,f]=rect;
 const corners=[[l,n],[l,f],[r,n],[r,f]].map(([x,z])=>{const w=p.placement.toWorld(x,z,level);return frame.sourceToRender(w.x,w.z,w.y);});
 const ids=Array.from(g.indices.slice(start,start+6)),seen=new Set<number>();let lift:number|undefined;
 if(new Set(ids).size!==4)return;
 for(const id of ids){
  const j=id*3,x=g.positions[j],y=g.positions[j+1],z=g.positions[j+2],ny=g.normals[j+1];
  if(!finite(x,y,z)||!close(ny,normal))return;
  const k=corners.findIndex(c=>close((x-c.x)*C,0)&&close((z-c.z)*C,0));
  if(k<0)return;
  const dy=(y-corners[k].y)*C;
  if(dy< -EPS||dy>toleranceLift+EPS||(lift!==undefined&&!close(lift,dy)))return;
  seen.add(k);lift=dy;
 }
 return seen.size===4&&lift!==undefined?Math.max(0,lift):undefined;
}

function exclusionsAroundCuts(
 source:ResidenceInteriorSource,shell:Packet["shell"],outer:Rect,level:number,y0:number,y1:number,
):DressingExclusion[]{
 const [left,near,right,far]=outer;
 const route=Math.max(source.openingWidthM/2,.55,...(shell.roomPlan?.partitions??[]).map(p=>Math.max(-p.opening.left,p.opening.right)))+.08;
 const box=(r:Rect)=>physicalVolume(r,y0,y1),wall=EXTERIOR_APERTURE_M;
 const out:DressingExclusion[]=[
  {kind:"passage",bounds:box([-route,near-.5,route,far+.5])},
  {kind:"door",bounds:box([-source.openingWidthM/2,near-.35,source.openingWidthM/2,near+.65])},
  // Exterior fenestration can differ from shell panel widths. Keep the
  // perimeter strips completely clear, never infer a blank wall location.
  {kind:"window",bounds:box([left,near,left+wall,far])},
  {kind:"window",bounds:box([right-wall,near,right,far])},
  {kind:"window",bounds:box([left,near,right,near+wall])},
  {kind:"window",bounds:box([left,far-wall,right,far])},
 ];
 for(const p of shell.roomPlan?.partitions??[]){
  if(p.floor!==level)continue;
  // Whatever the current leaf angle, keep either side of the doorway
  // and the rest of its solid partition outside a prop footprint.
  out.push({kind:"door",bounds:box([p.opening.left,p.z-.63,p.opening.right,p.z+.63])},
   {kind:"fixture",bounds:box([left,p.z-.065,right,p.z+.065])});
 }
 for(const flight of shell.stairs){
  if(flight.fromLevel!==level&&flight.toLevel!==level)continue;
  const [l,n,r,f]=flight.opening;
  out.push({kind:"stair",bounds:box([l-.16,n-.82,r+.16,f+.89])});
  const z=flight.fromLevel===level?n-.20:f+.20;
  // Reserve the lateral transfer between the central access lane and the
  // full flight/landing width, not just the cutout along the stairs.
  out.push({kind:"stair",bounds:box([Math.min(l,-route)-.18,z-.57,Math.max(r,route)+.18,z+.57])});
 }
 return out;
}

/** Ground-contact furnishings for other admitted, genuinely surveyed homes.
 * Millwell still goes through its original bespoke pilot. Nothing is granted
 * by proximity or debug alone, and no new physics body is installed. */
type PreparedGenericDressingRecord=Readonly<{
 input:ResidenceDressingInput;
 project:(rows:readonly ResidenceDressingPlacement[])=>readonly GenericHomeDressingReceipt[];
}>;
/** First native admission slice: the exact shared one-room floor-contact
 * recipe. Other existing layout paths remain synchronous and untouched. */
export function prepareGenericHomeDressingRecord(input:GenericHomeDressingInput):PreparedGenericDressingRecord|undefined{
 const {source,packet}=input,shell=packet.shell,outer=shell.floors[0]?.panels[0];
 if(source.layoutHints?.houseType!=="shack"||source.authoredStoreys!==1||source.authoredRoomCount!==1||
    source.authoredWallHeightM!==2.4||source.halfWidthM!==1.2||source.halfDepthM!==1.7||source.openingWidthM!==.95||
    shell.storeys!==1||shell.roomPlan||shell.stairs.length||!outer||!close(outer[2]-outer[0],1.8)||!close(outer[3]-outer[1],3.1)||
    packet.livedIn||packet.physicsProps?.length||input.relocation)return;
 let prepared:PreparedGenericDressingRecord|undefined;
 planGenericHomeDressing(input,p=>{prepared=p;return [];});
 return prepared;
}
export function planGenericHomeDressing(input:GenericHomeDressingInput,deferOneRoom?:(prepared:PreparedGenericDressingRecord)=>readonly GenericHomeDressingReceipt[]):readonly GenericHomeDressingReceipt[]{
 const {tile,packet:p,source,installed,opened,inventory,access}=input;
 const upperPlan=p.shell.upperRoomPlan,requested=input.roomKeys,upperPrivate=upperPlan?.layout==="upper-private"?upperPlan.rooms.find(r=>r.purpose==="sleeping"):undefined;
 if(upperPrivate&&requested){
   const keys=new Set<string>();
   if(requested.has(source.interiorId+"/FLOOR/0/OPEN-HALL"))keys.add(source.interiorId+"/FLOOR/0/OPEN-HALL");
   if(requested.has(upperPrivate.id))keys.add(source.interiorId+"/FLOOR/1/OPEN-HALL");
   input={...input,roomKeys:keys};
 }
 const normalOwner=!!access&&access.ok===true&&access.scope==="camera-only"&&access.actor===source.ownerId&&
   !!access.home&&source.interiorId.endsWith("/"+access.home)&&access.portal===access.home+"/ENTRANCE";
 const debugView=!source.farmsteadInteriorPilot&&!source.watchhouseInteriorPilot&&!source.forgeInteriorPilot&&!source.keepInteriorPilot&&!source.chateauInteriorPilot&&
   !!installed&&!!opened&&!!input.debugReadOnly&&debugHomeViews.has(input.debugReadOnly)&&validStamp(input.debugReadOnly)&&
   equal(input.debugReadOnly,installed)&&equal(input.debugReadOnly,opened);
 if(!opened||!installed||!inventory||inventory.complete!==true||(!normalOwner&&!debugView)||
   !validStamp(installed)||!validStamp(opened)||!equal(installed,opened)||!equal(installed,inventory.stamp)||
   installed.tileKey!==tile.key||p.tileKey!==tile.key||source.interiorId!==installed.interiorId||source.interiorId===MILLWELL_PILOT_ID||
   !source.ownerId||!source.interiorId.startsWith(installed.seed+"/")||
   !finite(tile.minX,tile.minZ,tile.size)||tile.size<=0||tile.size>8||!source.closedLeafDetailRange||
   !source.closedLeafDetailRange.every(Number.isSafeInteger)||source.closedLeafDetailRange[0]<0||
   ![30,36].includes(source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0])||inventory.fixtures.length>64||
   !inventory.fixtures.every(validVolume)||p.livedIn||p.physicsProps?.length)return [];
 const portal=JSON.stringify([installed.seed,source.interiorId,source.recipeVersion]),shell=p.shell,origin=p.placement.toWorld(0,0,0);
 if(p.portalKey!==portal||p.floor.portalKey!==portal||p.placement.portalKey!==portal||shell.portalKey!==portal||
   !Number.isInteger(source.authoredStoreys)||source.authoredStoreys!==shell.storeys||!finite(shell.clearHeightM,shell.ceiling.yM)||
   shell.clearHeightM<1.95||shell.storeys<1||shell.storeys>3||shell.floors.length!==shell.storeys||shell.stairs.length!==shell.storeys-1||
   !close(origin.y,p.floor.floorY)||!close(wrapSourceX(origin.x-source.entranceX)*SCALE,0)||!close((origin.z-source.entranceZ)*SCALE,0)||
   !close(shell.opening.widthM,source.openingWidthM)||!close(shell.opening.heightM,source.openingHeightM))return [];
 const [outer]=shell.floors[0].panels;
 if(!outer||!goodRect(outer)||shell.floors[0].panels.length!==1)return [];
 const [l,n,r,f]=outer;
 const shack=source.layoutHints?.houseType==="shack"&&source.authoredStoreys===1&&source.authoredRoomCount===1&&
   source.authoredWallHeightM===2.4&&source.halfWidthM===1.2&&source.halfDepthM===1.7&&source.openingWidthM===.95&&
   shell.storeys===1&&!shell.roomPlan&&!shell.stairs.length&&close(r-l,1.8)&&close(f-n,3.1);
 if((!shack&&(r-l<4.3||f-n<4.5))||!close(l,-r)||!close(n,0)||!close(shell.floors[0].yM,0))return [];
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),owner={...installed};
 const stage:Array<{rect:Rect;key:string;lift:number}>[]=[];
 let supportIndex=0,lastSupportEnd=0;
 const validSupport=(range:readonly [number,number]|undefined)=>!!range&&range.every(Number.isSafeInteger)&&range[0]>=lastSupportEnd&&range[1]===range[0]+6&&range[1]<=p.mesh.geometry.indices.length;
 for(const [i,floor] of shell.floors.entries()){
  if(floor.level!==i||!finite(floor.yM)||!floor.panels.length||floor.panels.length>4||
    i>0&&(!floor.stairOpening||!goodRect(floor.stairOpening)||!close(floor.yM-shell.floors[i-1].yM,shell.clearHeightM+shell.slabThicknessM)))return [];
  const indexed:Array<{rect:Rect;key:string;lift:number}>=[];
  for(const [k,panel] of floor.panels.entries()){
   if(!goodRect(panel)||!contains(outer,panel))return [];
   const support=p.mesh.supports[supportIndex];
   if(!support||!validSupport(support))return [];
   lastSupportEnd=support[1];
   const lift=measureQuad(p,frame,panel,floor.yM,support[0],1,i===0?.04:EPS);
   if(lift===undefined)return [];
   indexed.push({rect:panel,key:"floor/"+i+"/panel/"+k,lift});supportIndex++;
  }
  stage.push(indexed);
 }
 for(const [i,flight] of shell.stairs.entries()){
  if(flight.fromLevel!==i||flight.toLevel!==i+1||!goodRect(flight.opening)||!contains(outer,flight.opening)||
    !axisEqual(flight.opening,shell.floors[i+1].stairOpening!)||!flight.steps.length||flight.steps.length>23)return [];
  for(const step of flight.steps){
   if(!goodRect(step.tread)||!contains(flight.opening,step.tread)||!Number.isFinite(step.yM))return [];
   const support=p.mesh.supports[supportIndex];
   if(!support||!validSupport(support))return [];
   lastSupportEnd=support[1];
   if(measureQuad(p,frame,step.tread,step.yM,support[0],1,EPS)===undefined)return [];
   supportIndex++;
  }
 }
 const topLevel=shell.floors.at(-1)!.yM,roof=p.mesh.ceilingUndersides[0];
 if(p.mesh.supports.length!==supportIndex||!close(shell.ceiling.yM,topLevel+shell.clearHeightM)||shell.ceiling.panels.length!==1||
   !contains(shell.ceiling.panels[0],outer)||
   p.mesh.ceilingUndersides.length!==1||!roof||!validSupport(roof)||
   measureQuad(p,frame,shell.ceiling.panels[0],shell.ceiling.yM,roof[0],-1,EPS)===undefined)return [];
 if(shack){
  const roomKey=source.interiorId+"/FLOOR/0/OPEN-HALL";
  if(input.roomKeys&&!input.roomKeys.has(roomKey))return [];
  const panel=stage[0][0],tokens={roomKey,storey:0};
  const room:DressingRoom={key:roomKey,storey:0,bounds:physicalVolume(outer,0,shell.clearHeightM),
   zones:["living"],condition:residenceCondition(source.interiorId)};
  const supports:DressingSupport[]=[{...tokens,key:panel.key,kind:"floor",y:0,contact:{x0:l,x1:r,z0:n,z1:f}}];
  const anchors:DressingSlot[]=[{...tokens,key:"rear-storage",supportKey:panel.key,x:0,y:0,z:2.5,direction:2,priority:1,zone:"living",allowed:["travel-trunk"]}];
  const exclusions:DressingExclusion[]=[{kind:"passage",bounds:physicalVolume([l,-.2,r,1.8],0,shell.clearHeightM)},
   ...inventory.fixtures.map(bounds=>({kind:"fixture" as const,bounds}))];
  const descriptorInput:ResidenceDressingInput={seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors,limit:1,exclusions};
  const project=(rows:readonly ResidenceDressingPlacement[])=>rows.flatMap(row=>{
   const [x,y,z]=row.centerM,sceneCenterM=[x,y+panel.lift,z] as const;
   const worldCenter=p.placement.toWorld(x,z,sceneCenterM[1]),worldFront=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),sceneCenterM[1]);
   return [worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z))?[{...row,owner,sceneCenterM,worldCenter,worldFront}]:[];
  });
  return deferOneRoom?deferOneRoom({input:descriptorInput,project}):project(planResidenceThemedDressing(descriptorInput));
 }
 const programme=shell.roomPlan;
 if(programme?.layout==="ironley-compact"){
  if(owner.seed!==IRONLEY_COMPACT_SEED||owner.interiorId!==IRONLEY_COMPACT_HOME||owner.tileKey!==IRONLEY_COMPACT_TILE||
     source.ownerId!==IRONLEY_COMPACT_ACTOR||!verifyIronleyCompactHost(p,frame))return [];
  return ironleyCompactDressing(input,owner,outer,stage[0][0]);
 }
 if(programme?.layout==="circulation-rects"&&upperPlan?.layout==="circulation-rects"&&shell.storeys===2){
   if([...programme.partitions,...upperPlan.partitions].some(q=>!meshContainsLeaf(p,q.doorKey)))return [];
   if(p.replannedDressing){if(inventory.fixtures.length)return [];return p.replannedDressing.filter(r=>!input.roomKeys||input.roomKeys.has(r.roomKey)).map(r=>({...r,owner}));}
   const level=input.relocationFloor;
   if(!input.relocation||(level!==0&&level!==1))return [];
   const plan=level===0?programme:upperPlan,rects=rectangularCirculationBounds(plan,outer,shell.clearHeightM,level,{x:0,z:level===0?.7:shell.stairs[0].endZM+.55});
   if(!rects)return [];
   const y=shell.floors[level].yM,roof=y+shell.clearHeightM;
   const base=exclusionsAroundCuts(source,{...shell,roomPlan:undefined},outer,level,y,roof).filter(e=>e.kind!=="window");
   // This exact frame owns four upper-left apertures only; all other sides
   // are solid. Use the actual vertical sill so a low bed under a true pane
   // does not consume its daylight, while tall furniture cannot occlude it.
   const windows=stockUpperLeftResidenceWindowPlan(2*source.halfWidthM,2*source.halfDepthM,source.authoredWallHeightM!,source.openingWidthM,source.openingHeightM);
   if(!windows||!source.hasUpperLeftWindowOpenings)return [];
   if(level===1)for(const w of windows.windows)base.push({kind:"window",bounds:physicalVolume([outer[0],source.halfDepthM-w.right,outer[0]+.68,source.halfDepthM-w.left],w.bottom-.10,w.top+.10)});
   const shift=rects.exclusions.map(e=>({...e,bounds:{...e.bounds,y0:e.bounds.y0+y,y1:e.bounds.y1+y}}));
   return relocateTwoFloorFixtures(input,owner,stage[level],rects,[...base,...shift],level);
 }
 if(programme?.layout==="circulation-rects"){
  if(shell.storeys!==1||shell.stairs.length||programme.partitions.some(p=>!meshContainsLeaf(input.packet,p.doorKey)))return [];
  const rects=rectangularCirculationBounds(programme,outer,shell.clearHeightM);
  if(!rects)return [];
  const exterior=exclusionsAroundCuts(source,{...shell,roomPlan:undefined},outer,0,0,shell.clearHeightM).filter(e=>e.kind!=="passage");
  if(owner.interiorId===HEARTHBROOK_FURNISHED_HOME)return hearthbrookFurnishedDressing(input,owner,frame,stage[0][0],rects,[...exterior,...rects.exclusions]);
  if(p.replannedDressing){
    // Certified immutable near-home descriptor; actual GPU receipt still needs
    // matching opened/installed/access stamps and only the requested room.
    if(inventory.fixtures.length)return [];
    return p.replannedDressing.filter(r=>!input.roomKeys||input.roomKeys.has(r.roomKey)).map(r=>({...r,owner}));
  }
  if(input.relocation)return relocateRectangularDressing(input,owner,frame,stage[0],rects,[...exterior,...rects.exclusions]);
  if(p.retainedDressing)return retainedRectangularDressing(input,owner,stage[0],rects,[...exterior,...rects.exclusions],p.retainedDressing);
  return rectangularDressing(input,owner,stage[0],rects,[...exterior,...rects.exclusions]);
 }
 if(programme){
  if(shell.storeys!==1||programme.rooms.length<2||programme.rooms.length>3||programme.partitions.length!==programme.rooms.length-1||
    !close(programme.rooms[0].near,n)||!close(programme.rooms.at(-1)!.far,f)||
    programme.rooms.some((room,i)=>!room.id.startsWith(source.interiorId+"/")||!finite(room.near,room.far)||room.far-room.near<2.1||
      i>0&&!close(programme.rooms[i-1].far,room.near))||
    programme.partitions.some((p,i)=>p.axis==="x"||p.floor!==0||!close(p.z,programme.rooms[i].far)||p.rooms[0]!==programme.rooms[i].id||
      p.rooms[1]!==programme.rooms[i+1].id||!finite(p.opening.left,p.opening.right,p.opening.height)||
      p.opening.left>=0||p.opening.right<=0||p.opening.height>=shell.clearHeightM||
      !meshContainsLeaf(input.packet,p.doorKey)))return [];
 }
 // The back-room hutch is only eligible in a proven authored three-room ground shell.
 const rearLarder=programme?.rooms.length===3, cap=rearLarder?3:STANDARD_CAP;
 const out:GenericHomeDressingReceipt[]=[];
 // The two stock halls have independent slots: a ground trunk and an upper
 // washstand. Briar's historical upper seat also requires its exact ground
 // trunk receipt; re-certify that prerequisite only when the upper hall is
 // requested, never plan upper props at ground-level entry.
 const scopedTwoFloors=!programme&&shell.storeys===2&&input.roomKeys;
 const wantsUpper=scopedTwoFloors&&input.roomKeys!.has(source.interiorId+"/FLOOR/1/OPEN-HALL");
 const needsBriarGround=wantsUpper&&owner.interiorId===BRIAR_HOME;
 for(const floor of shell.floors){
  if(scopedTwoFloors&&!input.roomKeys!.has(source.interiorId+"/FLOOR/"+floor.level+"/OPEN-HALL")&&
    !(needsBriarGround&&floor.level===0))continue;
  const y=floor.yM,level=floor.level;
  const rooms=programme?.rooms??[{id:source.interiorId+"/FLOOR/"+level+"/OPEN-HALL",near:n,far:f}];
  const base=exclusionsAroundCuts(source,shell,outer,level,y,y+shell.clearHeightM);
  for(const [roomN,part] of rooms.entries()){
   if(out.length>=cap)break;
   const larder=rearLarder&&roomN===2;
   if(larder&&out.length!==STANDARD_CAP)continue;
   const rect:Rect=[l,part.near+(roomN>0?.06:0),r,part.far-(roomN+1<rooms.length?.06:0)];
   const room:DressingRoom={key:part.id,storey:level,bounds:physicalVolume(rect,y,y+shell.clearHeightM),
    zones:larder?["larder"]:["living","wash"],condition:residenceCondition(source.interiorId)};
   const proof=stage[level].map(s=>({...s,rect:clip(s.rect,rect)})).filter(s=>goodRect(s.rect));
   const tokens={roomKey:room.key,storey:level};
   const supports:DressingSupport[]=proof.map(s=>({...tokens,key:s.key,kind:"floor",y,
    contact:{x0:s.rect[0],x1:s.rect[2],z0:s.rect[1],z1:s.rect[3]}}));
   const slots:DressingSlot[]=[],forWash=level>0||out.some(row=>row.recipe.key==="travel-trunk");
   for(const [k,at] of [.58,.76,.39,.23].entries())for(const side of [-1,1] as const){
    const x=side<0?l+1.04:r-1.04,z=rect[1]+at*(rect[3]-rect[1]);
    const panel=proof.find(s=>contains(s.rect,[x,z,x,z]));
    if(panel)slots.push({...tokens,key:`wall-side/${side}/${k}`,supportKey:panel.key,x,y,z,direction:side<0?1:3,
      priority:4-k,zone:larder?"larder":forWash?"wash":"living",allowed:larder?["food-hutch"]:forWash?["washstand"]:["travel-trunk"]});
   }
   const fixtures:DressingExclusion[]=inventory.fixtures.map(bounds=>({kind:"fixture",bounds}));
   const grant=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors:slots,limit:1,exclusions:[...base,...fixtures]});
   for(const row of grant){
    const lift=proof.find(s=>s.key===row.supportKey)?.lift;
    if(lift===undefined)continue;
    const [x,at,z]=row.centerM,sceneCenterM=[x,at+lift,z] as const;
    const worldCenter=p.placement.toWorld(x,z,sceneCenterM[1]);
    const worldFront=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),sceneCenterM[1]);
    if([worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))out.push({...row,owner,sceneCenterM,worldCenter,worldFront});
   }
  }
 }
 const rack=rearPartitionRack(input,frame,owner,out,outer);
 if(rack)out.push(rack);
 // Exact extra upper-hall slot only; keep the generic residence cap and its
 // original two placements unchanged for all other installed rooms.
 const stool=briarUpperStool(input,owner,out,outer,stage[1]);
 if(stool)out.push(stool);
 // Keep Briar's already witnessed exact three-object installation unchanged.
 // Other actual stock large-houses may enrich one admitted floor at a time.
 const enriched=owner.interiorId===BRIAR_HOME?out:enrichStockTwoFloors(input,owner,outer,stage,out);
 const scoped=scopedTwoFloors?enriched.filter(row=>input.roomKeys!.has(row.roomKey)):enriched;
 if(!upperPrivate)return scoped;
 // Preserve stable IDs, exact furniture positions/recipes and the old slot
 // keys, but attach actual upstairs furniture to the new private room owner.
 return scoped.map(row=>row.storey===1?{...row,roomKey:upperPrivate.id}:row);
}



/** Stock physical two-storey halls, not invented six-room partitions. Extra
 * fixtures use measured slab panels and exact owner/role, immutable seed slots,
 * a full-height perimeter veto, original occupied boxes, and actual swept
 * contact on the central floor lane and existing stair transfer. */
function enrichStockTwoFloors(input:GenericHomeDressingInput,owner:GenericHomeStamp,outer:Rect,
 stage:readonly (readonly {rect:Rect;key:string;lift:number}[])[],old:readonly GenericHomeDressingReceipt[]):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory,layoutFacts}=input,shell=p.shell,id=layoutFacts?.identity;
 if(shell.storeys!==2||shell.roomPlan||source.layoutHints?.houseType!=="large-house"||!inventory||
   !id||id.code!==source.ownerId||id.homeOwner!==id.code||!source.interiorId.endsWith("/"+id.homeBuilding)||
   shell.stairs.length!==1||shell.stairs[0].steps.length!==14)return old;
 const out=[...old],w=outer[2]-outer[0],d=outer[3]-outer[1];
 if(w<6.8||w>9||d<8||d>11)return old;
 for(const floor of shell.floors){
   const {level,yM:y}=floor,key=source.interiorId+"/FLOOR/"+level+"/OPEN-HALL";
   if(input.roomKeys&&!input.roomKeys.has(key))continue;
   const own=old.filter(r=>r.roomKey===key);
   if(own.length!==1)continue;
   const base=exclusionsAroundCuts(source,shell,outer,level,y,y+shell.clearHeightM),token={roomKey:key,storey:level};
   const supports:DressingSupport[]=stage[level].map(q=>({...token,key:q.key,kind:"floor",y,contact:{x0:q.rect[0],z0:q.rect[1],x1:q.rect[2],z1:q.rect[3]}}));
   const kinds:readonly SupplementalSlot[]=level===0?[
     {kind:"trestle-table",zone:"living"},{kind:"carved-chair",zone:"living"},
     ...(id.role==="artisan"||id.role==="blacksmith"?[{kind:"hearth-tool-basket",zone:"hearth-side"} as const]:
         id.role==="innkeeper"||id.role==="trader"||id.role==="merchant"||id.role==="farmer"?[{kind:"food-hutch",zone:"larder"} as const]:[])
   ]:[{kind:"sleeping-pallet",zone:"sleeping"}];
   const added:GenericHomeDressingReceipt[]=[];
   let placementHash=2166136261;
   for(const c of owner.seed+"/"+owner.interiorId+"/"+level+"/"+id.role)placementHash=Math.imul(placementHash^c.charCodeAt(0),16777619);
   const depthStart=(placementHash>>>0)%5;
   for(const recipe of kinds){
     const room:DressingRoom={key,storey:level,bounds:physicalVolume(outer,y,y+shell.clearHeightM),zones:[recipe.zone],condition:residenceCondition(source.interiorId)};
     const anchors:DressingSlot[]=[];
     // Fractional wall-side candidates preserve stable, seed-ranked slots.
     // A full-height window veto is kept on both stock floors (no physical
     // upstairs apertures yet). Real cutout panels veto unsupported furniture.
     for(const [a,fx] of [.19,.81,.32,.68].entries())for(const [b,fz] of [.18,.82,.36,.64,.50].entries()){
       const x=outer[0]+fx*w,z=outer[1]+fz*d,panel=stage[level].find(q=>contains(q.rect,[x,z,x,z]));
       if(!panel)continue;
       for(const direction of [0,1] as const)anchors.push({...token,key:"floor-set/"+recipe.kind+"/"+a+"/"+b+"/"+direction,
         supportKey:panel.key,zone:recipe.zone,allowed:[recipe.kind],x,y,z,direction,priority:5-((b+depthStart)%5)});
     }
     if(recipe.kind==="carved-chair"){
       const table=added.find(r=>r.recipe.key==="trestle-table");
       if(table){const [x,,z]=table.centerM,b=table.bounds,gap=.43;
         for(const [i,[sx,sz,direction]] of [[x,b.z0-gap,0],[b.x0-gap,z,1],[x,b.z1+gap,2],[b.x1+gap,z,3]].entries()){
          const panel=stage[level].find(q=>contains(q.rect,[sx,sz,sx,sz]));if(panel)anchors.push({...token,key:"floor-set/table-seat/"+i,
           supportKey:panel.key,zone:recipe.zone,allowed:[recipe.kind],x:sx,y,z:sz,direction:direction as 0|1|2|3,priority:20-i});
         }
       }
     }
     // Preserve the original occupied envelopes and test the actual shared
     // body routes below; placement gap alone is not proof of access.
     const fixtures:DressingExclusion[]=[...inventory.fixtures,...own.map(r=>r.bounds),...added.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
     const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors,limit:1,exclusions:[...base,...fixtures]});
     if(!row)continue;
     const lift=stage[level].find(q=>q.key===row.supportKey)?.lift;if(lift===undefined)continue;
     const [x,a,z]=row.centerM,sceneCenterM=[x,a+lift,z] as const,worldCenter=p.placement.toWorld(x,z,a+lift),
       worldFront=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),a+lift);
     if(![worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))continue;
     const grant={...row,owner,sceneCenterM,worldCenter,worldFront};
     if(verifyStockFloorRoutes(p,level,[...own,...added,grant]))added.push(grant);
   }
   out.push(...added);
 }
 return out;
}

/** Geometry, roster and occupied bounds come from the same installed shell.
 * The optional seat won't re-home earlier furniture or use the opposite side
 * of the roof opening when a source or an inventory record changes. */
function briarUpperStool(input:GenericHomeDressingInput,owner:GenericHomeStamp,
 original:readonly GenericHomeDressingReceipt[],outer:Rect,
 panels:readonly {rect:Rect;key:string;lift:number}[]|undefined):GenericHomeDressingReceipt|undefined{
 const {packet:p,source,inventory}=input,roomKey=BRIAR_HOME+"/FLOOR/1/OPEN-HALL";
 if(owner.interiorId!==BRIAR_HOME||!inventory||p.shell.storeys!==2||p.shell.roomPlan||
    original.length!==2||original[0].recipe.key!=="travel-trunk"||original[0].storey!==0)return;
 const floor=p.shell.floors[1],flight=p.shell.stairs[0],wash=original[1],host=panels?.find(s=>s.key===BRIAR_UPPER_SUPPORT);
 if(!floor||!flight||flight.steps.length!==14||!host||!close(host.lift,0)||!close(floor.yM,2.8)||
    wash.roomKey!==roomKey||wash.storey!==1||wash.recipe.key!=="washstand"||wash.supportKey!==host.key)return;
 const [l,n,r,f]=outer,[x0,z0,x1,z1]=host.rect;
 if(!close(r-l,7.4)||!close(f-n,9)||!close(x0,l)||!close(x1,r)||
    !close(z0,flight.endZM)||!close(flight.endZM-n,4.55)||!close(z1,f))return;
 const y=floor.yM,x=l+1.04,z=n+(f-n)*.77,tokens={roomKey,storey:1};
 const room:DressingRoom={key:roomKey,storey:1,bounds:physicalVolume(outer,y,y+p.shell.clearHeightM),
   condition:residenceCondition(owner.interiorId),zones:["living"]};
 const support:DressingSupport={...tokens,key:host.key,kind:"floor",y,contact:{x0,z0,x1,z1}};
 const slot:DressingSlot={...tokens,key:"upper-hall-window-clear-seat",supportKey:host.key,zone:"living",
   x,y,z,direction:1,allowed:["low-stool"]};
 // A slightly larger washstand buffer preserves practical access beside it,
 // not just non-overlap of the two render envelopes.
 const v=wash.bounds,washClearance:DressingVolume={...v,x0:v.x0-.045,x1:v.x1+.045,z0:v.z0-.045,z1:v.z1+.045};
 const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports:[support],anchors:[slot],limit:1,
   exclusions:[...exclusionsAroundCuts(source,p.shell,outer,1,y,y+p.shell.clearHeightM),
     ...inventory.fixtures.map(bounds=>({kind:"fixture" as const,bounds})),{kind:"fixture",bounds:washClearance}]});
 if(!row)return;
 const [a,b,c]=row.centerM,worldCenter=p.placement.toWorld(a,c,b),worldFront=p.placement.toWorld(a+1,c,b);
 if(![worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))return;
 return {...row,owner,sceneCenterM:row.centerM,worldCenter,worldFront,visual:BRIAR_ROUND_STOOL_VISUAL};
}
const axisEqual=(a:Rect,b:Rect)=>!!b&&a.every((v,i)=>close(v,b[i]));
function meshContainsLeaf(p:Pick<Packet,"mesh">,key:string){
 const matches=p.mesh.roomLeaves.filter(x=>x.doorKey===key);
 return matches.length===1&&Number.isInteger(matches[0].start)&&matches[0].start>=0&&
  matches[0].end-matches[0].start===36&&matches[0].end<=p.mesh.geometry.indices.length;
}


/** One wall-mounted utensil rack, distinct from the three floor slots. It can
 * touch only the verified inward face of its own stock partition. */
function rearPartitionRack(
 input:GenericHomeDressingInput,frame:LocalRenderFrame,owner:GenericHomeStamp,
 original:readonly GenericHomeDressingReceipt[],outer:Rect,
):GenericHomeDressingReceipt|undefined{
 const {packet:p,source,inventory}=input,programme=p.shell.roomPlan;
 if(!programme||programme.rooms.length!==3||p.shell.storeys!==1||original.length!==3||!inventory)return;
 const rear=programme.rooms[2],host=programme.partitions[1];
 if(original[2].roomKey!==rear.id||original[2].recipe.key!=="food-hutch"||!host||
    host.rooms[1]!==rear.id||!close(host.z,rear.near))return;
 const [left,,right]=outer,roof=p.shell.clearHeightM,plane=host.z+.06;
 const rack=residenceDressingRecipe("kitchen-rack",residenceCondition(owner.interiorId));
 const hw=rack.footprintHalfM[0],room:DressingRoom={key:rear.id,storey:0,
   condition:rack.condition,zones:["larder"],bounds:physicalVolume([left,plane,right,rear.far],0,roof)};
 const corridor=Math.max(source.openingWidthM/2,.55,...programme.partitions.map(p=>Math.max(-p.opening.left,p.opening.right)))+.08;
 const low=Math.max(host.opening.right,corridor+rack.doorClearanceM)+hw;
 const high=right-EXTERIOR_APERTURE_M-.11-hw;
 if(!finite(low,high)||high-low<2*EPS||!verifiedRearPartitionFace(p,frame,host.doorKey,host.opening.right,right,plane,roof))return;
 const stamp={roomKey:rear.id,storey:0},key="native-right-partition/rear-face";
 const support:DressingSupport={...stamp,key,kind:"wall",direction:0,plane,along0:host.opening.right,along1:right,y0:0,y1:roof};
 const slot:DressingSlot={...stamp,key:"rear-partition-kitchen-rack",supportKey:key,zone:"larder",
  allowed:["kitchen-rack"],x:(low+high)/2,y:Math.max(rack.mountHeightM??0,1.19),z:plane,direction:0};
 // The generic no-contact partition proxy extends 5mm past the actual wall.
 // Substitute the measured support for only that exact stock host proxy in
 // this one placement. Keep every jamb and every external fixture, including
 // an inventory fixture whose bounds happen to equal the host.
 const exclusions=exclusionsAroundCuts(source,p.shell,outer,0,0,roof).filter(({kind,bounds:b})=>
  !(kind==="fixture"&&close(b.x0,left)&&close(b.x1,right)&&close(b.z0,host.z-.065)&&
    close(b.z1,host.z+.065)&&close(b.y0,0)&&close(b.y1,roof)));
 for(const b of inventory.fixtures)exclusions.push({kind:"fixture",bounds:b});
 for(const row of original)exclusions.push({kind:"fixture",bounds:row.bounds});
 const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,
  supports:[support],anchors:[slot],exclusions,limit:1});
 if(!row||!close(row.bounds.z0,plane)||row.bounds.x0<host.opening.right-EPS||row.bounds.x1>right+EPS)return;
 const [x,y,z]=row.centerM,worldCenter=p.placement.toWorld(x,z,y);
 const worldFront=p.placement.toWorld(x,z+1,y); // direction 0 faces into ROOM/2
 if(![worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))return;
 return {...row,owner,sceneCenterM:row.centerM,worldCenter,worldFront};
}

/** Residence shell emits left/right/lintel boxes immediately before each
 * doorway leaf. Validate the right box's +z face as two correctly oriented
 * triangles covering one full continuous physical rectangle, not a point ray. */
function verifiedRearPartitionFace(
 p:Pick<Packet,"mesh"|"placement">,frame:LocalRenderFrame,doorKey:string,left:number,right:number,z:number,roof:number,
){
 const [leaf]=p.mesh.roomLeaves.filter(v=>v.doorKey===doorKey);
 if(!leaf||leaf.end-leaf.start!==36||!finite(left,right,z,roof)||left>=right||roof<=0)return false;
 return verifiedWallFace(p,frame,leaf.start-48,left,right,z,roof);
}

function verifiedWallFace(p:Pick<Packet,"mesh"|"placement">,frame:LocalRenderFrame,start:number,left:number,right:number,z:number,roof:number){
 const g=p.mesh.geometry;
 if(!Number.isSafeInteger(start)||start<0||start+6>g.indices.length)return false;
 const origin=p.placement.toWorld(0,z,0),front=p.placement.toWorld(0,z+1,0);
 const a=frame.sourceToRender(origin.x,origin.z,origin.y),b=frame.sourceToRender(front.x,front.z,front.y);
 const dx=b.x-a.x,dz=b.z-a.z,mag=Math.hypot(dx,dz);
 if(!(mag>0))return false;
 const local=[[left,0],[right,0],[left,roof],[right,roof]];
 const declared=local.map(([x,y])=>{const q=p.placement.toWorld(x,z,y);return frame.sourceToRender(q.x,q.z,q.y);});
 const corners:number[]=[],ids=new Set<number>(),verts:number[][]=[];
 for(let i=start;i<start+6;i++){
  const id=g.indices[i],j=id*3,x=g.positions[j],y=g.positions[j+1],z=g.positions[j+2];
  const nx=g.normals[j],ny=g.normals[j+1],nz=g.normals[j+2];
  if(!finite(x,y,z,nx,ny,nz)||!close(nx,dx/mag)||!close(ny,0)||!close(nz,dz/mag))return false;
  const k=declared.findIndex(v=>close((x-v.x)*SCALE,0)&&close((y-v.y)*SCALE,0)&&close((z-v.z)*SCALE,0));
  if(k<0)return false;
  ids.add(id);corners.push(k);verts.push([x,y,z]);
 }
 const first=corners.slice(0,3),second=corners.slice(3),shared=first.filter(k=>second.includes(k));
 if(ids.size!==4||new Set(corners).size!==4||new Set(first).size!==3||new Set(second).size!==3||
   shared.length!==2||shared[0]+shared[1]!==3)return false;
 // Check the real winding as well as the emitted normals.
 for(const i of [0,3]){
  const [a,b,c]=verts.slice(i,i+3),uy=b[1]-a[1],vy=c[1]-a[1];
  if((uy*(c[2]-a[2])-(b[2]-a[2])*vy)*dx+((b[0]-a[0])*vy-uy*(c[0]-a[0]))*dz<=0)return false;
 }
 return true;
}

const IRONLEY_RACK_X=1.7725, IRONLEY_RACK_SLOT="rear-partition-kitchen-rack";
export function verifyIronleyCompactHost(p:Pick<Packet,"shell"|"mesh"|"placement">,frame:LocalRenderFrame){
 const programme=p.shell.roomPlan;
 if(programme?.layout!=="ironley-compact"||p.shell.storeys!==1||programme.rooms.length!==3||
    programme.partitions.length!==2||p.mesh.roomLeaves.length!==2)return false;
 const [front,left,rear]=programme.rooms,[nearDoor,host]=programme.partitions;
 const roof=p.shell.clearHeightM,plane=host.z+.06,edge=host.span?.[1],along=host.opening.right;
 const rack=residenceDressingRecipe("kitchen-rack",residenceCondition(IRONLEY_COMPACT_HOME));
 if(edge===undefined||!rear.lateral||!close(host.z,rear.near)||!close(host.z,5.8)||
    !close(edge,rear.lateral[1])||host.rooms[0]!==front.id||host.rooms[1]!==rear.id||
    nearDoor.rooms[0]!==front.id||nearDoor.rooms[1]!==left.id||!close(nearDoor.z,host.z)||
    nearDoor.axis==="x"||host.axis==="x"||!meshContainsLeaf(p,nearDoor.doorKey)||!meshContainsLeaf(p,host.doorKey)||
    IRONLEY_RACK_X-rack.footprintHalfM[0]-along<rack.doorClearanceM-EPS||
    IRONLEY_RACK_X+rack.footprintHalfM[0]>=edge-EXTERIOR_APERTURE_M)return false;
 return verifiedRearPartitionFace(p,frame,host.doorKey,along,edge,plane,roof);
}

function ironleyCompactDressing(input:GenericHomeDressingInput,owner:GenericHomeStamp,outer:Rect,
 measured:Readonly<{rect:Rect;key:string;lift:number}>):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory}=input,programme=p.shell.roomPlan!;
 const [a,b]=programme.partitions,divider=programme.divider!,roof=p.shell.clearHeightM;
 const volume=(r:Rect)=>physicalVolume(r,0,roof);
 // Reuse the stock exterior window, threshold and access strip vetoes.
 const exclusion=exclusionsAroundCuts(source,{...p.shell,roomPlan:undefined},outer,0,0,roof);
 for(const door of [a,b])exclusion.push({kind:"door",bounds:volume([
  door.opening.left,door.z-.63,door.opening.right,door.z+.78])});
 exclusion.push({kind:"fixture",bounds:volume(divider)});
 for(const fixture of inventory!.fixtures)exclusion.push({kind:"fixture",bounds:fixture});
 const room0=programme.rooms[0],room1=programme.rooms[1],room2=programme.rooms[2],front=b.z+.06;
 const authored=[
  {room:room0,oldRoom:room0,zone:"living",kind:"travel-trunk",x:-2.16,z:1.6472,oldKey:"wall-side/-1/0"},
  {room:room0,oldRoom:room1,zone:"wash",kind:"washstand",x:-2.16,z:4.5724,oldKey:"wall-side/-1/0"},
  {room:room1,oldRoom:room2,zone:"larder",kind:"food-hutch",x:-2.16,z:6.9676,oldKey:"wall-side/-1/2"},
  {room:room2,oldRoom:room2,zone:"larder",kind:"kitchen-rack",x:IRONLEY_RACK_X,z:front,oldKey:IRONLEY_RACK_SLOT},
 ] as const;
 const out:GenericHomeDressingReceipt[]=[];
 for(const row of authored){
  const wall=row.kind==="kitchen-rack",part=row.room,tokens={roomKey:part.id,storey:0},
    [x0,x1]=part.lateral!,rect:Rect=[x0,part===room0?0:front,x1,part===room0?b.z-.06:part.far],
    room:DressingRoom={key:part.id,storey:0,condition:residenceCondition(source.interiorId),zones:[row.zone],bounds:volume(rect)};
  const support:DressingSupport=wall?
    {...tokens,key:"native-right-partition/rear-face",kind:"wall",direction:0,plane:front,along0:b.opening.right,along1:x1,y0:0,y1:roof}:
    {...tokens,key:measured.key,kind:"floor",y:0,contact:volume(clip(rect,measured.rect))};
  const slot:DressingSlot={...tokens,key:row.kind==="washstand"?"ironley-compact/washstand":row.oldKey,supportKey:support.key,
    zone:row.zone,allowed:[row.kind],x:row.x,y:wall?1.19:0,z:row.z,direction:wall?0:1};
  const [granted]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,
    supports:[support],anchors:[slot],exclusions:[...exclusion,...out.map(r=>({kind:"fixture" as const,bounds:r.bounds}))],limit:1});
  if(!granted)continue;
  const [x,y,z]=granted.centerM,sceneCenterM=[x,y+(wall?0:measured.lift),z] as const;
  const worldCenter=p.placement.toWorld(x,z,sceneCenterM[1]),worldFront=p.placement.toWorld(x+(wall?0:1),z+(wall?1:0),sceneCenterM[1]);
  // Keep the installed models' historic stable identity while certifying
  // each actual room key against the new, smaller rectangular footprint.
  const id=JSON.stringify(["home-dressing-v1",owner.seed,owner.interiorId,row.oldRoom.id,0,row.oldKey]);
  out.push({...granted,id,owner,sceneCenterM,worldCenter,worldFront});
 }
 return out;
}

/** New explicit rect layouts only. Keep existing serial, exact Ironley and
 * bespoke Millwell/Briar furniture branches completely unchanged. */
function rectangularDressing(input:GenericHomeDressingInput,owner:GenericHomeStamp,
 panels:readonly {rect:Rect;key:string;lift:number}[],program:NonNullable<ReturnType<typeof rectangularCirculationBounds>>,
 base:readonly DressingExclusion[]):readonly GenericHomeDressingReceipt[]{
 const {packet:p,inventory,source}=input,out:GenericHomeDressingReceipt[]=[];
 for(const [i,part] of program.rooms.entries()){
  const rect=part.rect;if(!goodRect(rect))return [];
  if(input.roomKeys&&!input.roomKeys.has(part.id))continue;
  const token={roomKey:part.id,storey:0},purpose=p.shell.roomPlan?.rooms.find(r=>r.id===part.id)?.purpose;
  const zone:DressingSlot["zone"]=purpose==="storage"?"larder":purpose==="tool-storage"?"hearth-side":
    purpose==="sleeping"?"sleeping":purpose==="trade-storage"?"living":purpose==="wash"?"wash":
    purpose==="shared-living"?"living":i===0?"living":i===1?"wash":"larder";
  const allowed:DressingSlot["allowed"]=purpose==="storage"?["food-hutch"]:purpose==="tool-storage"?["hearth-tool-basket"]:
    purpose==="sleeping"?["washstand","travel-trunk"]:purpose==="trade-storage"?["travel-trunk"]:
    purpose==="wash"?["washstand"]:purpose==="shared-living"?["low-stool","travel-trunk"]:i===0?["travel-trunk"]:i===1?["washstand"]:["food-hutch"];
  const room:DressingRoom={key:part.id,storey:0,bounds:physicalVolume(rect,0,p.shell.clearHeightM),zones:[zone],condition:residenceCondition(source.interiorId)};
  const proof=panels.map(s=>({...s,rect:clip(s.rect,rect)})).filter(s=>goodRect(s.rect));
  const supports:DressingSupport[]=proof.map(s=>({...token,key:s.key,kind:"floor",y:0,contact:physicalVolume(s.rect,0,p.shell.clearHeightM)}));
  const slots:DressingSlot[]=[];
  for(const [k,at] of [.58,.76,.39,.23].entries())for(const side of [-1,1] as const){
   const x=side<0?rect[0]+1.04:rect[2]-1.04,z=rect[1]+at*(rect[3]-rect[1]);
   const panel=proof.find(s=>contains(s.rect,[x,z,x,z]));if(!panel)continue;
   slots.push({...token,key:`rect-wall/${side}/${k}`,supportKey:panel.key,x,y:0,z,direction:side<0?1:3,priority:4-k,
     zone,allowed});
  }
  const fixtures:DressingExclusion[]=[...inventory!.fixtures,...out.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
  for(const row of planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors:slots,limit:1,exclusions:[...base,...fixtures]})){
    const lift=proof.find(s=>s.key===row.supportKey)?.lift;if(lift===undefined)continue;
    const [x,y,z]=row.centerM,sceneCenterM=[x,y+lift,z] as const,worldCenter=p.placement.toWorld(x,z,y+lift),
      worldFront=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),y+lift);
    if([worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))out.push({...row,owner,sceneCenterM,worldCenter,worldFront});
  }
 }
 return enrichRectangularDressing(input,owner,panels,program,base,out);
}

type SupplementalSlot=Readonly<{kind:ResidenceDressingKind;zone:DressingSlot["zone"]}>;
/** Append at most two purpose-specific objects to independently streamed
 * rooms, never reroll an existing placement. Use measured floor panels and
 * conservatively reserve the entire door sweep AND an actual walking target
 * beyond its opening; no speculative wall shelves or decorative obstacles. */
function enrichRectangularDressing(input:GenericHomeDressingInput,owner:GenericHomeStamp,
 panels:readonly {rect:Rect;key:string;lift:number}[],program:NonNullable<ReturnType<typeof rectangularCirculationBounds>>,
 base:readonly DressingExclusion[],original:readonly GenericHomeDressingReceipt[]):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory}=input,plan=p.shell.roomPlan,roof=p.shell.clearHeightM;
 if(!plan||!inventory)return original;
 const out=[...original];
 // The original generic planner preserves an entire .68m window-perimeter
 // zone. New low furniture may approach it only when this same native source
 // owns the actual authored thick window band and its measured sill is high
 // enough. Keep conservative full-height exclusions otherwise.
 const windows=source.hasWindowOpenings&&source.authoredWallHeightM?
   residenceWindowPlan(2*source.halfWidthM,2*source.halfDepthM,source.authoredWallHeightM,1,source.openingWidthM,source.openingHeightM):undefined;
 const sill=windows&&buildWindowWallFaces(windows,source.openingWidthM,source.openingHeightM)?
   Math.min(...windows.windows.map(w=>w.bottom))-.10:0;
 const protectedBase=sill>0?base.map(e=>e.kind==="window"?{...e,bounds:{...e.bounds,y0:sill}}:e):base;
 for(const part of program.rooms){
  if(input.roomKeys&&!input.roomKeys.has(part.id))continue;
  const purpose=plan.rooms.find(r=>r.id===part.id)?.purpose,rect=part.rect;
  const existing=out.filter(r=>r.roomKey===part.id);
  if((!existing.length&&!p.retainedDressing)||existing.length>=4)continue;
  const recipes:readonly SupplementalSlot[]=purpose==="shared-living"?[{kind:"trestle-table",zone:"living"},{kind:"carved-chair",zone:"living"}]:
    purpose==="sleeping"?[{kind:"sleeping-pallet",zone:"sleeping"}]:
    purpose==="trade-storage"?[{kind:"food-hutch",zone:"larder"},{kind:"travel-trunk",zone:"living"}]:
    purpose==="storage"?[{kind:"travel-trunk",zone:"living"}]:
    purpose==="tool-storage"?[{kind:"hearth-tool-basket",zone:"hearth-side"}]:[];
  const own={roomKey:part.id,storey:0},proof=panels.map(s=>({...s,rect:clip(s.rect,rect)})).filter(s=>goodRect(s.rect));
  const supports:DressingSupport[]=proof.map(s=>({...own,key:s.key,kind:"floor",y:0,contact:physicalVolume(s.rect,0,roof)}));
  const route: DressingExclusion[]=[];
  const portal=plan.partitions.find(d=>d.rooms[1]===part.id);
  if(portal){
   const mid=(portal.opening.left+portal.opening.right)*.5,first=roomDoorPoint(portal,mid,1.35),inside=contains(rect,[first.x,first.z,first.x,first.z])?first:roomDoorPoint(portal,mid,-1.35);
   const start=roomDoorPoint(portal,mid,0);
   route.push({kind:"passage",bounds:physicalVolume([Math.min(start.x,inside.x)-.39,Math.min(start.z,inside.z)-.39,Math.max(start.x,inside.x)+.39,Math.max(start.z,inside.z)+.39],0,roof)});
  }
  for(const recipe of recipes){
   if(out.filter(r=>r.roomKey===part.id).length>=4||existing.some(r=>r.recipe.key===recipe.kind))continue;
   const room:DressingRoom={key:part.id,storey:0,bounds:physicalVolume(rect,0,roof),zones:[recipe.zone],condition:residenceCondition(source.interiorId)};
   const anchors:DressingSlot[]=[];
   // Deterministic small candidate set ranked by room edges, not random
   // frame-dependent placement. Larger pallets try longitudinal axes first.
   const fractions=[.15,.85,.32,.68,.50];
   for(const [a,fx] of fractions.entries())for(const [b,fz] of fractions.entries()){
    const x=rect[0]+fx*(rect[2]-rect[0]),z=rect[1]+fz*(rect[3]-rect[1]),panel=proof.find(s=>contains(s.rect,[x,z,x,z]));
    if(!panel)continue;
    for(const direction of [0,1] as const)anchors.push({...own,key:"room-set/"+recipe.kind+"/"+a+"/"+b+"/"+direction,supportKey:panel.key,x,y:0,z,direction,priority:100-a*10-b*2-direction,zone:recipe.zone,allowed:[recipe.kind]});
   }
   if(recipe.kind==="carved-chair"){
    const table=out.find(r=>r.roomKey===part.id&&r.recipe.key==="trestle-table");
    if(table){
     const [x,,z]=table.centerM,b=table.bounds,gap=.43;
     const seats=[[x,b.z0-gap,0],[b.x0-gap,z,1],[x,b.z1+gap,2],[b.x1+gap,z,3]] as const;
     for(const [i,[sx,sz,direction]] of seats.entries()){
      const panel=proof.find(s=>contains(s.rect,[sx,sz,sx,sz]));if(!panel)continue;
      anchors.push({...own,key:"room-set/table-seat/"+i,supportKey:panel.key,x:sx,y:0,z:sz,direction,priority:200-i,zone:recipe.zone,allowed:[recipe.kind]});
     }
    }
   }
   // Opposite-wall lengthwise pallet alternatives for short, wide side
   // rooms. Still within the 64-slot planner cap and all real sweep guards.
   if(recipe.kind==="sleeping-pallet")for(const [i,fx] of [.23,.77].entries())for(const [j,fz] of [.17,.83,.27,.73].entries()){
    const x=rect[0]+fx*(rect[2]-rect[0]),z=rect[1]+fz*(rect[3]-rect[1]),panel=proof.find(s=>contains(s.rect,[x,z,x,z]));
    if(panel)anchors.push({...own,key:"room-set/pallet-edge/"+i+"/"+j,supportKey:panel.key,x,y:0,z,direction:1,priority:40-i*4-j,zone:recipe.zone,allowed:[recipe.kind]});
   }
   const fixtures:DressingExclusion[]=[...inventory.fixtures,...out.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
   const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors,limit:1,exclusions:[...protectedBase,...route,...fixtures]});
   if(!row)continue;
   const lift=proof.find(s=>s.key===row.supportKey)?.lift;if(lift===undefined)continue;
   const [x,y,z]=row.centerM,sceneCenterM=[x,y+lift,z] as const,worldCenter=p.placement.toWorld(x,z,y+lift);
   const worldFront=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),y+lift);
   if([worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))out.push({...row,owner,sceneCenterM,worldCenter,worldFront});
  }
 }
 return out;
}


/** Re-certify the exact stock fixture poses against the new physical room
 * bounds and native floor. Rack mounts intentionally fail until an actual
 * equivalent wall face exists. A single lost/invalid receipt vetoes all. */
function retainedRectangularDressing(input:GenericHomeDressingInput,owner:GenericHomeStamp,
 panels:readonly {rect:Rect;key:string;lift:number}[],program:NonNullable<ReturnType<typeof rectangularCirculationBounds>>,
 base:readonly DressingExclusion[],legacy:readonly RetainedResidenceFixture[]):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory}=input,roof=p.shell.clearHeightM,out:GenericHomeDressingReceipt[]=[];
 if(!inventory||legacy.length<2||legacy.length>3||new Set(legacy.map(r=>r.id)).size!==legacy.length)return [];
 for(const old of legacy){
   const v=old.bounds,[x,y,z]=old.centerM,rect:Rect=[v.x0,v.z0,v.x1,v.z1],direction=Math.round(old.yawRad/(Math.PI/2));
   if(!old.id||!old.slotKey||old.recipe.anchor!=="ground-center"||!validVolume(v)||direction<0||direction>3||
      !close(old.yawRad,direction*Math.PI/2)||!close(v.y0,0))return [];
   const part=program.rooms.find(r=>contains(r.rect,rect));if(!part)return [];
   if(p.shell.roomPlan?.partitions.some(d=>!retainedFixtureClearOfDoorSweep(d,v)))return [];
   // Interior swept envelopes are replaced ONLY for retained stock objects by
   // the continuous exact angular proof above. Keep exterior access, wall,
   // aisle, window and fixture guards. Final native body sweep still vetoes.
   const exactBase=base.filter(e=>e.kind!=="door"||e.bounds.z0<0);
   const tokens={roomKey:part.id,storey:0},zone=old.recipe.zones[0];
   const room:DressingRoom={key:part.id,storey:0,bounds:physicalVolume(part.rect,0,roof),zones:[zone],condition:residenceCondition(source.interiorId)};
   const panel=panels.find(s=>contains(s.rect,rect));if(!panel)return [];
   const support:DressingSupport={...tokens,key:panel.key,kind:"floor",y:0,contact:physicalVolume(clip(panel.rect,part.rect),0,roof)};
   const slot:DressingSlot={...tokens,key:old.slotKey,supportKey:support.key,x,y:0,z,direction:direction as 0|1|2|3,zone,allowed:[old.recipe.key]};
   const fixtures:DressingExclusion[]=[...inventory.fixtures,...out.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
   const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports:[support],anchors:[slot],limit:1,exclusions:[...exactBase,...fixtures]});
   if(!row||row.recipe.variantId!==old.recipe.variantId||row.centerM.some((n,i)=>!close(n,old.centerM[i]))||
    !close(row.yawRad,old.yawRad)||Object.keys(v).some(k=>!close(v[k as keyof DressingVolume],row.bounds[k as keyof DressingVolume])))return [];
   const sceneCenterM=[x,y+panel.lift,z] as const,worldCenter=p.placement.toWorld(x,z,y+panel.lift),
    worldFront=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),y+panel.lift);
   if(![worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))return [];
   out.push({...row,id:old.id,owner,sceneCenterM,worldCenter,worldFront});
 }
 const enriched=enrichRectangularDressing(input,owner,panels,program,base,out);
 return input.roomKeys?enriched.filter(r=>input.roomKeys!.has(r.roomKey)):enriched;
}

/** Bounded migration of the existing four Hearthbrook object IDs, keeping
 * original recipes/condition instead of rerolling them when the layout changes.
 * Preserve supported floor poses; attach the rack to an actual new solid
 * partition face, never a guessed corridor wall or door leaf. */
function hearthbrookFurnishedDressing(input:GenericHomeDressingInput,owner:GenericHomeStamp,frame:LocalRenderFrame,
 measured:Readonly<{rect:Rect;key:string;lift:number}>|undefined,
 program:NonNullable<ReturnType<typeof rectangularCirculationBounds>>,base:readonly DressingExclusion[]):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory}=input,plan=p.shell.roomPlan,roof=p.shell.clearHeightM;
 if(!measured||!inventory||owner.tileKey!==HEARTHBROOK_FURNISHED_TILE||plan?.style!=="I"||plan.rooms.length!==3||plan.partitions.length!==2||!plan.partitions.every(d=>d.axis==="x")||
    !close(measured.rect[0],-3.2)||!close(measured.rect[2],3.2)||!close(measured.rect[3],8.7))return [];
 const [common,work,privateRoom]=program.rooms;
 if(!close(work.rect[0],-3.135)||!close(work.rect[2],-.785)||!close(work.rect[1],3.11)||!close(common.rect[3],2.98))return [];
 const wall=plan.solidWalls?.find(w=>close(w[0],-3.2)&&close(w[2],-.72)&&close(w[3],3.105));
 if(!wall)return [];
 const [left,,right,plane]=wall;
 let host=-1;
 for(let i=0;i+6<=p.mesh.geometry.indices.length;i+=6)if(verifiedWallFace(p,frame,i,left,right,plane,roof)){
   if(host!==-1)return [];host=i;
 }
 if(host<0)return [];
 const authored=[
  {part:common,old:common.id,kind:"travel-trunk",zone:"living",x:-2.16,z:1.6472,key:"wall-side/-1/0"},
  {part:work,old:work.id,kind:"washstand",zone:"wash",x:-2.16,z:4.5724,key:"wall-side/-1/0"},
  {part:work,old:privateRoom.id,kind:"food-hutch",zone:"larder",x:-2.16,z:7.42,key:"wall-side/-1/2"},
  {part:work,old:privateRoom.id,kind:"kitchen-rack",zone:"larder",x:-2.00,z:plane,key:"rear-partition-kitchen-rack"},
  {part:privateRoom,old:privateRoom.id,kind:"travel-trunk",zone:"sleeping",x:2.16,z:7.42,key:"seeded-sleeping-trunk"}
 ] as const;
 const out:GenericHomeDressingReceipt[]=[];
 for(const row of authored){
  const mounted=row.kind==="kitchen-rack",part=row.part,tokens={roomKey:part.id,storey:0},
    rect:Rect=mounted?[left,plane,right,part.rect[3]]:part.rect,
    room:DressingRoom={key:part.id,storey:0,condition:residenceCondition(source.interiorId),zones:[row.zone],bounds:physicalVolume(rect,0,roof)};
  const support:DressingSupport=mounted?{...tokens,key:"native-work-front-wall/rear-face",kind:"wall",direction:0,plane,along0:left,along1:right,y0:0,y1:roof}:
    {...tokens,key:measured.key,kind:"floor",y:0,contact:physicalVolume(clip(rect,measured.rect),0,roof)};
  const slot:DressingSlot={...tokens,key:row.key,supportKey:support.key,zone:row.zone,allowed:[row.kind],x:row.x,y:mounted?1.19:0,z:row.z,direction:mounted?0:row.x<0?1:3};
  const exclusions=base.filter(e=>!(mounted&&e.kind==="fixture"&&axisEqual([e.bounds.x0,e.bounds.z0,e.bounds.x1,e.bounds.z1],wall)));
  const extra:DressingExclusion[]=[...inventory.fixtures,...out.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
  const [grant]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports:[support],anchors:[slot],exclusions:[...exclusions,...extra],limit:1});
  if(!grant)return [];
  const [x,y,z]=grant.centerM,sceneCenterM=[x,y+(mounted?0:measured.lift),z] as const,
   worldCenter=p.placement.toWorld(x,z,sceneCenterM[1]),worldFront=p.placement.toWorld(x+(mounted?0:row.x<0?1:-1),z+(mounted?1:0),sceneCenterM[1]);
  if(![worldCenter,worldFront].every(v=>finite(v.x,v.y,v.z)))return [];
  const id=JSON.stringify(["home-dressing-v1",owner.seed,owner.interiorId,row.old,0,row.key]);
  out.push({...grant,id,owner,sceneCenterM,worldCenter,worldFront});
 }
 // This named migration is an atomic five-item proof. Validate every native
 // support and historical receipt before exposing only the requested room.
 const enriched=enrichRectangularDressing(input,owner,[measured],program,base,out);
 return input.roomKeys?enriched.filter(r=>input.roomKeys!.has(r.roomKey)):enriched;
}

/** Adapt generated, noninteractive stock fixtures to the new room ownership.
 * Existing IDs and semantic recipes survive; only their measured support and
 * pose may change. A rack requires a real uninterrupted emitted wall face.
 * This is used only after the older exact-pose migration has declined. */
function relocateRectangularDressing(input:GenericHomeDressingInput,owner:GenericHomeStamp,frame:LocalRenderFrame,
 panels:readonly {rect:Rect;key:string;lift:number}[],program:NonNullable<ReturnType<typeof rectangularCirculationBounds>>,
 base:readonly DressingExclusion[]):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory,relocation}=input,plan=p.shell.roomPlan,roof=p.shell.clearHeightM,out:GenericHomeDressingReceipt[]=[];
 if(!plan||!inventory||!relocation||relocation.length>4||new Set(relocation.map(r=>r.id)).size!==relocation.length)return [];
 const areas=program.rooms.map((r,i)=>({...r,purpose:plan.rooms[i].purpose}));
 const toReceipt=(row:ResidenceDressingPlacement,old:GenericHomeDressingReceipt, lift:number)=>{const [x,y,z]=row.centerM,sceneCenterM=[x,y+lift,z] as const;
   return {...row,id:old.id,slotKey:old.slotKey,owner,sceneCenterM,worldCenter:p.placement.toWorld(x,z,y+lift),worldFront:p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),y+lift)};};
 const extras=():DressingExclusion[]=>[...inventory.fixtures,...out.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
 const priority=(kind:ResidenceDressingKind,purpose:typeof areas[number]["purpose"])=>kind==="travel-trunk"?(purpose==="shared-living"?4:purpose==="sleeping"?3:0):
   kind==="washstand"?(purpose==="wash"?4:purpose==="sleeping"?3:0):purpose==="storage"||purpose==="trade-storage"?4:purpose==="tool-storage"?3:0;
 const roomOrder=(kind:ResidenceDressingKind)=>[...areas].sort((a,b)=>priority(kind,b.purpose)-priority(kind,a.purpose)||Number(out.some(r=>r.roomKey===a.id))-Number(out.some(r=>r.roomKey===b.id)));
 for(const old of relocation){
   if(old.recipe.anchor!=="ground-center"&&old.recipe.key!=="kitchen-rack")return [];
   let grant:GenericHomeDressingReceipt|undefined;
   for(const part of roomOrder(old.recipe.key)){
     const token={roomKey:part.id,storey:0},zone=old.recipe.zones[0],rect=part.rect;
     if(old.recipe.anchor==="ground-center"){
       const room:DressingRoom={key:part.id,storey:0,bounds:physicalVolume(rect,0,roof),zones:[zone],condition:old.recipe.condition};
       const proof=panels.map(s=>({...s,rect:clip(s.rect,rect)})).filter(s=>goodRect(s.rect));
       const supports:DressingSupport[]=proof.map(s=>({...token,key:s.key,kind:"floor",y:0,contact:physicalVolume(s.rect,0,roof)}));
       const slots:DressingSlot[]=[];
       for(const [i,a] of [.24,.76,.40,.60,.50].entries())for(const [j,b] of [.20,.80,.38,.62,.50].entries()){
         const x=rect[0]+a*(rect[2]-rect[0]),z=rect[1]+b*(rect[3]-rect[1]),panel=proof.find(q=>contains(q.rect,[x,z,x,z]));if(!panel)continue;
         for(const direction of [1,3] as const)slots.push({...token,key:`rehome/${i}/${j}/${direction}`,supportKey:panel.key,zone,allowed:[old.recipe.key],x,y:0,z,direction,priority:10-j-i});
       }
       const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors:slots,limit:1,exclusions:[...base,...extras()]});
       if(row){const lift=proof.find(q=>q.key===row.supportKey)?.lift;if(lift!==undefined)grant=toReceipt(row,old,lift);}
     }else{
       const faces:Array<{l:number;r:number;plane:number;host:Rect}>=[];
       for(const wall of plan.solidWalls??[])faces.push({l:wall[0],r:wall[2],plane:wall[3],host:wall});
       for(const d of plan.partitions)if((d.axis??"z")==="z"&&d.span){const host:Rect=[d.span[0],d.z-.06,d.span[1],d.z+.06];faces.push({l:d.span[0],r:d.opening.left,plane:d.z+.06,host},{l:d.opening.right,r:d.span[1],plane:d.z+.06,host});}
       for(const face of faces){
         if(Math.abs(rect[1]-face.plane)>.012||face.r-face.l<old.recipe.sizeM[0]+.10)continue;
         let found=false;for(let i=0;i+6<=p.mesh.geometry.indices.length;i+=6)if(verifiedWallFace(p,frame,i,face.l,face.r,face.plane,roof)){found=true;break;}if(!found)continue;
         const l=Math.max(rect[0],face.l+.015),r=Math.min(rect[2],face.r-.015),half=old.recipe.sizeM[0]/2;if(r-l<2*half+.10)continue;
         const key="rehome-wall/"+face.plane+"/"+face.l,room:DressingRoom={key:part.id,storey:0,bounds:physicalVolume([rect[0],face.plane,rect[2],rect[3]],0,roof),zones:[zone],condition:old.recipe.condition};
         const support:DressingSupport={...token,key,kind:"wall",direction:0,plane:face.plane,along0:l,along1:r,y0:0,y1:roof};
         const slots:DressingSlot[]=[(l+r)/2,l+half+.04,r-half-.04].map((x,i)=>({...token,key:"rehome/rack/"+i,supportKey:key,zone,allowed:[old.recipe.key],x,y:Math.max(1.19,old.recipe.mountHeightM??0),z:face.plane,direction:0,priority:3-i}));
         const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports:[support],anchors:slots,limit:1,
           exclusions:[...base.filter(e=>!(e.kind==="fixture"&&axisEqual([e.bounds.x0,e.bounds.z0,e.bounds.x1,e.bounds.z1],face.host))),...extras()]});
         if(row){grant=toReceipt(row,old,0);break;}
       }
     }
     if(grant)break;
   }
   if(!grant||grant.recipe.variantId!==old.recipe.variantId)return [];
   out.push(grant);
 }
 // Every separate room gets at least one real supported object, even if the
 // old open/serial plan had fewer fixtures. Existing semantics take priority.
 for(const part of areas){if(out.some(q=>q.roomKey===part.id))continue;
   const more=rectangularDressing({...input,roomKeys:new Set([part.id])},owner,panels,program,[...base,...extras()]);if(!more.length)return [];
   out.push(...more);
 }
 return enrichRectangularDressing(input,owner,panels,program,base,out);
}

/** One physical floor's static descriptor migration. Shared art IDs/recipes
 * survive; actual slab rectangles, window/stair/door sweeps, and separately
 * measured local route veto unsafe admission. No upper floor mesh or render
 * objects are emitted by this planner. */
function relocateTwoFloorFixtures(input:GenericHomeDressingInput,owner:GenericHomeStamp,
 panels:readonly {rect:Rect;key:string;lift:number}[],program:NonNullable<ReturnType<typeof rectangularCirculationBounds>>,
 base:readonly DressingExclusion[],level:number):readonly GenericHomeDressingReceipt[]{
 const {packet:p,source,inventory,relocation}=input,plan=level===0?p.shell.roomPlan:p.shell.upperRoomPlan,y=p.shell.floors[level].yM,roof=y+p.shell.clearHeightM,out:GenericHomeDressingReceipt[]=[];
 if(!plan||!inventory||!relocation||relocation.length>5||relocation.some(r=>r.storey!==level||r.recipe.anchor!=="ground-center"))return [];
 const areas=program.rooms.map((r,i)=>({...r,purpose:plan.rooms[i].purpose}));
 const priority=(kind:ResidenceDressingKind,purpose:typeof areas[number]["purpose"])=>kind==="trestle-table"||kind==="carved-chair"||kind==="low-stool"?(purpose==="shared-living"?5:0):
   kind==="sleeping-pallet"?(purpose==="sleeping"?5:0):kind==="washstand"?(purpose==="wash"?5:purpose==="sleeping"?3:0):
   purpose==="storage"||purpose==="trade-storage"||purpose==="tool-storage"?5:purpose==="shared-living"?2:0;
 const place=(part:typeof areas[number],kind:ResidenceDressingKind,old?:GenericHomeDressingReceipt)=>{
   if(out.filter(r=>r.roomKey===part.id).length>=4)return;
   const recipe=old?.recipe??residenceDressingRecipe(kind,residenceCondition(source.interiorId)),rect=part.rect,token={roomKey:part.id,storey:level},zone=recipe.zones[0];
   const room:DressingRoom={key:part.id,storey:level,bounds:physicalVolume(rect,y,roof),zones:[zone],condition:recipe.condition};
   const proof=panels.map(s=>({...s,rect:clip(s.rect,rect)})).filter(s=>goodRect(s.rect));
   const supports:DressingSupport[]=proof.map(s=>({...token,key:s.key,kind:"floor",y,contact:physicalVolume(s.rect,y,roof)}));
   const slots:DressingSlot[]=[];
   for(const [i,a] of [.16,.84,.35,.65,.5].entries())for(const [j,b] of [.17,.83,.35,.65,.5].entries()){
     const x=rect[0]+a*(rect[2]-rect[0]),z=rect[1]+b*(rect[3]-rect[1]),panel=proof.find(q=>contains(q.rect,[x,z,x,z]));if(!panel)continue;
     for(const direction of [0,1] as const)slots.push({...token,key:`two-floor-rehome/${kind}/${i}/${j}/${direction}`,supportKey:panel.key,zone,allowed:[kind],x,y,z,direction,priority:20-i-j});
   }
   const route:DressingExclusion[]=[],door=plan.partitions.find(q=>q.rooms[1]===part.id);
   if(door){const mid=(door.opening.left+door.opening.right)/2;route.push({kind:"passage",bounds:physicalVolume([door.z-1.75,mid-.38,door.z+.39,mid+.38],y,roof)});}
   const extra:DressingExclusion[]=[...inventory.fixtures,...out.map(r=>r.bounds)].map(bounds=>({kind:"fixture",bounds}));
   const [row]=planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors:slots,limit:1,exclusions:[...base,...route,...extra]});if(!row)return;
   const lift=proof.find(q=>q.key===row.supportKey)?.lift;if(lift===undefined||row.recipe.variantId!==recipe.variantId)return;
   const [x,a,z]=row.centerM,sceneCenterM=[x,a+lift,z] as const;
   return {...row,...(old?{id:old.id,slotKey:old.slotKey}:{}),owner,sceneCenterM,worldCenter:p.placement.toWorld(x,z,a+lift),worldFront:p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),a+lift)};
 };
 for(const old of [...relocation].sort((a,b)=>Number(b.recipe.key==="sleeping-pallet")-Number(a.recipe.key==="sleeping-pallet"))){let row:GenericHomeDressingReceipt|undefined;
   const choices=[...areas].sort((a,b)=>priority(old.recipe.key,b.purpose)-priority(old.recipe.key,a.purpose)||Number(out.some(q=>q.roomKey===a.id))-Number(out.some(q=>q.roomKey===b.id)));
   for(const part of choices){if(old.recipe.key==="sleeping-pallet"&&part.purpose!=="sleeping")continue;row=place(part,old.recipe.key,old);if(row)break;}
   if(!row)return [];out.push(row);
 }
 for(const part of areas){if(out.some(q=>q.roomKey===part.id))continue;
   const kinds:ResidenceDressingKind[]=part.purpose==="sleeping"?["sleeping-pallet","travel-trunk"]:part.purpose==="wash"?["washstand","low-stool"]:part.purpose==="tool-storage"?["hearth-tool-basket","travel-trunk"]:part.purpose==="shared-living"?["trestle-table","low-stool"]:["food-hutch","travel-trunk"];
   let row:GenericHomeDressingReceipt|undefined;for(const k of kinds){row=place(part,k);if(row)break;}if(!row)return [];out.push(row);
 }
 return out;
}
