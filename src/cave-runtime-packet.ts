import {undergroundContactPatches} from "./underground-contact-cues.ts";
import type {ThemedWorldSource} from "./themed-world-scene.ts";
import {ASH_DUNGEON_ID,planAshDungeonDressing} from "./ash-dungeon-dressing.ts";
import {planDungeonLighting,installedDungeonLamp,bakeDungeonLighting} from "./dungeon-lighting.ts";
import {makeSunkenShaftCoping,appendSunkenShaftCoping} from "./sunken-shaft-coping.ts";
import {buildSunkenStairShell} from "./sunken-stair-plan.ts";
import type {Geometry,TileGeometry} from "./geometry-core.ts";
import type {Tile} from "./world.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {inspectionTile} from "./inspection-view.ts";
import {captureInspectionTileSource} from "./inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import {buildCaveTerrainVariant} from "./cave-terrain-variant.ts";
import {withoutCaveLeaf,type UndergroundMouthKind} from "./cave-open-packet.ts";
import {planOrdinaryNativeRouteLights,installedOrdinaryCaveRouteLights,routeLightVisible,CAVE_ROUTE_LIGHTS} from "./ordinary-cave-route-lights.ts";
import {buildCaveShell,CAVE_CELL_M} from "./cave-shell-mesh.ts";
import {caveFungalWorld,ordinaryCaveFungalAdmitted} from "./cave-fungal-runtime.ts";
import {KERRAN_CAVE_TORCH_ID,bakeKerranCaveTorches,kerranTorchKeepout,planKerranCaveTorches} from "./kerran-cave-torch-pilot.ts";
import type {buildMineShell} from "./mine-shell-geometry.ts";
import {readStockMineTimber} from "./mine-shell-geometry.ts";
import {mineNativeSurfaceKinds,MINE_SURFACE_KIND,packedMineSurface} from "./mine-surface-encoding.ts";
import {streamedMineSections} from "./mine-route-plan.ts";
import {shallowMineLanternRoute,planShallowMineLanterns,bakeShallowMineLanterns,mineWorkPropLightTier} from "./mine-lantern-pilot.ts";
import {isMossVisualPilot,MOSS_TORCH,mossTorchDecoration} from "./moss-cave-visual.ts";
import {buildCaveContact} from "./cave-shell-contact.ts";
import {CAVE_FLOOR_GRADE,caveFloorAtDepth,nearbyCaveSections,type CaveInteriorPlan} from "./cave-room-plan.ts";
import type {CaveMouthReceipt,CaveMouthFootprint} from "./cave-mouth-approach.ts";
import {SUNKEN_STAIR_APERTURE_DEPTH_M,SUNKEN_STAIR_VERSION} from "./sunken-stair-approach.ts";
import type {InspectionPoint} from "./inspection-locomotion.ts";
import {planUndergroundThemedDressing} from "./underground-themed-dressing.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import {caveNativeDressingKeepouts,caveDressingToWorld,certifyCaveDressingNativeFixtures,matchesCaveDressingCommit,
  noCaveDressingReceipts,type CaveDressingCommit,type CaveDressingNativeFixtures} from "./cave-dressing-runtime-source.ts";

// A private receipt for exact unbaked native mine sections only. The source
// geometry, contact shell and packed lantern sections remain untouched.
const rawMineRenderKinds=new WeakMap<object,{source:Geometry;kinds:Uint8Array}>();
export function rawMineRenderGeometry(section:{geometry:Geometry}):Geometry|undefined{
  const receipt=rawMineRenderKinds.get(section);
  if(!receipt||receipt.source!==section.geometry)return;
  const colors=new Uint8Array(receipt.source.colors);
  if(colors.length!==receipt.kinds.length*4)return;
  for(let v=0;v<receipt.kinds.length;v++){
    const kind=receipt.kinds[v];
    if(colors[v*4+3]!==255||kind===MINE_SURFACE_KIND.fixture)return;
    colors[v*4+3]=packedMineSurface(kind as 0|1|2,0);
  }
  return {...receipt.source,colors};
}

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
  kind:UndergroundMouthKind="cave",createSection=buildCaveShell,routeLightSeed?:string,
){
  if(tile.size!==2||tile.key!==mouth.tileKey||plan.interiorId!==mouth.interiorId)return;
  if(kind==="sunken-stair"&&(!mouth.dungeonArchetype||plan.dungeonArchetype!==mouth.dungeonArchetype))return;
  const tileFrame=cavePortalFrame(mouth,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2)),
    movement=cavePortalFrame(mouth,sessionFrame);
  if(!tileFrame||!movement)return;
  const portalMovement=movement,tileProjection=tileFrame,toDressingSource=portalMovement.toSource;
  // Only the dedicated stepped shaft extends the local aperture until the
  // load-bearing tunnel ceiling is below the outside ground.
  const opening={halfWidth:Math.min(mouth.widthM*.5-.10,1.55),depth:kind==="sunken-stair"?SUNKEN_STAIR_APERTURE_DEPTH_M:3.6,
    clearance:Math.min(mouth.heightM-.35,2.45),...(kind==="sunken-stair"?{profile:"sunken-stair" as const}:{})};
  if(kind==="sunken-stair"&&opening.halfWidth!==1.55)return;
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
  const initial=kind==="mine"?streamedMineSections(plan,plan.entranceId):nearbyCaveSections(plan,plan.entranceId);
  if(!initial.length)return;
  const nativeKeepouts=caveNativeDressingKeepouts(kind,opened,tileFrame.local,opening);
  const authoredSections=new WeakMap<object,CaveDressingNativeFixtures>();
  const stockAshSections=new WeakSet<object>();
  const contactShells=new WeakMap<object,NonNullable<ReturnType<typeof buildCaveShell>>>();
  const canPilot=kind==="cave"&&createSection===buildCaveShell&&mouth.interiorId===KERRAN_CAVE_TORCH_ID&&
    nativeKeepouts?.length===1&&nativeKeepouts[0].kind==="portal";
  let torchPlan:ReturnType<typeof planKerranCaveTorches>|null=null;
  const ordinaryEligible=kind==="cave"&&createSection===buildCaveShell&&!canPilot&&!mouth.dungeonArchetype&&
    !plan.dungeonArchetype&&nativeKeepouts?.length===1&&nativeKeepouts[0].kind==="portal"&&routeLightSeed;
  let ordinaryPlan:ReturnType<typeof planOrdinaryNativeRouteLights>|null=null;
  const ordinaryArt=new WeakMap<object,{art:Geometry;lamps:ReturnType<typeof installedOrdinaryCaveRouteLights>}>();
  function projectGeometry(source:Geometry):Geometry|undefined{
    const pos=new Float32Array(source.positions.length),norm=new Float32Array(source.normals.length);
    for(let i=0;i<pos.length;i+=3){
      const p=tileProjection.project(source.positions[i],source.positions[i+2],source.positions[i+1]);
      const q=tileProjection.project(source.positions[i]+source.normals[i],source.positions[i+2]+source.normals[i+2],
        source.positions[i+1]+source.normals[i+1]);
      const d=[q.x-p.x,q.y-p.y,q.z-p.z],len=Math.hypot(...d);
      if(!len)return;
      pos.set([p.x/SCALE,p.y/SCALE,p.z/SCALE],i);
      norm.set(d.map(q=>q/len),i);
    }
    return {...source,positions:pos,normals:norm};
  }
  let dungeonLighting:ReturnType<typeof planDungeonLighting>|null=null;
  const canMineLantern=kind==="mine"&&Boolean(shallowMineLanternRoute(plan));
  const rim:{geometry:ReturnType<typeof makeSunkenShaftCoping>|null;contact?:ReturnType<typeof buildCaveContact>}={geometry:null};
  const section=(ids:readonly string[])=>{
    const rawShell=createSection(plan,ids);
    const stairShell=rawShell&&kind==="sunken-stair"&&createSection===buildSunkenStairShell&&!isMossVisualPilot(plan.interiorId,true)?
      rawShell as NonNullable<ReturnType<typeof buildSunkenStairShell>>:undefined;
    if(stairShell&&rim.geometry===null){
      const coat=makeSunkenShaftCoping(stairShell,(a,b)=>{
        const p=tileFrame.project(a,b,0),hit=collision.support(p.x,p.z);
        return hit&&hit.heightM-mouth.thresholdHeightM;
      });
      rim.contact=coat&&buildCaveContact({...stairShell,geometry:coat,supports:[],stepRisers:[]},tileFrame);
      rim.geometry=rim.contact?coat:undefined;
    }
    const shell=stairShell&&rim.geometry?appendSunkenShaftCoping(stairShell,rim.geometry):rawShell;
    const contact=shell&&buildCaveContact(shell,movement);
    if(!shell||!contact)return;
    const loadedSectionIds=Object.freeze([...new Set(ids)].sort());
    const authenticIds=loadedSectionIds.length===ids.length&&loadedSectionIds.every(id=>plan.rooms.some(r=>r.id===id));
    const torchGround=isMossVisualPilot(plan.interiorId,kind==="sunken-stair")?
      shell.ground(MOSS_TORCH.x,MOSS_TORCH.z,plan.interiorId):undefined;
    if(canPilot&&authenticIds&&torchPlan===null){
      // Reserve existing rim art for each native room's usual streamed
      // section. This pass is once per opened pilot packet and uses the
      // same GRID owner, support slope, roster, and planner as the stock art.
      const stockProps=plan.rooms.flatMap(room=>{
        const roster=new Set(nearbyCaveSections(plan,room.id));
        return planUndergroundThemedDressing({seed:"ADVISOR-0126-KERRAN",kind:"cave",mouth:caveMouthFootprint(mouth),
          native:{kind:"installed-underground-section",interiorId:mouth.interiorId,sectionId:room.id,
            outsideSurfaceKey:mouth.tileKey,serial:1,ground(x,z,enteredId){
              const owner=shell.nativeCellOwner(x,z);
              if(enteredId===plan.interiorId&&owner&&roster.has(owner)&&z>=0)
                return {owner,heightM:caveFloorAtDepth(z),slope:CAVE_FLOOR_GRADE};
            }},keepouts:{interiorId:mouth.interiorId,sectionId:room.id,serial:1,complete:true,rects:nativeKeepouts}});
      }).map(row=>{
        const span=MEDIEVAL_WORLD_PROP_RECIPES[row.model].footprintM;
        return {x:row.x,z:row.z,r:Math.hypot(...span)*Math.SQRT1_2+.765};
      });
      torchPlan=planKerranCaveTorches(plan,CAVE_CELL_M,shell.nativeCellOwner,q=>stockProps.every(p=>
        Math.hypot(p.x-Math.max(q.x0,Math.min(q.x1,p.x)),p.z-Math.max(q.z0,Math.min(q.z1,p.z)))>p.r));
    }
    const lighting=canPilot&&authenticIds?torchPlan:undefined;
    const pilotTorches=lighting?.lamps.filter(l=>shell.loadedNativeWall(...l.cell)===l.owner)??[];
    const timber=kind==="mine"?readStockMineTimber(shell):undefined;
    const mineLanterns=canMineLantern&&authenticIds&&timber&&nativeKeepouts?
      planShallowMineLanterns(plan,loadedSectionIds,timber,(x,z)=>shell.ground(x,z,plan.interiorId),nativeKeepouts,shell.loadedNativeWall):undefined;
    const expansion=kind==="mine"?(shell as NonNullable<ReturnType<typeof buildMineShell>>).extension:undefined;
    const actualMineLanterns=expansion?[...(mineLanterns??[]),...expansion.lanterns]:mineLanterns;
    const mineBake=Boolean(timber)&&(canMineLantern||Boolean(expansion));
    // Plan against the complete bounded stock layout once per doorway, then
    // retain only fixtures backed by actual loaded native wall/jamb receipts.
    // No global dynamic lights or changes to cave/mine presentation.
    const dungeon=kind==="sunken-stair"&&createSection===buildSunkenStairShell&&authenticIds&&
      !isMossVisualPilot(plan.interiorId,true)?shell as NonNullable<ReturnType<typeof buildSunkenStairShell>>:undefined;
    if(dungeon&&dungeonLighting===null){
      const full=buildSunkenStairShell(plan,plan.rooms.map(r=>r.id));
      dungeonLighting=full?planDungeonLighting(plan,full):undefined;
    }
    const dungeonLights=dungeon&&dungeonLighting?dungeonLighting.lamps.filter(l=>installedDungeonLamp(dungeon,l)):[];
    const source=dungeon&&dungeonLights.length?bakeDungeonLighting(shell.geometry,dungeonLights,dungeon):torchGround?mossTorchDecoration(shell.geometry,torchGround.heightM+MOSS_TORCH.aboveFloor):
      mineBake?bakeShallowMineLanterns(shell.geometry,actualMineLanterns??[],(x,z)=>Boolean(shell.ground(x,z,plan.interiorId)),timber??[],shell.supports):
      lighting?bakeKerranCaveTorches(shell.geometry,pilotTorches,(x,z)=>{
        const owner=shell.ground(x,z,plan.interiorId)?.owner;
        return owner&&lighting.owners.has(owner)?owner:undefined;
      }):shell.geometry;
    const geometry=projectGeometry(source);if(!geometry)return;
    // Only supported stock shell producers can certify cave/mine fixtures.
    // Dungeon high wall fixtures are separately admitted above.
    const shellKind=kind==="cave"&&createSection===buildCaveShell?"stock-cave":timber?"stock-mine":undefined;
    const nativeFixtures=shellKind&&nativeKeepouts&&!torchGround&&authenticIds&&(!canMineLantern||mineLanterns!==undefined)?
      certifyCaveDressingNativeFixtures(shellKind,loadedSectionIds,[...nativeKeepouts,...pilotTorches.map(kerranTorchKeepout),...(mineLanterns??[]).map(l=>l.keepout)],
        timber??[],pilotTorches.length?"kerran-baked":mineLanterns?.length?"mine-baked":"none",Boolean(mineLanterns?.some(l=>l.wallCell))):undefined;
    const result={contact,geometry,localGround:shell.ground,localWall:shell.loadedNativeWall,
      loadedSectionIds,loadedSectionKey:loadedSectionIds.join("|"),nativeFixtures,pilotTorches,mineLanterns:actualMineLanterns??[],extensionId:expansion?.chunkId,extensionIds:expansion?.chunkIds??[],dungeonLights,dungeonLightMaxRouteGapM:dungeonLighting?.maxRouteGapM??null,hasBakedTorchMaterial:!!lighting,hasMineLanternMaterial:mineBake};
    if(kind==="mine"&&!mineBake&&timber&&authenticIds&&source===shell.geometry){
      const kinds=mineNativeSurfaceKinds(shell.geometry,shell.supports,timber.length);
      if(kinds&&source.colors.length===kinds.length*4&&kinds.every(k=>k<=MINE_SURFACE_KIND.timber))
        rawMineRenderKinds.set(result,{source:result.geometry,kinds});
    }else if(ordinaryEligible&&nativeFixtures&&source===shell.geometry&&authenticIds){
      if(ordinaryPlan===null){
        const full=buildCaveShell(plan,plan.rooms.map(r=>r.id));
        ordinaryPlan=full?planOrdinaryNativeRouteLights(routeLightSeed!,caveMouthFootprint(mouth),plan,full,nativeKeepouts!):undefined;
      }
      const lamps=ordinaryPlan&&installedOrdinaryCaveRouteLights(shell,ordinaryPlan.lamps);
      if(lamps?.length){
        const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),indices:new Uint32Array(),colors:new Uint8Array()};
        // Only the original bracket/cup/flame artwork; its old baked energy
        // is not evaluated on the physical rock shell. Dynamic light owns illumination.
        const art=projectGeometry(bakeKerranCaveTorches(empty,lamps,()=>undefined));
        if(art&&art.indices.length===lamps.length*30*3){
          for(let i=3;i<art.colors.length;i+=4)art.colors[i]=0;
          ordinaryArt.set(result,{art,lamps});
        }
      }
    }
    if(nativeFixtures)authoredSections.set(result,nativeFixtures);
    if(authenticIds)contactShells.set(result,shell);
    if(kind==="sunken-stair"&&createSection===buildSunkenStairShell&&
       plan.recipeVersion===SUNKEN_STAIR_VERSION&&mouth.interiorId===ASH_DUNGEON_ID&&!torchGround&&
       authenticIds)
      stockAshSections.add(result);
    return result;
  };
  const first=section(initial);
  if(!first)return;
  function renderRouteLights(installed:NonNullable<ReturnType<typeof section>>){
    const row=ordinaryArt.get(installed);if(!row)return;
    const base=installed.geometry,a=row.art;
    function join<T extends Float32Array|Uint8Array|Uint32Array>(a:T,b:T):T{
      const out=(a instanceof Float32Array?new Float32Array(a.length+b.length):a instanceof Uint8Array?
        new Uint8Array(a.length+b.length):new Uint32Array(a.length+b.length)) as T;
      out.set(a);out.set(b,a.length);return out;
    }
    const indices=join(base.indices,a.indices);for(let i=base.indices.length;i<indices.length;i++)indices[i]+=base.positions.length/3;
    const geometry:Geometry={...base,positions:join(base.positions,a.positions),normals:join(base.normals,a.normals),
     colors:join(base.colors,a.colors),indices};
    return {geometry,mounts:row.lamps.map(l=>({id:l.id,owner:l.owner,rect:kerranTorchKeepout(l)}))};
  }
  function routeLights(installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit){
    const row=ordinaryArt.get(installed);
    if(!row||commit.fixtures.rects.length||!matchesCaveDressingCommit(mouth,commit,installed.loadedSectionKey,installed.loadedSectionIds))return [];
    const roster=new Set(installed.loadedSectionIds);
    return row.lamps.map(l=>{
      const {x,z}=toDressingSource(l.head[0],l.head[2]);
      const light={id:l.id,owner:l.owner,x,z,y:mouth.thresholdHeightM+l.head[1],rangeM:CAVE_ROUTE_LIGHTS.rangeM,
        color:[255,186,112] as const,intensity:.90};
      return {...light,visibleAt(fx:number,fz:number){
        const q=sessionFrame.sourceToRender(fx,fz),p=portalMovement.local(q.x*SCALE,q.z*SCALE);
        return routeLightVisible(plan,{ground:installed.localGround}, {...l,rangeM:light.rangeM},p.acrossM,p.inwardM,roster,light.rangeM);
      }};
    });
  }
  const local=(p:InspectionPoint)=>({...movement.local(p.x,p.z),feetHeightM:p.y});
  function dressing(seed:string,installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit){
    const nativeFixtures=authoredSections.get(installed);
    if(!nativeFixtures||kind==="sunken-stair"||(ordinaryArt.has(installed)&&commit.fixtures.rects.length>0)||
       !matchesCaveDressingCommit(mouth,commit,installed.loadedSectionKey,installed.loadedSectionIds))
      return noCaveDressingReceipts();
    const rows=planUndergroundThemedDressing({seed,kind,mouth:caveMouthFootprint(mouth),
      native:{kind:"installed-underground-section",interiorId:mouth.interiorId,sectionId:commit.sectionId,
        outsideSurfaceKey:mouth.tileKey,serial:commit.nativeSerial,ground:installed.localGround},
      keepouts:{interiorId:mouth.interiorId,sectionId:commit.sectionId,serial:commit.nativeSerial,complete:true,
        rects:[...nativeFixtures.rects,...commit.fixtures.rects]}});
    return rows.length?rows.map(row=>{
      const world=caveDressingToWorld(mouth,toDressingSource,row),mineLightTier=nativeFixtures.stockLights==="mine-baked"?
        mineWorkPropLightTier(row,installed.mineLanterns,(x,z)=>installed.localGround(x,z,mouth.interiorId),nativeFixtures.timber):undefined;
      return mineLightTier?{...world,mineLightTier}:world;
    }):noCaveDressingReceipts();
  }
  function fungalDressing(seed:string,installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit){
    const fixtures=authoredSections.get(installed);
    // Only an authenticated installed ordinary stock shell is eligible;
    // current seed/site biome selection cannot grant physical authority.
    if(kind!=="cave"||createSection!==buildCaveShell||!fixtures||(ordinaryArt.has(installed)&&commit.fixtures.rects.length>0)||!ordinaryCaveFungalAdmitted(seed,mouth.interiorId)||
       !matchesCaveDressingCommit(mouth,commit,installed.loadedSectionKey,installed.loadedSectionIds))return {props:[],lights:[]};
    return caveFungalWorld(seed,mouth,plan,installed,fixtures,commit,toDressingSource);
  }
  function ashDressing(seed:string,installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit){
    if(!stockAshSections.has(installed))return [];
    return planAshDungeonDressing(seed,mouth,{stockShell:SUNKEN_STAIR_VERSION,
      loadedSectionIds:installed.loadedSectionIds,loadedSectionKey:installed.loadedSectionKey,
      localGround:installed.localGround,activeSolids:installed.contact.solids},commit,portalMovement);
  }

  /** Source-only contact cues; current renderer still owns the actual selected IDs.
   * Existing baked shell light is emission, not a prop ground shadow. */
  function contactCues(seed:string,installed:NonNullable<ReturnType<typeof section>>,commit:CaveDressingCommit,
    source:ThemedWorldSource,selected:ReadonlySet<string>,viewer:ReturnType<typeof local>,excluded?:ReadonlySet<string>){
    const shell=contactShells.get(installed);
    if(!shell||!matchesCaveDressingCommit(mouth,commit,installed.loadedSectionKey,installed.loadedSectionIds)||
       source.id!==kind+"/"+mouth.interiorId)return [];
    const receipts=kind==="sunken-stair"?ashDressing(seed,installed,commit):dressing(seed,installed,commit);
    return undergroundContactPatches(shell,portalMovement,mouth,commit,source,receipts,selected,viewer,excluded);
  }

  // Exterior motion uses the same visible rim triangles (tile metric frame),
  // not a second approximating box. The ordinary native support is unchanged.
  const pairedCollision=rim.contact&&rim.geometry?{...collision,
    estimatedBytes:collision.estimatedBytes+rim.geometry.indices.length/3*320,
    obstacles(bounds:Parameters<typeof collision.obstacles>[0]){
      const stock=collision.obstacles(bounds),shoulder=rim.contact?.solids(bounds,mouth.interiorId);
      return stock&&shoulder?[...stock,...shoulder]:undefined;
    }}:collision;
  return {collision:pairedCollision,terrain:opened.terrain,structures:opened.structures,opening:Object.freeze(opening),first,section,local,movement,initial,dressing,ashDressing,fungalDressing,contactCues,renderRouteLights,routeLights,
    indexBytes:pairedCollision.estimatedBytes};
}
