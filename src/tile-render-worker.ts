import {issueInspectionEmptyOceanReceipt} from "./inspection-ocean-receipt.ts";
import {appendNativeBorderGateFrame} from "./border-gate-frame-runtime.ts";
import {appendNativeBorderTower} from "./border-watchtower-runtime.ts";
import {prepareReleasedNativeSwampPigment} from "./swamp-biome.ts";
import { vegetationForTile } from "./vegetation.ts";
import { forestCoverForTile,fpsForestCoverForTile } from "./forest-cover.ts";
import { buildFpsForestGeometry, buildFpsLeafyForestPilot } from "./fps-forest-scene.ts";
import { appendWildernessGeometry } from "./wilderness-geometry.ts";
import { appendCriticalSiteGeometry } from "./site-geometry.ts";
import { buildTile } from "./geometry.ts";
import { confirmMerchantVergeTerrain } from "./merchant-verge.ts";
import { confirmRing14FlowerTerrain } from "./ring14-planter-flowers.ts";
import { isGeometryLayer } from "./geometry-core.ts";
import { convertTileGeometryToEnu } from "./render-frame.ts";
import { refineTileSurfacePresentation } from "./surface-refinement.ts";
import { rebuildNaturalSurface, NATURAL_MESH_LIMITS } from "./natural-surface-mesh.ts";
import { WORLD_SEED } from "./config.ts";
import { foundationCache } from "./foundation-cache.ts";
import { naturalSurfacePilotVersion,readNaturalSurfaceFoundation } from "./natural-surface-foundation.ts";
import { buildVegetationGeometry } from "./vegetation-render.ts";
import { tileJobKey, type TileJob } from "./streaming-coverage.ts";
import { continuityTelemetry, registerContinuityPatch } from "./continuity-runtime.ts";
import { loadAssetMeshes } from "./asset-meshes.ts";
// Loaded only when a worker receives its first real terrain tile. A worker
// processing resident-only Simulation facts does not load expensive mesh,
// lighting, wilderness, vegetation or optional model modules.
const emptyTerrain = { positions:new Float32Array(), normals:new Float32Array(),
  colors:new Uint8Array(), indices:new Uint32Array() };

export async function renderTileJob(job: TileJob, started: number) {
  const tile = job.tile, jobKey = tileJobKey(job);
  try {
    let base: ReturnType<typeof buildTile>, natural = {
      replaced:false,leaves:0,samples:0,surfaceVertices:0,cpuScratchBytesEstimated:0,
      waterBoundary4: undefined as boolean | undefined,
    };
    let baseMs: number;
    let naturalMs: number | undefined, surfaceRefinementMs: number | undefined;
    let naturalFoundationSource:"generated"|"persisted"|undefined;
    if (job.kind === 'detail') {
      // Adaptive SEED surface work does not use optional mesh models. Compute
      // it while the asset fetches are in flight instead of serially waiting
      // for nine GLBs before starting the first ground tile.
      registerContinuityPatch(tile.minX+tile.size/2,tile.minZ+tile.size/2);
      const naturalStarted = performance.now();
      const swamp=prepareReleasedNativeSwampPigment(tile); // one bounded canonical fine receipt for both possible ground paths
      const version=naturalSurfacePilotVersion(tile);
      // A non-replacement is never recorded. Preserve the existing original
      // geometry branch, side effects, and all post-generation refinements.
      const generated=()=>rebuildNaturalSurface(tile,emptyTerrain,swamp);
      const cached=version?await readNaturalSurfaceFoundation(foundationCache(),WORLD_SEED,tile,swamp,generated,version):undefined;
      const proposed=cached?.receipt??generated();
      naturalFoundationSource=cached?.source;
      naturalMs = performance.now() - naturalStarted;
      natural = proposed;
      // All actual detail structures still consume the complete exact Blender
      // registry (or unchanged procedural fallback), never a partial asset set.
      await meshAssetsReady;
      const buildStarted = performance.now();
      base = buildTile(tile, {
        skipBaseTerrain: proposed.replaced,
        swamp,
        fpsFoliage:true,
        includeResidenceInteriorSources: job.includeResidenceInteriorSources,
      });
      baseMs = performance.now()-buildStarted;
      if (proposed.replaced) base.terrain = proposed.geometry;
    } else {
      const buildStarted = performance.now();
      base = buildTile(tile, {terrainOnly:true});
      baseMs = performance.now()-buildStarted;
    }
    const refinementStarted = performance.now();
    const data = job.kind === 'detail'
      ? refineTileSurfacePresentation(tile,base,natural.replaced,natural.waterBoundary4) : base;
    if (job.kind === 'detail') surfaceRefinementMs = performance.now() - refinementStarted;
    const groundDone = performance.now();
    let vegetation;
    if(job.kind==='detail'){
      // Both visual layers use one exact SEED query. Do not regenerate the same
      // isolated features or fine-tree patch list to build the FPS presentation.
      if (tile.size <= 256) {
        const features=vegetationForTile(tile),forest=forestCoverForTile(tile);
        vegetation=buildVegetationGeometry(tile,{features,forest:forest.patches});
        const mid=buildFpsForestGeometry(tile,forest,true,tile.size<=8?"mid":"proxy",undefined,false,features);
        if (mid) data.fpsMidNature=mid.geometry;
      } else vegetation=buildVegetationGeometry(tile);
      data.nature=vegetation.geometry;
      const patches=fpsForestCoverForTile(tile).patches;
      if(patches.length)data.fpsDistantCanopy=buildFpsLeafyForestPilot(tile,patches,"proxy");
    }
    if(job.kind==='detail'){ appendCriticalSiteGeometry(tile,data); appendWildernessGeometry(tile,data); appendNativeBorderTower(tile,data); appendNativeBorderGateFrame(tile,data); }
    const precision = convertTileGeometryToEnu(tile, data), transfer: Transferable[] = [];
    if(job.kind==='detail'){
      confirmMerchantVergeTerrain(tile,data,natural.surfaceVertices);
      confirmRing14FlowerTerrain(tile,data,natural.surfaceVertices);
    }
    if(job.kind==="detail"&&tile.size===2){
      const empty=issueInspectionEmptyOceanReceipt(tile,data,natural.surfaceVertices,natural.replaced);
      if(empty)data.inspectionEmptyOcean=empty;
    }
    for (const g of Object.values(data)) {
      if (!isGeometryLayer(g)) continue;
      transfer.push(g.positions.buffer,g.normals.buffer,g.colors.buffer,g.indices.buffer);
      if (g.uvs) transfer.push(g.uvs.buffer);
      if (g.forestCoarseTint) transfer.push(g.forestCoarseTint.buffer);
      if (g.leafSway) transfer.push(g.leafSway.buffer);
      if (g.leafyWind) transfer.push(g.leafyWind.buffer);
      if (g.leafyDensityEnds) transfer.push(g.leafyDensityEnds.buffer);
    }
    if(data.inspectionRing14Contact)transfer.push(data.inspectionRing14Contact.stock.buffer);
    if(data.inspectionCornGroundCrateContact)
      for(const {stock} of data.inspectionCornGroundCrateContact.spans)transfer.push(stock.buffer);
    for (const glow of data.nightGlowByBuilding ?? []) {
      for(const g of [glow.geometry,glow.interiorGeometry]){
        if(!g)continue;
        transfer.push(g.positions.buffer,g.normals.buffer,g.colors.buffer,g.indices.buffer);
        if(g.uvs)transfer.push(g.uvs.buffer);
      }
    }
    let dogSurvey;
    if(job.kind==="detail"&&job.dogSurveyHomes?.length){
      // Only annotate an already queued detail job. A survey failure must not
      // prevent the native scenery from reaching the renderer.
      try{
        const {packDogTileSurvey,dogSurveyTransfer}=await import("./dog-stream-survey.ts");
        dogSurvey=packDogTileSurvey(tile,data,job.dogSurveyHomes);
        if(dogSurvey)transfer.push(...dogSurveyTransfer(dogSurvey));
      }catch {dogSurvey=null;}
    }
    self.postMessage({tile,data,precision,kind:job.kind,jobKey,vegetation:vegetation?.telemetry,continuity:continuityTelemetry(),
      ...(dogSurvey?{dogSurvey}:{}),
      timing:{baseMs,groundRefinementMs:groundDone-started-baseMs,naturalMs,surfaceRefinementMs,
        decorationMs:performance.now()-groundDone,totalMs:performance.now()-started},
      natural:{replaced:natural.replaced,leaves:natural.leaves,samples:natural.samples,
        surfaceVertices:natural.surfaceVertices,cpuScratchBytesEstimated:naturalFoundationSource==="persisted"?0:natural.cpuScratchBytesEstimated,
        ...(naturalFoundationSource?{foundationSource:naturalFoundationSource}:{})}}, {transfer});
  } catch(error){self.postMessage({tile,kind:job.kind,jobKey,error:String(error)});}
}

// Detail geometry still waits for the exact complete Blender registry. A
// resident-only worker never fetches optional GLBs unnecessarily.
const meshAssetsReady = loadAssetMeshes().catch(() => undefined);

