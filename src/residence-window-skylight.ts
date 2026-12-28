import type * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {residenceDressingRooms,type ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import {buildWindowWallFaces,residenceWindowPlan,stockUpperLeftResidenceWindowPlan,type ResidenceWindow} from "./residence-window-plan.ts";
import {planNativeChateau,nativeChateauSource,chateauRuntimeShell} from "./chateau-native-plan.ts";
import {planNativeKeepInterior,nativeKeepInteriorSource} from "./keep-native-plan.ts";
import {buildResidenceEntryPlan} from "./residence-entry-plan.ts";
import {planResidencePrewarmShell} from "./residence-tile-shell.ts";
import {featuresFor,type Tile} from "./world.ts";
import type {ThemedWorldSource,ThemedWorldProp} from "./themed-world-scene.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type V=readonly [number,number,number];type A=readonly [number,number,number,number];
/** CPU-only native aperture dimensions; never add shader uniforms or draws. */
export type WindowDirectAperture=Readonly<{id:string;side:ResidenceWindow["side"];inner:V;width:number;height:number;thickness:number}>;
type NativeSkyPane=Readonly<{id:string;side:ResidenceWindow["side"];center:V;area:number;width:number;height:number;thickness:number}>;
export type ResidenceWindowSky=Readonly<{owner:string;room:string;origin:V;across:V;inward:V;half:V;panes:readonly A[];ids:readonly string[];gain:V;
 apertures?:readonly WindowDirectAperture[];apertureAuthority?:Readonly<{tileKey:string;serial:number}>}>;
const ZERO:V=[0,0,0],NONE:A=[0,0,0,0];
export const WINDOW_SKY_MAX_APERTURES=2;
/** Same exact native wall bands and pane dimensions as geometry.ts.
 * Other aperture families need their own receipt, not a guessed opening. */
export function nativeWindowSkyPanes(source:ResidenceInteriorSource,room:ResidenceDressingStreamRoom,roof:number,floorY:number){
 if(!source.closedLeafDetailRange||![30,36].includes(source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0])||source.keepInteriorPilot||source.chateauInteriorPilot||source.farmsteadInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot||!room.key.startsWith(source.interiorId+"/FLOOR/"+room.storey+"/"))return [];
 const {halfWidthM:w,halfDepthM:d,authoredWallHeightM:h,authoredStoreys:levels,openingWidthM:door,openingHeightM:doorH}=source;
 if(h===undefined||levels===undefined)return [];
 const plan=source.hasWindowOpenings&&levels===1?residenceWindowPlan(w*2,d*2,h,levels,door,doorH):source.hasUpperLeftWindowOpenings?stockUpperLeftResidenceWindowPlan(w*2,d*2,h,door,doorH):undefined;
 if(!plan||!buildWindowWallFaces(plan,door,doorH))return [];
 const [l,n,r,f]=room.rect,t=plan.thickness,dy=source.centreY-floorY;
 const out:NativeSkyPane[]=[];
 for(const p of plan.windows){
  const a=(p.left+p.right)*.5,y0=p.bottom+dy,y1=p.top+dy;
  if(y0<room.floorYM+.02||y1>roof-.02)continue;
  const x=p.side===0?a:p.side===1?w-t:p.side===2?-a:-w+t,z=p.side===0?t:p.side===1?d+a:p.side===2?2*d-t:d-a;
  const half=(p.right-p.left)/2,sideFace=p.side%2===1;
  const face=p.side===0?n:p.side===1?r:p.side===2?f:l,actual=sideFace?x:z;
  if(Math.abs(face-actual)>.035&&!(p.side===0&&Math.abs(n)<.035))continue;
  if(sideFace?(z-half<n+.015||z+half>f-.015):(x-half<l+.015||x+half>r-.015))continue;
  const area=(p.right-p.left-.09)*(p.top-p.bottom-.09);if(!(area>.08))continue;
  out.push({id:p.id,side:p.side,center:[x,(y0+y1)/2,z],area,width:p.right-p.left,height:y1-y0,thickness:t});
 }
 const cx=(l+r)*.5,cz=(n+f)*.5;
 out.sort((a,b)=>Math.hypot(a.center[0]-cx,a.center[2]-cz)-Math.hypot(b.center[0]-cx,b.center[2]-cz)||a.id.localeCompare(b.id));
 const first=out[0],second=first&&(out.find(p=>p.side!==first.side)??out[1]);return first?(second?[first,second]:[first]):[];
}
/** Current installed exterior proof supplied by the same draw/tile owner
 * gate as ordinary homes. Only the actual 4/5-storey rear chambers fit the
 * existing room extent; the gallery and other native families stay unchanged. */
/** Native glass upload has one world-layer render component. Use effective
 * GraphNode.enabled (includes hierarchy), not visibleThisFrame: a pane behind
 * the current camera still contributes diffuse daylight. No allocation. */
type InstalledGlass=Readonly<{enabled:boolean;render?:Readonly<{enabled:boolean;meshInstances:readonly {visible:boolean;node?:unknown;material?:unknown;mesh?:Readonly<{primitive:readonly {count:number}[]}>|null}[]}>}>;
export function chateauInstalledGlassVisible(entity:InstalledGlass|undefined,material:unknown):boolean{
 if(!entity?.enabled||!entity.render?.enabled||!material)return false;
 const instances=entity.render.meshInstances;
 for(let i=0;i<instances.length;i++){
  const m=instances[i];
  if(m.visible&&m.node===entity&&m.material===material&&(m.mesh?.primitive[0]?.count??0)>0)return true;
 }
 return false;
}
export type ChateauSkyOwner=Readonly<{seed:string;tile:Tile;serial:number;drawSerial:number;glassVisible:boolean}>;
export function nativeChateauSkyPanes(draw:Readonly<{plan:Packet["shell"];floorYM:number}>,source:ResidenceInteriorSource,room:ResidenceDressingStreamRoom,roof:number,proof:ChateauSkyOwner|undefined){
 if(!proof||!proof.glassVisible||!Number.isSafeInteger(proof.serial)||proof.serial<1||proof.serial!==proof.drawSerial||
  !source.chateauInteriorPilot||!source.hasWindowOpenings||!source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30||
  !draw.plan.fortificationRoomPlans||draw.plan.storeys!==source.authoredStoreys||![4,5].includes(draw.plan.storeys)||
  ![0,1].some(i=>room.key===source.interiorId+"/FLOOR/"+room.storey+"/CHAMBER/"+i))return [];
 const f=featuresFor(proof.tile).find(q=>q.code===source.interiorId),plan=f&&planNativeChateau(proof.seed,proof.tile,f),canonical=plan&&f&&nativeChateauSource(plan,f);
 if(!plan||!canonical||Object.entries(canonical).some(([k,v])=>source[k as keyof ResidenceInteriorSource]!==v)||plan.storeys!==draw.plan.storeys)return [];
 // Match the actually installed room and slabs, including the projected
 // exterior-door shift, not an unshifted facade/world bounding box.
 const shell=chateauRuntimeShell(plan,draw.plan.portalKey),expected=residenceDressingRooms({shell},source.interiorId).find(q=>q.key===room.key);
 if(!expected||expected.storey!==room.storey||expected.floorYM!==room.floorYM||expected.rect.some((v,i)=>v!==room.rect[i])||
  roof!==(shell.floors[room.storey+1]?.yM!==undefined?shell.floors[room.storey+1].yM-shell.slabThicknessM:shell.ceiling.yM))return [];
 const [l,n,r,b]=room.rect,dy=source.centreY-draw.floorYM,t=plan.wallThicknessM,out:NativeSkyPane[]=[];
 // Glass boxes and windows have the same ordered native producer. Admit
 // only panes entirely within this room's rear or exterior side wall.
 if(plan.glass.length!==plan.windows.length)return [];
 for(const [i,p] of plan.windows.entries()){
  if(p.level!==room.storey||p.side===0)continue;
  const g=plan.glass[i],x0=g[0]-plan.doorX,x1=g[3]-plan.doorX,z0=g[2],z1=g[5],y0=g[1]+dy,y1=g[4]+dy;
  if(y0<room.floorYM+.02||y1>roof-.02)continue;
  const x=(x0+x1)/2,z=(z0+z1)/2,side=p.side===1||p.side===3,face=p.side===1?r:p.side===3?l:b;
  const outer=side?x:z,delta=p.side===3?face-outer:outer-face;
  if(Math.abs(delta-(t*.5-.009))>.002)continue;
  if(side?(z0<n+.015||z1>b-.015):(x0<l+.015||x1>r-.015))continue;
  const area=((side?z1-z0:x1-x0)-.09)*(y1-y0-.09);
  if(area<=.08)continue;
  out.push({id:source.interiorId+"/FLOOR/"+p.level+"/PANE/"+i,side:p.side as ResidenceWindow["side"],center:[side?face:x,(y0+y1)/2,side?z:face],area,width:side?z1-z0:x1-x0,height:y1-y0,thickness:t});
 }
 return out.sort((a,b)=>a.side-b.side||a.id.localeCompare(b.id)).slice(0,WINDOW_SKY_MAX_APERTURES);
}
/** Generic native keep: real rear/side glazing only. Front turrets and the
 * inter-storey stair apertures are not certified direct-sun paths. This uses
 * the existing bounded diffuse shader, never a new caster or render pass. */
export function nativeKeepSkyPanes(draw:Readonly<{plan:Packet["shell"];placement:Packet["placement"];floorYM:number}>,source:ResidenceInteriorSource,room:ResidenceDressingStreamRoom,roof:number,proof:ChateauSkyOwner|undefined):readonly NativeSkyPane[]{
 const range=source.closedLeafDetailRange;
 if(!proof?.glassVisible||!Number.isSafeInteger(proof.serial)||proof.serial<1||proof.serial!==proof.drawSerial||
  !source.keepInteriorPilot||source.ownerId||source.chateauInteriorPilot||!source.hasWindowOpenings||!range||
  !range.every(Number.isSafeInteger)||range[0]<0||range[1]-range[0]!==30||proof.tile.size!==2||
  draw.plan.storeys!==3||!Number.isSafeInteger(room.storey)||room.storey<0||room.storey>=3||
  room.key!==source.interiorId+"/FLOOR/"+room.storey+"/OPEN-HALL")return [];
 const f=featuresFor(proof.tile).find(q=>q.code===source.interiorId),plan=f&&planNativeKeepInterior(proof.seed,proof.tile,f),canonical=plan&&f&&nativeKeepInteriorSource(plan,f);
 if(!plan?.projected||!canonical||Object.entries(canonical).some(([k,v])=>source[k as keyof ResidenceInteriorSource]!==v))return [];
 const entry=buildResidenceEntryPlan(proof.seed,source),shell=entry&&planResidencePrewarmShell(proof.tile,proof.seed,source,entry);
 if(!shell||draw.plan.portalKey!==shell.portalKey||draw.placement.portalKey!==shell.portalKey||
  draw.plan.slabThicknessM!==shell.slabThicknessM||draw.plan.ceiling.yM!==shell.ceiling.yM||draw.plan.floors.length!==shell.floors.length||
  draw.plan.floors.some((v,i)=>v.level!==shell.floors[i].level||v.yM!==shell.floors[i].yM||JSON.stringify(v.panels)!==JSON.stringify(shell.floors[i].panels)))return [];
 const expected=residenceDressingRooms({shell},source.interiorId).find(q=>q.key===room.key);
 if(!expected||expected.storey!==room.storey||expected.floorYM!==room.floorYM||expected.rect.some((v,i)=>v!==room.rect[i])||
  roof!==(shell.floors[room.storey+1]?.yM!==undefined?shell.floors[room.storey+1].yM-shell.slabThicknessM:shell.ceiling.yM))return [];
 const [l,n,r,b]=room.rect,dy=source.centreY-draw.floorYM,t=plan.wallThicknessM,out:NativeSkyPane[]=[];
 if(!Number.isFinite(dy)||plan.glass.length!==plan.windows.length)return [];
 for(const [i,p] of plan.windows.entries()){
  if(p.storey!==room.storey||p.side===0)continue;
  const g=plan.glass[i];
  // Conservative: never use glazing whose pane intersects an opaque turret,
  // or lies outside the actual retained hall. Verify world -> current draw
  // placement rather than assuming the projected door is centered.
  if(plan.turrets.some(q=>g[3]>q[0]&&g[0]<q[3]&&g[4]>q[1]&&g[1]<q[4]&&g[5]>q[2]&&g[2]<q[5]))continue;
  const corners=[g[0],g[3]].flatMap(x=>[g[2],g[5]].flatMap(z=>[g[1],g[4]].map(y=>{
   const local=draw.placement.fromWorld(plan.toWorld(x,z,y));
   if(Math.abs(local.acrossM-(x-plan.projected!.across))>.002||Math.abs(local.inwardM-z)>.002||Math.abs(local.aboveFloorM-(y+dy))>.002)return undefined;
   return local;
  })));
  if(corners.some(q=>!q))continue;
  const x0=Math.min(...corners.map(q=>q!.acrossM)),x1=Math.max(...corners.map(q=>q!.acrossM)),
   z0=Math.min(...corners.map(q=>q!.inwardM)),z1=Math.max(...corners.map(q=>q!.inwardM)),
   y0=Math.min(...corners.map(q=>q!.aboveFloorM)),y1=Math.max(...corners.map(q=>q!.aboveFloorM));
  if(![x0,x1,z0,z1,y0,y1].every(Number.isFinite)||y0<room.floorYM+.02||y1>roof-.02)continue;
  const x=(x0+x1)/2,z=(z0+z1)/2,side=p.side===1||p.side===3,face=p.side===1?r:p.side===3?l:b;
  // Native keep box producer insets glass by t/2 from the outside edge,
  // then extends .018m inward; actual center is t/2-.009 outside the face.
  const outer=side?x:z,delta=p.side===3?face-outer:outer-face;
  if(Math.abs(delta-(t*.5-.009))>.002)continue;
  if(side?(z0<Math.max(n,3.2)+.015||z1>b-.015):(x0<l+.015||x1>r-.015))continue;
  const width=side?z1-z0:x1-x0,height=y1-y0,area=(width-.09)*(height-.09);if(area<=.08)continue;
  out.push({id:source.interiorId+"/FLOOR/"+p.storey+"/PANE/"+i,side:p.side as ResidenceWindow["side"],center:[side?face:x,(y0+y1)/2,side?z:face],area,width,height,thickness:t});
 }
 const cx=(l+r)/2,cz=(n+b)/2;
 out.sort((a,b)=>Math.hypot(a.center[0]-cx,a.center[2]-cz)-Math.hypot(b.center[0]-cx,b.center[2]-cz)||a.id.localeCompare(b.id));
 const first=out[0],second=first&&(out.find(p=>p.side!==first.side)??out[1]);return first?(second?[first,second]:[first]):[];
}
export function residenceWindowSky(draw:Readonly<{plan:Packet["shell"];placement:Packet["placement"];floorYM:number}>,source:ResidenceInteriorSource,roomKey:string|undefined,frame:LocalRenderFrame,daylight:number,sky:V,active:boolean,chateau?:ChateauSkyOwner):ResidenceWindowSky|undefined{
 if(!active||!roomKey||!Number.isFinite(daylight)||daylight<=0||sky.some(v=>!Number.isFinite(v)||v<0||v>1))return;
 const room=residenceDressingRooms({shell:draw.plan},source.interiorId).find(r=>r.key===roomKey);if(!room)return;
 const [l,n,r,f]=room.rect,upper=draw.plan.floors[room.storey+1],roof=upper?upper.yM-draw.plan.slabThicknessM:draw.plan.ceiling.yM;
 const panes=source.keepInteriorPilot?nativeKeepSkyPanes(draw,source,room,roof,chateau):source.chateauInteriorPilot?nativeChateauSkyPanes(draw,source,room,roof,chateau):nativeWindowSkyPanes(source,room,roof,draw.floorYM);if(!panes.length)return;
 const a=(l+r)/2,b=(n+f)/2,y=(roof+room.floorYM)/2,project=(x:number,z:number,h:number)=>{const q=draw.placement.toWorld(x,z,h);return frame.sourceToRender(q.x,q.z,q.y);};
 const o=project(a,b,y),X=project(a+1,b,y),Z=project(a,b+1,y),ax=X.x-o.x,az=X.z-o.z,bx=Z.x-o.x,bz=Z.z-o.z,d=ax*bz-az*bx;
 const half:V=[(r-l)/2,(roof-room.floorYM)/2,(f-n)/2];if(!Number.isFinite(d)||Math.abs(d)<1e-12||half.some((v,i)=>!Number.isFinite(v)||v<=0||v>(source.keepInteriorPilot?[7.051,1.57,6.276][i]:5)))return;
 const k=.48*Math.min(1,daylight); // Bounded diffuse sky proxy; never a direct beam.
 // Explicit installed native draw stamp is necessary for CPU direct admission;
 // diffuse-only callers without it retain exactly their prior shader values.
 // Ordinary source admission permits up to 3cm real entrance offset.
 // Preserve diffuse positions but use the exact translated physical pane
 // for a direct ray; château panes already include their native door shift.
 const centre=draw.placement.fromWorld({x:source.centreX,z:source.centreZ,y:source.centreY});
 const shiftX=source.chateauInteriorPilot?0:centre.acrossM,shiftZ=source.chateauInteriorPilot?0:centre.inwardM-source.halfDepthM;
 const authority=!source.keepInteriorPilot&&Number.isFinite(shiftX+shiftZ)&&Math.abs(shiftX)<=.031&&Math.abs(shiftZ)<=.031&&chateau&&chateau.glassVisible&&chateau.serial===chateau.drawSerial&&Number.isSafeInteger(chateau.serial)&&chateau.serial>0&&source.interiorId.startsWith(chateau.seed+"/")&&chateau.tile.key.startsWith(chateau.seed+"/PLANET/")&&chateau.tile.size===2?
  {tileKey:chateau.tile.key,serial:chateau.serial}:undefined;
 return {owner:source.interiorId,room:room.key,origin:[o.x,o.y,o.z],across:[bz/d,0,-bx/d],inward:[-az/d,0,ax/d],half,
  panes:panes.map(p=>[p.center[0]-a,p.center[1]-y,p.center[2]-b,p.area]),ids:panes.map(p=>p.id),gain:[sky[0]*k,sky[1]*k,sky[2]*k],
  ...(authority?{apertureAuthority:authority,apertures:panes.map(p=>({id:p.id,side:p.side,inner:[p.center[0]-a+shiftX,p.center[1]-y,p.center[2]-b+shiftZ] as V,width:p.width,height:p.height,thickness:p.thickness}))}:{})};
}
const smooth=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
export function windowSkyWeight(b:ResidenceWindowSky,p:V,shell=false){
 const q=p.map((v,i)=>v-b.origin[i]),dot=(v:V)=>v.reduce((s,x,i)=>s+x*q[i],0),local:V=[dot(b.across),q[1]*M,dot(b.inward)],edge=Math.min(...local.map((v,i)=>b.half[i]-Math.abs(v)));
 const inside=shell?Number(edge>=-.018):smooth(edge/.14);return inside*Math.min(.65,b.panes.reduce((sum,p)=>sum+p[3]/(p[3]+.22*((local[0]-p[0])**2+(local[1]-p[1])**2+(local[2]-p[2])**2)+.01),0));
}
export function windowSkyBatch(rows:readonly {row:ThemedWorldProp;point:V}[],owned:ReadonlySet<ThemedWorldProp>,b:ResidenceWindowSky){return rows.length>0&&rows.every(({row})=>row.art.family==="residence"&&owned.has(row))&&rows.some(({point})=>windowSkyWeight(b,point)>0);}
export function windowSkySource(source:ThemedWorldSource|undefined,current:ThemedWorldSource|undefined,b:ResidenceWindowSky|undefined){return !!(source&&source===current&&b&&source.id==="residence/"+b.owner&&source.residenceLightRoom===b.room&&Number.isSafeInteger(source.serial)&&source.serial>0);}
export function residenceWindowSkyShader(w:boolean,shell:boolean){
 const u=w?"uniform.":"",v=w?"vec3f":"vec3",d=w?"let":"float",vd=w?"let":"vec3";
 const declarations=["homeSkyOrigin","homeSkyAcross","homeSkyInward","homeSkyHalf","homeSkyGain"].map(n=>w?`uniform ${n}: vec3f;`:`uniform vec3 ${n};`).concat(["homeSkyPane0","homeSkyPane1"].map(n=>w?`uniform ${n}: vec4f;`:`uniform vec4 ${n};`)).join("\n");
 const body=`${vd} skyQ=vPositionW-${u}homeSkyOrigin;
 ${vd} skyLocal=${v}(dot(skyQ,${u}homeSkyAcross),skyQ.y*${M.toFixed(6)},dot(skyQ,${u}homeSkyInward));
 ${vd} skyEdge=${u}homeSkyHalf-abs(skyLocal);
 ${d} skyInside=${shell?`step(-.018,min(skyEdge.x,min(skyEdge.y,skyEdge.z)))*step(0.0,dot(dVertexNormalW,-skyQ))`:`smoothstep(0.0,.14,min(skyEdge.x,min(skyEdge.y,skyEdge.z)))`};
 ${vd} skyD0=skyLocal-${u}homeSkyPane0.xyz;
 ${vd} skyD1=skyLocal-${u}homeSkyPane1.xyz;
 ${d} skyWeight=min(.65,${u}homeSkyPane0.w/(${u}homeSkyPane0.w+.22*dot(skyD0,skyD0)+.01)+${u}homeSkyPane1.w/(${u}homeSkyPane1.w+.22*dot(skyD1,skyD1)+.01));
 dEmission+=dAlbedo*${u}homeSkyGain*skyInside*skyWeight;`;
 return {declarations,body};
}
export function applyResidenceWindowSky(material:pc.StandardMaterial,b:ResidenceWindowSky|undefined){
 for(const [name,value] of [["Origin",b?.origin??ZERO],["Across",b?.across??ZERO],["Inward",b?.inward??ZERO],["Half",b?.half??ZERO],["Gain",b?.gain??ZERO],["Pane0",b?.panes[0]??NONE],["Pane1",b?.panes[1]??NONE]] as const)material.setParameter("homeSky"+name,[...value]);
}
