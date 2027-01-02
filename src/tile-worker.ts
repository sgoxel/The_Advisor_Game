import type {WolfAuthorityJob} from "./wolf-authority-job.ts";
import type {RabbitAuthorityJob} from "./rabbit-native-authority-job.ts";
import type { TileJob } from "./streaming-coverage.ts";
import type { ResidentQueryJob } from "./resident-query.ts";

// Report readiness before loading optional terrain/mesh modules. On a
// resident-only worker, expensive render imports never run. The same worker
// may still render any later tile through its unchanged canonical renderer.
let residentSimulation: Promise<{
  simulation: import("./simulation.ts").LazySimulation;
  beginResidentRouteProbes: typeof import("./simulation.ts").beginResidentRouteProbes;
  endResidentRouteProbes: typeof import("./simulation.ts").endResidentRouteProbes;
}> | undefined;
let tileRendererReady: Promise<typeof import("./tile-render-worker.ts")> | undefined;
let foundationReady: Promise<void> | undefined;
function prepareWorkerFoundation(){
  return foundationReady ??= import("./world-worker-foundation.ts").then(module=>module.prepareWorldWorkerFoundation());
}

self.onmessage = async (event: MessageEvent<TileJob | ResidentQueryJob | WolfAuthorityJob | RabbitAuthorityJob>) => {
  if(event.data.kind==="wolf-authority"){
    const task=event.data,started=performance.now();
    try{
      await prepareWorkerFoundation();
      if(task.phase==="rabbit-nominate"||task.phase==="rabbit-certify"){
        const {runRabbitAuthority}=await import("./rabbit-native-authority-worker.ts");
        self.postMessage(await runRabbitAuthority(task));
      }else{
        const {runWolfAuthority}=await import("./wolf-authority-worker-logic.ts");
        self.postMessage(runWolfAuthority(task));
      }
    }catch(error){
      self.postMessage({kind:"wolf-authority",ticket:task.ticket,seed:"",result:null,workerMs:performance.now()-started,error:String(error)});
    }
    return;
  }
  if (event.data.kind === "residents") {
    const job = event.data, started = performance.now(), workerReceiveEpochMs = performance.timeOrigin + started;
    try {
      // One observation-only start notice. The main thread can measure its
      // receipt against its OWN send clock without comparing worker epochs.
      self.postMessage({ kind:"resident-started", id:job.id, shard:job.shard?.index,
        mainSentEpochMs:job.mainSentEpochMs });
      await prepareWorkerFoundation();
      const { places, nearbyPlaces } = await import("./geography.ts"),
        place = places.find(place => place.code === job.placeCode);
      if (!place) throw new Error("Unknown resident settlement");
      // Exact same immutable settlement candidate prefilter used by
      // LazySimulation.focusedResidents. A wilderness view with ZERO matching
      // SEED settlements in the original focused country cannot return residents, and must not cold
      // initialize the entire 22,800-person Simulation/routine index merely
      // to return the empty list. No camera/SEED/actor facts are substituted.
      const phases = { candidateLookupMs: 0, foundationMs: 0, doorMs: 0, scheduleMs: 0, overnightRiskMs: 0, overnightStopsMs: 0, overnightRoutesMs: 0, groundingMs: 0, evaluated: 0 };
      if (!nearbyPlaces(job.x, job.z).some(candidate =>
        candidate.continent === place.continent && candidate.country === place.country)) {
        const completedAt = performance.now();
        self.postMessage({ kind: "residents", id: job.id, shard: job.shard?.index,
          residents: [], query: { settlements: 0, candidateResidents: 0, evaluatedResidents: 0, returnedResidents: 0 },
          residentTiming: { preparationMs: completedAt - started, queryMs: 0, indexBuildMs: 0,
            ...phases, mainSentEpochMs: job.mainSentEpochMs, workerReceiveEpochMs,
            workerSendEpochMs: performance.timeOrigin + completedAt } });
        return;
      }
      residentSimulation ??= import("./simulation.ts").then(module => ({
        simulation: new module.LazySimulation(),
        beginResidentRouteProbes: module.beginResidentRouteProbes,
        endResidentRouteProbes: module.endResidentRouteProbes,
      }));
      const { simulation, beginResidentRouteProbes, endResidentRouteProbes } = await residentSimulation;
      const preparedAt = performance.now();
      simulation.setFocus(place);
      simulation.advance(job.tick);
      const requestedAuthority=job.authority;
      let authority:ReturnType<typeof import("./resident-main-provenance.ts").decodeResidentWorkerAuthority>=null;
      if(requestedAuthority&&job.shard){
        const {WORLD_SEED,WORLD_FOUNDATION_VERSION}=await import("./config.ts");
        const owners=simulation.residentProvenanceOwners(job.x,job.z,job.radius,simulation.activeCountry);
        if(owners){
          const {decodeResidentWorkerAuthority}=await import("./resident-main-provenance.ts");
          authority=decodeResidentWorkerAuthority(requestedAuthority,{campaignId:requestedAuthority.campaignId,seed:WORLD_SEED,
            foundation:WORLD_FOUNDATION_VERSION,epoch:requestedAuthority.epoch,revision:requestedAuthority.revision,
            jobId:job.id,viewKey:job.key,tick:job.tick,shard:job.shard,owners});
        }
      }
      const authorityUsed=authority!==null;
      // Optional instrumentation only in resident worker queries; zero
      // influence on canonical positions, routing or authoritative results.
      // Count only this synchronous resident query. Always clear the observer
      // even if a worker query fails; no mutable counter can affect decisions.
      const routeProbes = job.routeProbes === true ? beginResidentRouteProbes() : undefined;
      const residents = (() => {
        try {
          return simulation.focusedResidents(job.x, job.z, job.radius, job.limit, job.shard, job.actors === true, phases,
            first => self.postMessage({ kind: "resident-first-fact", id: job.id, shard: job.shard?.index, authorityUsed, resident: first }),
            job.actors === true ? batch => self.postMessage({
              kind: "resident-progress", id: job.id, shard: job.shard?.index, authorityUsed, residents: batch,
            }) : undefined,
            // A first look spends a small budget so the player sees people sooner;
            // later warm queries of the same view fill the street in.
            job.actorBudget,authority??undefined);
        } finally { if (routeProbes) endResidentRouteProbes(); }
      })();
      const completedAt = performance.now(), workerSendEpochMs = performance.timeOrigin + completedAt;
      self.postMessage({ kind: "residents", id: job.id, shard: job.shard?.index, residents, query: simulation.stats.query,authorityUsed,
        residentTiming: { preparationMs: preparedAt - started, queryMs: completedAt - preparedAt,
          indexBuildMs: simulation.residentIndexBuildMs, ...phases, authorityUsed,routeProbes,
          mainSentEpochMs: job.mainSentEpochMs, workerReceiveEpochMs, workerSendEpochMs } });
    } catch (error) { self.postMessage({ kind: "residents", id: job.id, error: String(error) }); }
    return;
  }
  const job = event.data, started = performance.now();
  try {
    await prepareWorkerFoundation();
    tileRendererReady ??= import("./tile-render-worker.ts");
    // Include first-use module initialization in the original end-to-end
    // worker tile duration; do not manufacture an apparent p95 speedup.
    await (await tileRendererReady).renderTileJob(job, started);
  } catch (error) {
    // Include the same stable key even if the renderer module itself fails.
    // No failed tile is allowed to silently occupy an admission slot.
    self.postMessage({ tile:job.tile, kind:job.kind,
      jobKey:job.kind === "coverage" ? `coverage/${job.tile.key}` : job.tile.key,
      error:String(error) });
  }
};
// Report the actual clock module's fixed epoch before offering this worker to
// the pool. This is a cheap import, with no terrain or renderer dependency.
void Promise.all([import("./config.ts"),import("./clock.ts")]).then(([config,clock])=>{
  const identity=config.workerIdentityFromName(config.workerScopeName());
  self.postMessage({kind:"worker-seed",seed:config.WORLD_SEED,epochMs:clock.ACTIVE_EPOCH_MS,
    explicitEpoch:identity?.epochMs!==undefined});
  self.postMessage({ready:true});
});
