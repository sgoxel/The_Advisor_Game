import {INN_CLEAR_SHELL_HEIGHT} from "./inn-portal.ts";
import {planInnShell} from "./inn-native-shell.ts";
import {millwellCirculation} from "./residence-millwell-circulation.ts";
import type {ResidenceDressingRuntimeReceipt} from "./residence-dressing-runtime.ts";
import {planTwoFloorResidenceRooms,fordhandSixRoomPlans,TWO_FLOOR_TRANSFERS} from "./residence-two-floor-layout.ts";
import {verifyRetainedResidenceRoutes,verifyTwoFloorIndependentRoutes,retainedFixtureClearOfDoorSweep,type ResidenceExteriorProof} from "./residence-layout-admission.ts";
import {chooseSeededResidenceLayout,seededResidenceLayoutPilot,eligibleSeededResidenceLayout,seededResidenceMigrationCandidates,eligibleResidenceLayoutRecovery,seededResidenceRecoveryCandidates,HEARTHBROOK_FURNISHED_HOME,type ResidenceLayoutFacts} from "./residence-seeded-layout.ts";
import {planGenericHomeDressing,verifyIronleyCompactHost,type RetainedResidenceFixture,type GenericHomeDressingReceipt} from "./residence-dressing-generic.ts";
import {IRONLEY_COMPACT_ACTOR,IRONLEY_COMPACT_HOME,IRONLEY_COMPACT_SEED,IRONLEY_COMPACT_TILE,planUpperPrivateRoom} from "./residence-room-plan.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import { buildResidenceEntryFloor } from "./residence-entry-floor.ts";
import { buildResidenceEntryPlan } from "./residence-entry-plan.ts";
import { placeResidenceEntry } from "./residence-entry-placement.ts";
import {residenceFacadeWallOwnership,residenceInteriorSource, type ResidenceInteriorSource } from "./residence-interior-source.ts";
import { planResidenceShell } from "./residence-shell.ts";
import {residenceFrontFacadeCoverage} from "./residence-facade-skin.ts";
import { buildResidenceShellMesh } from "./residence-shell-mesh.ts";
import { planMillwellLivedIn } from "./residence-lived-in-plan.ts";
import { planMillwellPhysicsProps } from "./prop-physics-pilot.ts";
import {featuresFor,type Tile} from "./world.ts";
import {planNativeKeepInterior,nativeKeepInteriorSource} from "./keep-native-plan.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import {planNativeChateau,nativeChateauSource,chateauRuntimeShell} from "./chateau-native-plan.ts";

const UPPER_PILOT_SEED="ADVISOR-0126-ALDERWICK";
const KERRAN_UPPER_PILOT_SEED="ADVISOR-0126-KERRAN";
// Exact actual owner/tile/seed admissions only. Both Kerran homes retain
// all six existing fixtures, the original stair and native upper windows.
const upperPilotCases=[
 {seed:UPPER_PILOT_SEED,home:UPPER_PILOT_SEED+"/v5/F/0/0/1/0/"+UPPER_PILOT_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/VILLAGE/0/RESIDENCE/12",tile:UPPER_PILOT_SEED+"/PLANET/v5/F1/L21/1614264/597269/PATCH",role:"artisan"},
 {seed:UPPER_PILOT_SEED,home:UPPER_PILOT_SEED+"/v5/F/0/0/0/"+UPPER_PILOT_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/RESIDENCE/0",tile:UPPER_PILOT_SEED+"/PLANET/v5/F1/L21/1464212/726424/PATCH",role:"innkeeper"},
 {seed:KERRAN_UPPER_PILOT_SEED,home:KERRAN_UPPER_PILOT_SEED+"/v5/F/0/0/1/0/"+KERRAN_UPPER_PILOT_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/VILLAGE/0/RESIDENCE/19",tile:KERRAN_UPPER_PILOT_SEED+"/PLANET/v5/F1/L21/2068053/126052/PATCH",role:"farmer"},
 {seed:KERRAN_UPPER_PILOT_SEED,home:KERRAN_UPPER_PILOT_SEED+"/v5/F/0/0/1/"+KERRAN_UPPER_PILOT_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/RESIDENCE/19",tile:KERRAN_UPPER_PILOT_SEED+"/PLANET/v5/F1/L21/2036841/136477/PATCH",role:"artisan"},
] as const;
export function stockUpperPrivatePilot(seed:string,source:ResidenceInteriorSource,tile:Pick<Tile,"key"|"size">){
 if(tile.size!==2||source.authoredStoreys!==2||source.authoredRoomCount!==6||
   !source.hasUpperLeftWindowOpenings||!source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30)return;
 return upperPilotCases.find(c=>c.seed===seed&&c.home===source.interiorId&&c.tile===tile.key);
}
/** Native source preflight only, not a promise that the room geometry fits.
 * Shared by both the runtime identity request and the exact shell admission. */
export function eligibleTwoFloorResidenceLayout(seed:string,source:ResidenceInteriorSource,tile:Pick<Tile,"key"|"size"|"minX"|"minZ">){
 const r=source.closedLeafDetailRange;
 return !!seed&&!!source.ownerId&&source.interiorId.startsWith(seed+"/")&&
  source.interiorId.endsWith("/"+source.ownerId.replace("/RESIDENT/","/RESIDENCE/"))&&
  tile.key.startsWith(seed+"/PLANET/")&&tile.size===2&&source.centreX>=tile.minX&&source.centreX<tile.minX+tile.size&&source.centreZ>=tile.minZ&&source.centreZ<tile.minZ+tile.size&&
  source.authoredStoreys===2&&source.authoredRoomCount===6&&source.layoutHints?.houseType==="large-house"&&source.hasUpperLeftWindowOpenings===true&&
  source.halfWidthM===4&&source.halfDepthM===5&&source.authoredWallHeightM===5.6&&
  !!r&&r.every(Number.isSafeInteger)&&r[0]>=0&&[30,36].includes(r[1]-r[0]);
}
export function residenceRuntimeLayoutFactsNeeded(seed:string,source:ResidenceInteriorSource,tile:Pick<Tile,"key"|"size"|"minX"|"minZ">){
 return Boolean(seededResidenceLayoutPilot(seed,source,tile.key)||eligibleSeededResidenceLayout(seed,source,tile)||
  eligibleResidenceLayoutRecovery(seed,source,tile)||stockUpperPrivatePilot(seed,source,tile)||eligibleTwoFloorResidenceLayout(seed,source,tile));
}
export type ResidenceTileShellPacket=Readonly<{
 portalKey:string;tileKey:string;
 shell:NonNullable<ReturnType<typeof planResidenceShell>>;
 mesh:NonNullable<ReturnType<typeof buildResidenceShellMesh>>;
 placement:NonNullable<ReturnType<typeof placeResidenceEntry>>;
 floor:NonNullable<ReturnType<typeof buildResidenceEntryFloor>>;
 physicsProps:ReturnType<typeof planMillwellPhysicsProps>|undefined;
 livedIn:ReturnType<typeof planMillwellLivedIn>;
 millwellRetainedDressing?:readonly ResidenceDressingRuntimeReceipt[];
 retainedDressing?:readonly RetainedResidenceFixture[];
 replannedDressing?:readonly GenericHomeDressingReceipt[];
}>;

/** Certify the native fortification once through the same owner/source
 * contract used by the prewarm descriptor and final mesh. Stock residences
 * retain the existing three-storey planner cap. */
function certifiedChateauShell(tile:Tile,campaignSeed:string,source:ResidenceInteriorSource,portalKey:string){
  if(!source.chateauInteriorPilot)return;
  const feature=featuresFor(tile).find(f=>f.code===source.interiorId),chateau=feature&&planNativeChateau(campaignSeed,tile,feature);
  if(!feature||!chateau||source.ownerId||source.authoredStoreys!==chateau.storeys||source.authoredWallHeightM!==chateau.heightM||!source.hasWindowOpenings||!source.closedLeafDetailRange)return;
  const canonical=nativeChateauSource(chateau,feature);
  if(!canonical||canonical.entranceX!==source.entranceX||canonical.entranceZ!==source.entranceZ||canonical.centreX!==source.centreX||canonical.centreZ!==source.centreZ||canonical.centreY!==source.centreY)return;
  return {chateau,shell:chateauRuntimeShell(chateau,portalKey)};
}

function certifiedInnShell(tile:Tile,campaignSeed:string,source:ResidenceInteriorSource,plan:NonNullable<ReturnType<typeof buildResidenceEntryPlan>>){
  if(!source.innInteriorPilot||tile.size!==2||!source.interiorId.startsWith(campaignSeed+"/")||!tile.key.startsWith(campaignSeed+"/PLANET/"))return;
  const feature=featuresFor(tile).find(f=>f.code===source.interiorId),canonical=feature&&residenceInteriorSource(feature,tile.size),r=source.closedLeafDetailRange;
  if(!canonical?.innInteriorPilot||!r||!r.every(Number.isSafeInteger)||r[0]<0||r[1]-r[0]!==30||
     canonical.ownerId!==source.ownerId||canonical.entranceX!==source.entranceX||canonical.entranceZ!==source.entranceZ||
     canonical.centreX!==source.centreX||canonical.centreY!==source.centreY||canonical.centreZ!==source.centreZ||
     canonical.sinYaw!==source.sinYaw||canonical.cosYaw!==source.cosYaw||canonical.unitsPerMetreX!==source.unitsPerMetreX||canonical.unitsPerMetreZ!==source.unitsPerMetreZ||
     canonical.halfWidthM!==source.halfWidthM||canonical.halfDepthM!==source.halfDepthM||canonical.entranceAcrossM!==source.entranceAcrossM||
     canonical.openingWidthM!==source.openingWidthM||canonical.openingHeightM!==source.openingHeightM||
     source.authoredStoreys!==2||source.authoredWallHeightM!==INN_CLEAR_SHELL_HEIGHT)return;
  return planInnShell(plan,source.entranceAcrossM!);
}

export function planResidencePrewarmShell(tile:Tile,campaignSeed:string,source:ResidenceInteriorSource,plan:NonNullable<ReturnType<typeof buildResidenceEntryPlan>>){
  return source.chateauInteriorPilot
    ?certifiedChateauShell(tile,campaignSeed,source,plan.portalKey)?.shell
    :source.innInteriorPilot?certifiedInnShell(tile,campaignSeed,source,plan):planResidenceShell(plan,source.authoredStoreys??1,source.authoredWallHeightM??2.8);
}

/** Renderer packet is relative to the owning exterior tile, not the moving
 * camera frame. Its caller must prove the live tile, seam and entry authority. */
export function buildResidenceTileShell(
  tile:Tile, campaignSeed:string, source:ResidenceInteriorSource,
  seam:Readonly<{outsideY:number;insideY:number}>,
  options:Readonly<{groundFloorRenderLiftM?:number;preparePhysicsProps?:boolean;layoutFacts?:ResidenceLayoutFacts;nativeExterior?:ResidenceExteriorProof;requireNativeExterior?:boolean}>={},
):ResidenceTileShellPacket|undefined {
  if(![tile.minX,tile.minZ,tile.size].every(Number.isFinite)||tile.size<=0||tile.size>8)return;
  const exterior=options.nativeExterior;
  if(exterior&&(exterior.tile.key!==tile.key||exterior.tile.size!==tile.size||exterior.tile.minX!==tile.minX||exterior.tile.minZ!==tile.minZ||
    exterior.sourceId!==source.interiorId||!Number.isSafeInteger(exterior.serial)||exterior.serial<1||
    !source.closedLeafDetailRange||exterior.geometry.indices.length!==source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]||
    exterior.geometry.positions.length%3!==0||!exterior.geometry.positions.length||!exterior.geometry.positions.every(Number.isFinite)||
    !exterior.geometry.indices.every(i=>i<exterior.geometry.positions.length/3)))return;
  if(options.requireNativeExterior&&!exterior&&residenceRuntimeLayoutFactsNeeded(campaignSeed,source,tile))return;
  const plan=buildResidenceEntryPlan(campaignSeed,source);
  if(!plan)return;
  const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
  const project=({x,y,z}:{x:number;y:number;z:number})=>frame.sourceToRender(x,z,y);
  const floor=buildResidenceEntryFloor(campaignSeed,source,seam,project);
  if(!floor)return;
  const placement=placeResidenceEntry(campaignSeed,source,plan,floor.floorY);
  if(!placement)return;
  const storeys=source.authoredStoreys??1, height=source.authoredWallHeightM??2.8,
    roomProgram={homeId:source.interiorId,roomCount:source.authoredRoomCount,watchhouse:source.watchhouseInteriorPilot,forge:source.forgeInteriorPilot,butcher:source.butcherInteriorPilot};
  const shellMesh=(shell:NonNullable<ReturnType<typeof planResidenceShell>>,livedIn?:ReturnType<typeof planMillwellLivedIn>)=>
    buildResidenceShellMesh(shell,(x,z,y)=>project(placement.toWorld(x,z,y)),options.groundFloorRenderLiftM,residenceFacadeWallOwnership(source),livedIn,{floor:plan.floor.material,wall:plan.wallFinish},residenceFrontFacadeCoverage(source,floor.floorY));
  if(source.innInteriorPilot){
    const shell=certifiedInnShell(tile,campaignSeed,source,plan);
    if(!shell||!exterior)return;
    const mesh=shellMesh(shell);if(!mesh)return;
    return {portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  if(source.chateauInteriorPilot){
    const certified=certifiedChateauShell(tile,campaignSeed,source,plan.portalKey);
    if(!certified)return;
    const {chateau,shell}=certified,mesh=buildResidenceShellMesh(shell,(x,z,y)=>project(placement.toWorld(x,z,y)),options.groundFloorRenderLiftM,true,undefined,{floor:"flagstone",wall:"limewash"});
    if(!mesh||mesh.roomLeaves.length!==chateau.roomPortals.length)return;
    return {portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  if(source.keepInteriorPilot){
    const feature=featuresFor(tile).find(f=>f.code===source.interiorId),keep=feature&&planNativeKeepInterior(campaignSeed,tile,feature);
    if(!feature||!keep||source.ownerId||source.authoredStoreys!==3||source.authoredWallHeightM!==10||!source.hasWindowOpenings||!source.closedLeafDetailRange)return;
    const canonical=nativeKeepInteriorSource(keep,feature);
    if(canonical.entranceX!==source.entranceX||canonical.entranceZ!==source.entranceZ||canonical.centreX!==source.centreX||canonical.centreZ!==source.centreZ||canonical.centreY!==source.centreY)return;
    const shell={...keep.shell,portalKey:plan.portalKey},mesh=buildResidenceShellMesh(shell,(x,z,y)=>project(placement.toWorld(x,z,y)),options.groundFloorRenderLiftM,true,undefined,{floor:"flagstone",wall:"limewash"});
    if(!mesh)return;
    for(let j=0;j<mesh.geometry.colors.length;j+=4){mesh.geometry.colors[j]=143;mesh.geometry.colors[j+1]=136;mesh.geometry.colors[j+2]=121;mesh.geometry.colors[j+3]=WORLD_SURFACE.stone;}
    return {portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  // Both apertures and the retained measured rack wall must exist in the
  // actual candidate mesh before this owner can replace its stock layout.
  if(campaignSeed===IRONLEY_COMPACT_SEED&&tile.key===IRONLEY_COMPACT_TILE&&tile.size===2&&
     source.interiorId===IRONLEY_COMPACT_HOME&&source.ownerId===IRONLEY_COMPACT_ACTOR&&
     source.hasWindowOpenings===true&&source.closedLeafDetailRange&&source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]===30){
    const shell=planResidenceShell(plan,storeys,height,{...roomProgram,ironleyCompact:true});
    if(shell?.roomPlan?.layout==="ironley-compact"){
      const mesh=shellMesh(shell);
      if(mesh&&verifyIronleyCompactHost({shell,mesh,placement},frame))
        return {portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
    }
  }
  const stock=planResidenceShell(plan,storeys,height,roomProgram);
  if(!stock)return;
  if(source.butcherInteriorPilot){
    const f=featuresFor(tile).find(f=>f.code===source.interiorId),canonical=f&&residenceInteriorSource(f,tile.size);
    if(!canonical?.butcherInteriorPilot||canonical.ownerId!==source.ownerId||canonical.entranceX!==source.entranceX||canonical.entranceZ!==source.entranceZ||
      canonical.centreX!==source.centreX||canonical.centreZ!==source.centreZ||canonical.centreY!==source.centreY||canonical.entranceAcrossM!==source.entranceAcrossM||
      canonical.sinYaw!==source.sinYaw||canonical.cosYaw!==source.cosYaw||canonical.halfWidthM!==source.halfWidthM||canonical.halfDepthM!==source.halfDepthM||
      canonical.unitsPerMetreX!==source.unitsPerMetreX||canonical.unitsPerMetreZ!==source.unitsPerMetreZ||
      canonical.authoredStoreys!==source.authoredStoreys||canonical.authoredWallHeightM!==source.authoredWallHeightM||canonical.authoredRoomCount!==source.authoredRoomCount||
      canonical.openingWidthM!==source.openingWidthM||canonical.openingHeightM!==source.openingHeightM||
      !source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30)return;
    const mesh=shellMesh(stock);if(!mesh||stock.roomPlan?.rooms.length!==1||stock.butcherFixtures?.length!==3)return;
    return {portalKey:plan.portalKey,tileKey:tile.key,shell:stock,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  if(source.forgeInteriorPilot){
    const f=featuresFor(tile).find(f=>f.code===source.interiorId),canonical=f&&residenceInteriorSource(f,tile.size);
    if(!canonical?.forgeInteriorPilot||canonical.ownerId!==source.ownerId||canonical.entranceX!==source.entranceX||canonical.entranceZ!==source.entranceZ||
      canonical.centreX!==source.centreX||canonical.centreZ!==source.centreZ||canonical.entranceAcrossM!==source.entranceAcrossM||
      canonical.sinYaw!==source.sinYaw||canonical.cosYaw!==source.cosYaw||canonical.halfWidthM!==source.halfWidthM||canonical.halfDepthM!==source.halfDepthM||
      !source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30)return;
    const mesh=shellMesh(stock);if(!mesh||stock.roomPlan?.rooms.length!==1||stock.forgeFixtures?.length!==3)return;
    return {portalKey:plan.portalKey,tileKey:tile.key,shell:stock,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  if(source.watchhouseInteriorPilot){
    const f=featuresFor(tile).find(f=>f.code===source.interiorId),canonical=f&&residenceInteriorSource(f,tile.size);
    if(!canonical?.watchhouseInteriorPilot||canonical.ownerId!==source.ownerId||canonical.entranceX!==source.entranceX||canonical.entranceZ!==source.entranceZ||
      canonical.centreX!==source.centreX||canonical.centreZ!==source.centreZ||canonical.entranceAcrossM!==source.entranceAcrossM||
      !source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30)return;
    const mesh=shellMesh(stock);if(!mesh||stock.roomPlan?.rooms.length!==1||stock.watchhouseFixtures?.length!==4)return;
    return {portalKey:plan.portalKey,tileKey:tile.key,shell:stock,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  if(source.farmsteadInteriorPilot){
    const f=featuresFor(tile).find(f=>f.code===source.interiorId),canonical=f&&residenceInteriorSource(f,tile.size);
    if(!canonical?.farmsteadInteriorPilot||canonical.ownerId!==source.ownerId||canonical.entranceX!==source.entranceX||
      canonical.entranceZ!==source.entranceZ||canonical.centreX!==source.centreX||canonical.centreZ!==source.centreZ||
      canonical.entranceAcrossM!==source.entranceAcrossM||canonical.sinYaw!==source.sinYaw||canonical.cosYaw!==source.cosYaw||canonical.halfWidthM!==source.halfWidthM||canonical.halfDepthM!==source.halfDepthM||!source.closedLeafDetailRange||
      source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30)return;
    const mesh=shellMesh(stock);if(!mesh||!stock.roomPlan||stock.roomPlan.rooms.length!==1||!stock.farmsteadFixtures?.length)return;
    return {portalKey:plan.portalKey,tileKey:tile.key,shell:stock,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
  }
  if(tile.size===2&&seededResidenceLayoutPilot(campaignSeed,source,tile.key)){
    const roomPlan=chooseSeededResidenceLayout(campaignSeed,source,plan.floor.halfWidthM,plan.floor.depthM,stock.clearHeightM,options.layoutFacts);
    if(roomPlan){
      const shell={...stock,roomPlan},mesh=shellMesh(shell);
      if(mesh&&mesh.roomLeaves.length===roomPlan.partitions.length&&mesh.roomLeaves.every(r=>r.end-r.start===36)){
        const candidate={portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps:undefined,livedIn:undefined};
        if(source.interiorId!==HEARTHBROOK_FURNISHED_HOME)return candidate;
        // A known furnished home may only switch its layout after all four
        // historic objects and a sleeping-room fixture have measured support.
        const identity=options.layoutFacts?.identity;
        if(identity&&identity.code===source.ownerId&&identity.homeOwner===identity.code&&source.interiorId.endsWith("/"+identity.homeBuilding)){
          const stamp={tileKey:tile.key,seed:campaignSeed,interiorId:source.interiorId,serial:1};
          const access={ok:true as const,scope:"camera-only" as const,actor:identity.code,home:identity.homeBuilding,portal:identity.homeBuilding+"/ENTRANCE"};
          const preserved=planGenericHomeDressing({tile,packet:candidate,source,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}});
          if(preserved.length>=5)return candidate;
        }
      }
    }
  }
  const upperPilot=stockUpperPrivatePilot(campaignSeed,source,tile),upperIdentity=options.layoutFacts?.identity;
  const upperRoomPlan=upperPilot&&upperIdentity&&upperIdentity.code===source.ownerId&&upperIdentity.homeOwner===upperIdentity.code&&
    source.interiorId.endsWith("/"+upperIdentity.homeBuilding)&&upperIdentity.role===upperPilot.role?
    planUpperPrivateRoom(source.interiorId,plan.floor.halfWidthM,plan.floor.depthM,stock.clearHeightM,upperPilot.role):undefined;
  let shell=upperRoomPlan?{...stock,upperRoomPlan}:stock;
  const livedIn=planMillwellLivedIn(campaignSeed,source,plan,shell.roomPlan);
  let mesh=shellMesh(shell,livedIn);
  if(upperRoomPlan&&(!mesh||mesh.roomLeaves.length!==1||mesh.roomLeaves[0].end-mesh.roomLeaves[0].start!==36)){
    shell=stock;mesh=shellMesh(shell,livedIn);
  }
  if(!mesh)return;
  // Descriptor-only. Exact tile and seam stay the authority; rendering and
  // collision are not swapped here, and no module/asset is requested.
  const physicsProps=options.preparePhysicsProps?planMillwellPhysicsProps(campaignSeed,source.interiorId,livedIn):undefined;
  const baseline={portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps,livedIn};
  if(livedIn){const migrated=millwellCirculation(baseline,exterior,s=>shellMesh(s,livedIn));if(migrated)return migrated;}
  // Generic admission is entirely separate from the five verified pilots.
  // Stock remains authoritative until every original fixture is re-certified.
  const identity=options.layoutFacts?.identity;
  if(!livedIn&&!physicsProps?.length&&!seededResidenceLayoutPilot(campaignSeed,source,tile.key)&&
    eligibleSeededResidenceLayout(campaignSeed,source,tile)&&identity&&identity.code===source.ownerId&&
    identity.homeOwner===identity.code&&source.interiorId.endsWith("/"+identity.homeBuilding)){
    const stamp={tileKey:tile.key,seed:campaignSeed,interiorId:source.interiorId,serial:1};
    const access={ok:true as const,scope:"camera-only" as const,actor:identity.code,home:identity.homeBuilding,portal:identity.homeBuilding+"/ENTRANCE"};
    const input={tile,source,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true as const,fixtures:[]}};
    const originals=planGenericHomeDressing({...input,packet:baseline});
    if(originals.length>=2&&originals.length<=3&&originals.every(r=>r.recipe.anchor==="ground-center")){
      const retainedDressing:readonly RetainedResidenceFixture[]=originals.map(({id,slotKey,centerM,yawRad,recipe,bounds})=>({id,slotKey,centerM,yawRad,recipe,bounds}));
      for(const roomPlan of seededResidenceMigrationCandidates(campaignSeed,source,plan.floor.halfWidthM,plan.floor.depthM,stock.clearHeightM,options.layoutFacts)){
        const shell={...stock,roomPlan},mesh=shellMesh(shell);
        if(!mesh||mesh.roomLeaves.length!==roomPlan.partitions.length||!mesh.roomLeaves.every(r=>r.end-r.start===36))continue;
        const candidate={...baseline,shell,mesh,retainedDressing};
        const preserved=planGenericHomeDressing({...input,packet:candidate});
        if(originals.every(old=>preserved.some(r=>r.id===old.id&&r.recipe.variantId===old.recipe.variantId&&r.centerM.every((v,i)=>Math.abs(v-old.centerM[i])<.001)))&&
          roomPlan.rooms.every(room=>preserved.some(r=>r.roomKey===room.id))&&verifyRetainedResidenceRoutes(candidate,preserved,exterior))return candidate;
      }
    }
  }
  // General ordinary 1F recovery: existing successful pilots and exact-pose
  // migrations above keep identity and layout. Here only noninteractive
  // stock furniture can move; preserve each semantic receipt, incl. real rack.
  if(!livedIn&&!physicsProps?.length&&!seededResidenceLayoutPilot(campaignSeed,source,tile.key)&&
    eligibleResidenceLayoutRecovery(campaignSeed,source,tile)&&identity&&identity.code===source.ownerId&&identity.homeOwner===identity.code&&source.interiorId.endsWith("/"+identity.homeBuilding)){
    const feature=featuresFor(tile).find(f=>f.code===source.interiorId&&f.kind==="residence");
    if(feature&&!feature.fpsSupplement&&!feature.shop&&!feature.service){
      const stamp={tileKey:tile.key,seed:campaignSeed,interiorId:source.interiorId,serial:1},access={ok:true as const,scope:"camera-only" as const,actor:identity.code,home:identity.homeBuilding,portal:identity.homeBuilding+"/ENTRANCE"};
      const input={tile,source,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true as const,fixtures:[]}};
      const originals=planGenericHomeDressing({...input,packet:baseline}),storage=originals.some(r=>r.recipe.key==="food-hutch"||r.recipe.key==="kitchen-rack");
      for(const roomPlan of seededResidenceRecoveryCandidates(campaignSeed,source,plan.floor.halfWidthM,plan.floor.depthM,stock.clearHeightM,options.layoutFacts,storage)){
        const shell={...stock,roomPlan},mesh=shellMesh(shell);if(!mesh||mesh.roomLeaves.length!==roomPlan.partitions.length||!mesh.roomLeaves.every(r=>r.end-r.start===36))continue;
        const candidate={...baseline,shell,mesh},fixtures=planGenericHomeDressing({...input,packet:candidate,relocation:originals});
        if(new Set(fixtures.map(r=>r.id)).size===fixtures.length&&originals.every(old=>fixtures.some(q=>q.id===old.id&&q.recipe.variantId===old.recipe.variantId))&&roomPlan.rooms.every(r=>fixtures.some(q=>q.roomKey===r.id))&&verifyRetainedResidenceRoutes(candidate,fixtures,exterior))return {...candidate,replannedDressing:fixtures};
      }
    }
  }
  // Fordhand alone may extend the verified upper-private pilot. All other
  // named pilots retain their already accepted geometry. Require the actual
  // owner tile and prior room, not just the generic profile.
  const fordhand=Boolean(upperPilot?.role==="artisan"&&upperPilot.seed==="ADVISOR-0126-ALDERWICK"&&upperRoomPlan&&
    tile.key==="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1614264/597269/PATCH");
  if((!upperPilot||fordhand)&&!livedIn&&!physicsProps?.length&&eligibleTwoFloorResidenceLayout(campaignSeed,source,tile)&&identity&&options.layoutFacts){
    // Try the native seed's preferred split first, with a fixed bounded set
    // of supported ground transfer candidates. Only the completed contact
    // and fitting proof below can authorize an alternative.
    const programmes=[0,1,2,3].flatMap(n=>fordhand?
      [fordhandSixRoomPlans(campaignSeed,source,stock,upperRoomPlan,options.layoutFacts!,n)]:
      TWO_FLOOR_TRANSFERS.map(z=>planTwoFloorResidenceRooms(campaignSeed,source,stock,options.layoutFacts!,n,z))).filter((p):p is NonNullable<typeof p>=>!!p);
    const feature=programmes.length&&featuresFor(tile).find(f=>f.kind==="residence"&&f.code===source.interiorId&&!f.fpsSupplement&&!f.shop&&!f.service);
    if(programmes.length&&feature){
      const stamp={tileKey:tile.key,seed:campaignSeed,interiorId:source.interiorId,serial:1},access={ok:true as const,scope:"camera-only" as const,actor:identity.code,home:identity.homeBuilding,portal:identity.homeBuilding+"/ENTRANCE"};
      const input={tile,source,installed:stamp,opened:stamp,access,layoutFacts:options.layoutFacts,inventory:{stamp,complete:true as const,fixtures:[]}};
      // Preflight only physical descriptors, not themed models. Stock roster
      // is resolved per floor using the same existing seed/role and slab.
      const historic=fordhand?planGenericHomeDressing({...input,packet:baseline}):undefined;
      if(fordhand&&historic?.length!==6)return baseline;
      const old=[0,1].map(level=>historic?historic.filter(r=>r.storey===level):planGenericHomeDressing({...input,packet:baseline,roomKeys:new Set([source.interiorId+"/FLOOR/"+level+"/OPEN-HALL"])}));
      for(const programme of programmes){
        const shell={...stock,roomPlan:programme[0],upperRoomPlan:programme[1]},mesh=shellMesh(shell);if(!mesh||mesh.roomLeaves.length!==4||!mesh.roomLeaves.every(r=>r.end-r.start===36))continue;
        const candidate={...baseline,shell,mesh},fixtures=[0,1].map(level=>planGenericHomeDressing({...input,packet:candidate,relocation:old[level],relocationFloor:level}));
        if(fixtures.every((rows,level)=>new Set(rows.map(r=>r.id)).size===rows.length&&old[level].every(o=>rows.some(r=>r.id===o.id&&r.recipe.variantId===o.recipe.variantId))&&programme[level].rooms.every(r=>rows.some(q=>q.roomKey===r.id))&&(!fordhand||rows.every(r=>programme[level].partitions.every(d=>retainedFixtureClearOfDoorSweep(d,r.bounds,shell.floors[level].yM))))&&verifyTwoFloorIndependentRoutes(candidate,level,rows,exterior))){
          const all=fixtures.flat();if(new Set(all.map(r=>r.id)).size===all.length)return {...candidate,replannedDressing:all};
        }
      }
    }
  }
  return baseline;
}
