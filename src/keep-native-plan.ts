import {stockKeepFrontProjection,type KeepFrontFeature} from "./keep-front-portal.ts";
import {certifiedChateauOwner} from "./chateau-native-plan.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import {residenceWallBands,type WallRect} from "./residence-window-plan.ts";
import type {ResidenceFloorSection,ResidenceStairFlight,planResidenceShell} from "./residence-shell.ts";
import type {featuresFor,Tile} from "./world.ts";
import {residenceFootSupport} from "./residence-foot-support.ts";
type MorphologyFeature=ReturnType<typeof featuresFor>[number];
import {buildResidenceShellMesh} from "./residence-shell-mesh.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import type {Geometry} from "./geometry-core.ts";
export const KEEP_PILOT=Object.freeze({seed:"ADVISOR-0126-ALDERWICK",id:"ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/PLOT/KEEP",tile:"ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1488663/723727/PATCH"});
const THICK=.45, HEIGHT=10, MAX_STOREYS=5, WIDTH=1.2, START=3.85, TREAD=.25, SLAB=.20;
type Rect=readonly [number,number,number,number];
export type KeepBox=readonly [left:number,bottom:number,near:number,right:number,top:number,far:number];
type Shell=NonNullable<ReturnType<typeof planResidenceShell>>;
function panels(w:number,d:number,hole?:Rect):readonly Rect[]{if(!hole)return [[-w,0,w,d]];const [l,n,r,f]=hole;return [[-w,0,w,n],[-w,f,w,d],[-w,n,l,f],[r,n,w,f]];}
/** The existing special profiles retain their exact prior source rules. */
export function genericKeepDoorProjection(seed:string,f:KeepFrontFeature){
 if(f.code===KEEP_PILOT.id||certifiedChateauOwner(f.code))return;
 return stockKeepFrontProjection(seed,f);
}
/** Native stock keep or the measured legacy owner, never a new settlement or proxy.
 * This produces native candidate geometry specifications, not an installed portal. */
export function planNativeKeepInterior(seed:string,tile:Pick<Tile,"key"|"size">,feature:MorphologyFeature,storeys=3){
 const legacy=seed===KEEP_PILOT.seed&&tile.key===KEEP_PILOT.tile&&feature.code===KEEP_PILOT.id;
 const projected=legacy?undefined:genericKeepDoorProjection(seed,feature);
 if(!legacy&&!projected||tile.size!==2||!tile.key.startsWith(seed+"/PLANET/")||feature.kind!=="keep"||feature.fpsSupplement||
    !Number.isSafeInteger(storeys)||storeys<2||storeys>MAX_STOREYS||feature.widthM!==15||feature.depthM!==13||
    ![feature.x,feature.z,feature.y,feature.yawRad,feature.entranceX,feature.entranceZ].every(Number.isFinite))return;
 const u=sourceUnitsPerMetreAt(feature.z),s=Math.sin(feature.yawRad!),c=Math.cos(feature.yawRad!), ex=wrapSourceX(feature.entranceX!-feature.x)/u.x,ez=(feature.entranceZ!-feature.z)/u.z;
 if(legacy&&(Math.abs(ex*c-ez*s)>.025||Math.abs(ex*s+ez*c-6.5)>.025)||!legacy&&storeys!==3)return;
 const w=7.5-THICK,d=13-THICK,h=HEIGHT/storeys;if(h-SLAB<1.95)return;
 // Keep the existing solid corner turrets; move stairs behind their rear face.
 // Alternating sides leave the next lower stair-hole clear and preserve travel.
 const stairs:ResidenceStairFlight[]=[],floors:ResidenceFloorSection[]=[],start=projected?4.30:START;
 for(let level=0;level<storeys-1;level++){
  const risers=Math.ceil(h/.19),rise=h/risers,run=(risers-1)*TREAD,end=start+run,x=(level%2? -1:1)*(w-.35-WIDTH/2),opening:Rect=[x-WIDTH/2,start,x+WIDTH/2,end];
  if(end+1.15>d)return;
  stairs.push({fromLevel:level,toLevel:level+1,opening,startZM:start,endZM:end,clearWidthM:WIDTH,riseM:rise,treadM:TREAD,steps:Array.from({length:risers-1},(_,i)=>({yM:level*h+(i+1)*rise,tread:[opening[0],start+i*TREAD,opening[2],start+(i+1)*TREAD] as Rect}))});
 }
 for(let level=0;level<storeys;level++){const opening=stairs[level-1]?.opening;floors.push({level,yM:level*h,panels:panels(w,d,opening),...(opening?{stairOpening:opening}:{})});}
 const walls:KeepBox[]=[],glass:KeepBox[]=[],windows:{side:number;storey:number;rect:WallRect}[]=[];
 const doorCentre=projected?.across??ex*c-ez*s;
 const door={left:doorCentre-.87,right:doorCentre+.87,bottom:-.1,top:2.35};
 // The wall bands and opening list are a single geometric source. The exact
 // front door and opaque turrets retain their original world envelope.
 for(const side of [0,1,2,3]){
  const frontBack=side%2===0,span=frontBack?7.5:6.5-THICK,openings:WallRect[]=[];
  for(let level=0;level<storeys;level++)for(const center of (frontBack?[-2.5,2.5]:[-2.5,1.8])){
    const bottom=level*h+.95,top=bottom+Math.min(1.35,h-.95-.32),r={left:center-.52,right:center+.52,bottom,top};
    if(top<=bottom||top>=level*h+h-.21)return;
    if(projected&&side===0&&level===0&&r.left<door.right+.04&&r.right>door.left-.04)continue;
    openings.push(r);windows.push({side,storey:level,rect:r});
  }
  const left=side===0?-4.3:side===3?-3.3:-span,right=side===0?4.3:side===1?3.3:span;
  const bands=residenceWallBands({left,right,bottom:-.1,top:HEIGHT},side===0?[...openings,door]:openings);if(!bands)return;
  // local z=0 starts on true front wall; inward +z.
  const box=(r:WallRect,glazing=false):KeepBox=>{
    const t=glazing?.018:THICK, inset=glazing?THICK*.5:0;
    if(side===0)return [r.left,r.bottom,inset,r.right,r.top,inset+t];
    if(side===2)return [-r.right,r.bottom,13-inset-t,-r.left,r.top,13-inset];
    if(side===1)return [7.5-inset-t,r.bottom,6.5-r.right,7.5-inset,r.top,6.5-r.left];
    return [-7.5+inset,r.bottom,6.5+r.left,-7.5+inset+t,r.top,6.5+r.right];
  };
  walls.push(...bands.map(r=>box(r)));glass.push(...openings.map(r=>box(r,true)));
 }
 // Actual two solid existing front-corner turret envelopes; no invented access.
 const turrets:KeepBox[]=[[-7.5,-.1,0,-4.3,12.9,3.2],[4.3,-.1,0,7.5,12.9,3.2]];
 const shell:Shell={portalKey:JSON.stringify([seed,feature.code,"keep-entry-pilot-1"]),storeys,clearHeightM:h-SLAB,slabThicknessM:SLAB,floors,ceiling:{yM:HEIGHT-SLAB,panels:panels(w,d)},walls:[],opening:{widthM:door.right-door.left,heightM:door.top},stairs,upperRoomPlan:undefined,roomPlan:undefined};
 const toWorld=(a:number,b:number,y:number)=>({x:wrapSourceX(feature.x+(a*c+(6.5-b)*s)*u.x),z:feature.z+(-a*s+(6.5-b)*c)*u.z,y:feature.y+y});
 const position={x:feature.x,z:feature.z,y:feature.y};
 return {owner:feature.code,tileKey:tile.key,position,storeys,shell,walls,turrets,glass,windows,door,toWorld,wallThicknessM:THICK,projected};
}
/** Local-metre CPU candidate. Runtime installation, leaf and glass material,
 * external contact/streaming ownership require the same actual native receipt. */
export function keepInteriorCandidateMesh(plan:NonNullable<ReturnType<typeof planNativeKeepInterior>>){
 const slab=buildResidenceShellMesh(plan.shell,(x,z,y)=>({x,y,z}),0,true,undefined,{floor:"flagstone",wall:"limewash"});if(!slab)return;
 const base=slab.geometry,p=[...base.positions],n=[...base.normals],c=[...base.colors],i=[...base.indices];
 for(let j=0;j<c.length;j+=4){c[j]=143;c[j+1]=136;c[j+2]=121;c[j+3]=WORLD_SURFACE.stone;}
 const quad=(points:number[][],normal:number[],col:number[])=>{const k=p.length/3;for(const v of points){p.push(...v);n.push(...normal);c.push(...col);}i.push(k,k+1,k+2,k,k+2,k+3);};
 for(const [x,y,z,X,Y,Z] of [...plan.walls,...plan.turrets]){
  const col=[152,145,132,WORLD_SURFACE.stone];
  quad([[x,y,z],[x,Y,z],[X,Y,z],[X,y,z]],[0,0,-1],col);
  quad([[X,y,Z],[X,Y,Z],[x,Y,Z],[x,y,Z]],[0,0,1],col);
  quad([[x,y,Z],[x,Y,Z],[x,Y,z],[x,y,z]],[-1,0,0],col);
  quad([[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]],[1,0,0],col);
  quad([[x,Y,z],[x,Y,Z],[X,Y,Z],[X,Y,z]],[0,1,0],col);
  quad([[x,y,Z],[x,y,z],[X,y,z],[X,y,Z]],[0,-1,0],col);
 }
 const geometry:Geometry={positions:Float32Array.from(p),normals:Float32Array.from(n),colors:Uint8Array.from(c),indices:Uint32Array.from(i)};
 return {geometry,supports:slab.supports};
}

/** Descriptor-only furnishing/lighting by occupied floor. No distant roster,
 * no per-object lighting or allocation. The actual runtime may instantiate the
 * nearest approved floor from this plan, after the native portal is committed. */
export function keepFloorContent(plan:NonNullable<ReturnType<typeof planNativeKeepInterior>>,point:{acrossM:number;inwardM:number;aboveFloorM:number},admitted:boolean){
 if(!admitted||![point.acrossM,point.inwardM,point.aboveFloorM].every(Number.isFinite)||Math.abs(point.acrossM)>7.05||point.inwardM<.2||point.inwardM>12.55)return;
 const floor=plan.shell.floors.find(f=>Math.abs(f.yM-point.aboveFloorM)<.55);if(!floor)return;
 const supported=(x:number,z:number)=>residenceFootSupport(plan.shell,x,z,{minYM:floor.yM-.001,maxYM:floor.yM+.001})===floor.yM&&!(z<3.2&&Math.abs(x)>4.3);
 const lightAnchors=[[-3,3.5],[3,3.5],[-3,9.4],[3,9.4]] as const;
 const props=[{kind:"bench",x:-3.6,z:5.4},{kind:"travel-trunk",x:3.6,z:5.4},{kind:"table",x:0,z:9.4}] as const;
 if(!lightAnchors.every(([x,z])=>supported(x,z))||!props.every(q=>supported(q.x,q.z)))return;
 const key=plan.owner+"/FLOOR/"+floor.level;
 return {floor:floor.level,key,lights:lightAnchors.map(([x,z],i)=>({id:key+"/lantern/"+i,x,z,y:floor.yM+Math.min(2.6,plan.shell.clearHeightM-.16)})),props:props.map((q,i)=>({...q,id:key+"/"+q.kind+"/"+i,y:floor.yM}))};
}

/** Real native worker receipt; Debug Mode may authorize this actual portal but
 * no residential owner or simulation permission is invented. */
export function nativeKeepInteriorSource(plan:NonNullable<ReturnType<typeof planNativeKeepInterior>>,f:MorphologyFeature):import("./residence-interior-source.ts").ResidenceInteriorSource{
 const u=sourceUnitsPerMetreAt(f.z);
 return {interiorId:plan.owner,recipeVersion:"residence-entry-1",centreX:f.x,centreZ:f.z,centreY:f.y,halfWidthM:7.5,halfDepthM:6.5,unitsPerMetreX:u.x,unitsPerMetreZ:u.z,sinYaw:Math.sin(f.yawRad!),cosYaw:Math.cos(f.yawRad!),entranceX:plan.projected?.x??f.entranceX!,entranceZ:plan.projected?.z??f.entranceZ!,...(plan.projected?{entranceAcrossM:plan.projected.across}:{}),authoredStoreys:3,authoredWallHeightM:10,hasWindowOpenings:true,keepInteriorPilot:true,openingWidthM:plan.shell.opening.widthM,openingHeightM:plan.shell.opening.heightM};
}
