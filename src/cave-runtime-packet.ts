import {ASH_DUNGEON_ID,planAshDungeonDressing} from "./ash-dungeon-dressing.ts";
import {buildSunkenStairShell} from "./sunken-stair-plan.ts";
import type {TileGeometry} from "./geometry-core.ts";
import type {Tile} from "./world.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {inspectionTile} from "./inspection-view.ts";
import {captureInspectionTileSource} from "./inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import {buildCaveTerrainVariant} from "./cave-terrain-variant.ts";
import {withoutCaveLeaf,type UndergroundMouthKind} from "./cave-open-packet.ts";
import {buildCaveShell} from "./cave-shell-mesh.ts";
import {readStockMineTimber} from "./mine-shell-geometry.ts";
import {isMossVisualPilot,MOSS_TORCH,mossTorchDecoration} from "./moss-cave-visual.ts";
import {buildCaveContact} from "./cave-shell-contact.ts";
import {nearbyCaveSections,type CaveInteriorPlan} from "./cave-room-plan.ts";
import type {CaveMouthReceipt,CaveMouthFootprint} from "./cave-mouth-approach.ts";
import {SUNKEN_STAIR_APERTURE_DEPTH_M,SUNKEN_STAIR_VERSION} from "./sunken-stair-approach.ts";
import type {InspectionPoint} from "./inspection-locomotion.ts";
import {planUndergroundThemedDressing} from "./underground-themed-dressing.ts";
import {caveNativeDressingKeepouts,caveDressingToWorld,certifyCaveDressingNativeFixtures,matchesCaveDressingCommit,
  noCaveDressingReceipts,type CaveDressingCommit,type CaveDressingNativeFixtures} from "./cave-dressing-runtime-source.ts";

export function cavePortalFrame(mouth:CaveMouthReceipt,frame:LocalRenderFrame){
  const {sourceX,sourceZ,yawRad,thresholdHeightM}=mouth;
  const {x:mx,z:mz}=sourceUnitsPerMetreAt(sourceZ),c=Math.cos(yawRad),s=Math.sin(yawRad);
  const toSource=(x:number,z:number)=>({x:wrapSourceX(sourceX+(x*c-z*s)*mx),z:sourceZ+(x*s+z*c)*mz});
  const metric=(x:number,z:number)=>{const s=toSource(x,z),p=frame.sourceToRender(s.x,s.z);return {x:p.x*SCALE,z:p.z*SCALE};};
  const o=metric(0,0),u=metric(1,0),v=metric(0,1);
  const ax=u.x-o.x,az=u.z-o.z,bx=v.x-o.x,bz=v.z-o.z,det=ax*bz-az*bx;
  if(!Number.isFinite(det)||det<.9||det>1.1)return;
  return {
    toSource,
    project:(a:number,b:number,y:number)=>({x:o.x+a*ax+b*bx,z:o.z+a*az+b*bz,y:thresholdHeightM+y}),
    local:(x:number,z:number)=>{const dx=x-o.x,dz=z-o.z;return {acrossM:(dx*bz-dz*bx)/det,inwardM:(ax*dz-az*dx)/det};},
  };
}

export function caveMouthFootprint(receipt:CaveMouthReceipt):CaveMouthFootprint {
  return {kind:"installed-surface-mouth",interiorId:receipt.interiorId,outsideSurfaceKey:receipt.tileKey,
    widthM:receipt.widthM,approachDepthM:2,thresholdHeightM:receipt.thresholdHeightM};
}

export function prepareCaveMouthPacket(
  tile:Tile,data:TileGeometry,originalTopVertices:number,mouth:CaveMouthReceipt,
  plan:CaveInteriorPlan,sessionFrame:LocalRenderFrame,
  kind:UndergroundMouthKind="cave",createSection=buildCaveShell,
){
  if(tile.size!==2||tile.key!==mouth.tileKey||plan.interiorId!==mouth.interiorId)return;
  const tileFrame=cavePortalFrame(mouth,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2)),
    movement=cavePortalFrame(mouth,sessionFrame);
  if(!tileFrame||!movement)return;
  const portalMovement=movement,toDressingSource=portalMovement.toSource;
  // Only the dedicated stepped shaft extends the local aperture until the
  // load-bearing tunnel ceiling is below the outside ground.
  const opening={halfWidth:Math.min(mouth.widthM*.5-.10,1.55),depth:kind==="sunken-stair"?SUNKEN_STAIR_APERTURE_DEPTH_M:3.6,
    clearance:Math.min(mouth.heightM-.35,2.45),...(kind==="sunken-stair"?{profile:"sunken-stair" as const}:{})};
  // This first installation is atomic for one source owner. Refuse a
  // partial aperture spanning a different patch or a steep/invalid seam.
  for(const x of [-opening.halfWidth,0,opening.halfWidth])
    for(const z of [0,opening.depth*.5,opening.depth]){
      const q=tileFrame.toSource(x,z);
      if(inspectionTile(q.x,q.z)?.key!==tile.key)return;
    }
  const terrain=buildCaveTerrainVariant(data.terrain,originalTopVertices?
      {kind:"adaptive-prefix",surfaceVertices:originalTopVertices}:{kind:"tagged",ranges:data.inspectionTerrainTops??[]},
    (x,y,z)=>{const p=tileFrame.local(x*SCALE,z*SCALE);return {x:p.acrossM,inward:p.inwardM,y:y*SCALE-mouth.thresholdHeightM};},
    opening);
  const opened=withoutCaveLeaf(data,mouth,tile.key,kind);
  if(!terrain||!opened)return;
  opened.terrain=terrain.geometry;
  opened.inspectionTerrainTops=terrain.surfaceRanges;
  const collisionSource=captureInspectionTileSource(terrain.topVertexCount,opened);
  const collision=collisionSource&&buildInspectionNativeIndex(...collisionSource.layerArgs);
  if(!collision)return;
  const initial=nearbyCaveSections(plan,plan.entranceId);
  const nativeKeepouts=caveNativeDressingKeepouts(kind,opened,tileFrame.local,opening);
  const authoredSections=new WeakMap<object,CaveDressingNativeFixtures>();
  const stockAshSections=new WeakSet<object>();
  const section=(ids:readonly string[])=>{
    const shell=createSection(plan,ids);
    const contact=shell&&buildCaveContact(shell,movement);
    if(!shell||!contact)return;
    const torchGround=isMossVisualPilot(plan.interiorId,kind==="sunken-stair")?
      shell.ground(MOSS_TORCH.x,MOSS_TORCH.z,plan.interiorId):undefined;
    const source=torchGround?mossTorchDecoration(shell.geometry,torchGround.heightM+MOSS_TORCH.aboveFloor):shell.geometry;
    const pos=new Float32Array(source.positions.length),norm=new Float32Array(source.normals.length);
    for(let i=0;i<pos.length;i+=3){
      const p=tileFrame.project(source.positions[i],source.positions[i+2],source.positions[i+1]);
      const q=tileFrame.project(source.positions[i]+source.normals[i],source.positions[i+2]+source.normals[i+2],
        source.positions[i+1]+source.normals[i+1]);
      const d=[q.x-p.x,q.y-p.y,q.z-p.z],len=Math.hypot(...d);
      if(!len)return;
      pos.set([p.x/SCALE,p.y/SCALE,p.z/SCALE],i);
      norm.set(d.map(q=>q/len),i);
    }
    const loadedSectionIds=Object.freeze([...new Set(ids)].sort());
    // Only supported stock shell producers can certify their fixtures. An
    // override, stepped shell or shell with an injected light is not safe.
    const timber=kind==="mine"?readStockMineTimber(shell):undefined;
    const shellKind=kind==="cave"&&createSection===buildCaveShell?"stock-cave":timber?"stock-mine":undefined;
    const nativeFixtures=shellKind&&nativeKeepouts&&!torchGround&&loadedSectionIds.length===ids.length&&
      loadedSectionIds.every(id=>plan.rooms.some(r=>r.id===id))?
      certifyCaveDressingNativeFixtures(shellKind,loadedSectionIds,nativeKeepouts,timber??[]):undefined;
    const result={contact,geometry:{...source,positions:pos,normals:norm},localGround:shell.ground,
      loadedSectionIds,loadedSectionKey:loadedSectionIds.join("|"),nativeFixtures};
    if(nativeFixtures)authoredSections.set(result,nativeFixtures);
    if(kind==="sunken-stair"&&createSection===buildSunkenStairShell&&
       plan.recipeVersion===SUNKEN_STAIR_VERSION&&mouth.interiorId===ASH_DUNGEON_ID&&!torchGround&&
       loadedSectionIds.length===ids.length&&loadedSectionIds.every(id=>plan.rooms.some(r=>r.id===id)))
      stockAshSections.add(result);
    return result;
  };
  const first=section(initial);
  if(!first)return;
  const local=(p:InspectionPoint)=>({...movement.local(p.x,p.z),feetHeightM:p.y});
  function dressing(seed:string,installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit){
    const nativeFixtures=authoredSections.get(installed);
    if(!nativeFixtures||kind==="sunken-stair"||
       !matchesCaveDressingCommit(mouth,commit,installed.loadedSectionKey,installed.loadedSectionIds))
      return noCaveDressingReceipts();
    const rows=planUndergroundThemedDressing({seed,kind,mouth:caveMouthFootprint(mouth),
      native:{kind:"installed-underground-section",interiorId:mouth.interiorId,sectionId:commit.sectionId,
        outsideSurfaceKey:mouth.tileKey,serial:commit.nativeSerial,ground:installed.localGround},
      keepouts:{interiorId:mouth.interiorId,sectionId:commit.sectionId,serial:commit.nativeSerial,complete:true,
        rects:[...nativeFixtures.rects,...commit.fixtures.rects]}});
    return rows.length?rows.map(row=>caveDressingToWorld(mouth,toDressingSource,row)):noCaveDressingReceipts();
  }
  function ashDressing(seed:string,installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit){
    if(!stockAshSections.has(installed))return [];
    return planAshDungeonDressing(seed,mouth,{stockShell:SUNKEN_STAIR_VERSION,
      loadedSectionIds:installed.loadedSectionIds,loadedSectionKey:installed.loadedSectionKey,
      localGround:installed.localGround,activeSolids:installed.contact.solids},commit,portalMovement);
  }

  return {collision,terrain:opened.terrain,structures:opened.structures,first,section,local,movement,initial,dressing,ashDressing,
    indexBytes:collision.estimatedBytes};
}
