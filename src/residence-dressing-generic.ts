import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "./planet.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {residenceCondition,MILLWELL_PILOT_ID} from "./residence-lived-in-plan.ts";
import type {ResidenceEntryWorldPoint} from "./residence-entry-placement.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {planResidenceThemedDressing,type DressingExclusion,type DressingRoom,type DressingSlot,
 type DressingSupport,type DressingVolume,type ResidenceDressingPlacement} from "./residence-themed-dressing.ts";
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
}>;
export type GenericHomeDressingReceipt=ResidenceDressingPlacement & Readonly<{
 owner:GenericHomeStamp;sceneCenterM:readonly [number,number,number];
 worldCenter:ResidenceEntryWorldPoint;worldFront:ResidenceEntryWorldPoint;
}>;
const EPS=.001,STANDARD_CAP=2,EXTERIOR_APERTURE_M=.68;
const finite=(...n:number[])=>n.every(Number.isFinite);
const close=(a:number,b:number)=>finite(a,b)&&Math.abs(a-b)<EPS;
const goodRect=([x,z,X,Z]:Rect)=>finite(x,z,X,Z)&&X-x>EPS&&Z-z>EPS;
const validVolume=(p:DressingVolume)=>goodRect([p.x0,p.z0,p.x1,p.z1])&&finite(p.y0,p.y1)&&p.y1>p.y0;
const equal=(a:GenericHomeStamp,b:GenericHomeStamp)=>
 a.tileKey===b.tileKey&&a.serial===b.serial&&a.seed===b.seed&&a.interiorId===b.interiorId;
const validStamp=(x:GenericHomeStamp)=>Number.isSafeInteger(x.serial)&&x.serial>0&&!!x.tileKey&&!!x.seed&&!!x.interiorId;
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
export function planGenericHomeDressing(input:GenericHomeDressingInput):readonly GenericHomeDressingReceipt[]{
 const {tile,packet:p,source,installed,opened,inventory,access}=input;
 if(!opened||!installed||!inventory||inventory.complete!==true||!access||access.ok!==true||access.scope!=="camera-only"||
   !validStamp(installed)||!validStamp(opened)||!equal(installed,opened)||!equal(installed,inventory.stamp)||
   installed.tileKey!==tile.key||p.tileKey!==tile.key||source.interiorId!==installed.interiorId||source.interiorId===MILLWELL_PILOT_ID||
   !source.ownerId||access.actor!==source.ownerId||!access.home||!source.interiorId.endsWith("/"+access.home)||
   !source.interiorId.startsWith(installed.seed+"/")||access.portal!==access.home+"/ENTRANCE"||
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
 if(r-l<4.3||f-n<4.5||!close(l,-r)||!close(n,0)||!close(shell.floors[0].yM,0))return [];
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),owner={...installed};
 const stage:Array<{rect:Rect;key:string;lift:number}>[]=[];
 let supportIndex=0;
 for(const [i,floor] of shell.floors.entries()){
  if(floor.level!==i||!finite(floor.yM)||!floor.panels.length||floor.panels.length>4||
    i>0&&(!floor.stairOpening||!goodRect(floor.stairOpening)||!close(floor.yM-shell.floors[i-1].yM,shell.clearHeightM+shell.slabThicknessM)))return [];
  const indexed:Array<{rect:Rect;key:string;lift:number}>=[];
  for(const [k,panel] of floor.panels.entries()){
   if(!goodRect(panel)||!contains(outer,panel))return [];
   const support=p.mesh.supports[supportIndex];
   if(!support||support[0]!==supportIndex*36||support[1]!==support[0]+6)return [];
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
   if(!support||support[0]!==supportIndex*36||support[1]!==support[0]+6)return [];
   supportIndex++;
  }
 }
 const topLevel=shell.floors.at(-1)!.yM;
 if(p.mesh.supports.length!==supportIndex||!close(shell.ceiling.yM,topLevel+shell.clearHeightM)||shell.ceiling.panels.length!==1||
   !contains(shell.ceiling.panels[0],outer)||
   measureQuad(p,frame,shell.ceiling.panels[0],shell.ceiling.yM,supportIndex*36+6,-1,EPS)===undefined)return [];
 const programme=shell.roomPlan;
 if(programme){
  if(shell.storeys!==1||programme.rooms.length<2||programme.rooms.length>3||programme.partitions.length!==programme.rooms.length-1||
    !close(programme.rooms[0].near,n)||!close(programme.rooms.at(-1)!.far,f)||
    programme.rooms.some((room,i)=>!room.id.startsWith(source.interiorId+"/")||!finite(room.near,room.far)||room.far-room.near<2.1||
      i>0&&!close(programme.rooms[i-1].far,room.near))||
    programme.partitions.some((p,i)=>p.floor!==0||!close(p.z,programme.rooms[i].far)||p.rooms[0]!==programme.rooms[i].id||
      p.rooms[1]!==programme.rooms[i+1].id||!finite(p.opening.left,p.opening.right,p.opening.height)||
      p.opening.left>=0||p.opening.right<=0||p.opening.height>=shell.clearHeightM||
      !meshContainsLeaf(input.packet,p.doorKey)))return [];
 }
 // The back-room hutch is only eligible in a proven authored three-room ground shell.
 const rearLarder=programme?.rooms.length===3, cap=rearLarder?3:STANDARD_CAP;
 const out:GenericHomeDressingReceipt[]=[];
 for(const floor of shell.floors){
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
 return out;
}
const axisEqual=(a:Rect,b:Rect)=>!!b&&a.every((v,i)=>close(v,b[i]));
function meshContainsLeaf(p:Packet,key:string){
 const matches=p.mesh.roomLeaves.filter(x=>x.doorKey===key);
 return matches.length===1&&Number.isInteger(matches[0].start)&&matches[0].start>=0&&
  matches[0].end-matches[0].start===36&&matches[0].end<=p.mesh.geometry.indices.length;
}
