import * as pc from "playcanvas";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED, workerNameForSeed } from "./config.ts";
import { GAZELLE_TERRITORY_LEVEL, gazelleStateAt, type GazelleHerd, type Gazelle } from "./gazelle-herd.ts";
import { gazelleModel, type GazellePose, type GazelleTier } from "./gazelle-model.ts";
import { canonicalCell, greatCircleDistance, lonLatToSource, sourceToLonLat, type LonLat } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import type { GazelleLookup, GazelleLookupResult } from "./gazelle-worker.ts";

const LIMIT = 8;
const cacheLimit = 12;
const modelKeys = (["hero","close"] as const).flatMap(tier => (["upright","graze"] as const).map(pose => ({tier,pose})));
const cellId = (point: LonLat) => canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id;

/** Camera schedules a bounded read of territory state, never owns it. Only
 * resolved animals within the detail band draw or allocate model buffers. */
export function createGazelleScene(app: pc.AppBase, parent: pc.Entity, frame: LocalRenderFrame) {
  const device = app.graphicsDevice, root = new pc.Entity("Wild fauna: gazelles"), material = new pc.StandardMaterial(),
    cache = new Map<string, GazelleHerd | null>(),
    size = elevationToRenderY(1), scale = new pc.Vec3(size,size,size), pos = new pc.Vec3(), rot = new pc.Quat(), mat = new pc.Mat4();
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.specular = new pc.Color(.02,.02,.02); material.update();
  root.enabled = false;
  parent.addChild(root);
  function part(tier: GazelleTier, pose: GazellePose) {
    const data = gazelleModel(tier,pose), mesh = new pc.Mesh(device);
    mesh.setPositions(data.positions);
    mesh.setNormals(pc.calculateNormals(data.positions, Uint16Array.from({length:data.positions.length/3},(_,i)=>i)));
    mesh.setColors32(data.colors);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const matrix = new Float32Array(LIMIT*16), buffer = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device),
      LIMIT,{data:matrix,usage:pc.BUFFER_DYNAMIC}), instance = new pc.MeshInstance(mesh,material),
      entity = new pc.Entity(`Gazelle · ${tier} · ${pose}`);
    instance.setInstancing(buffer,false);
    entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
    entity.enabled = false;
    root.addChild(entity);
    return {tier,pose,mesh,buffer,matrix,instance,entity,triangles:data.triangles,count:0};
  }

  let desired: {id:string; focus:LonLat} | null = null, worker: Worker | undefined,
    pending: string | null = null, workerFailed = false, dirty = false, completedSeed: string | null = null,
    x0 = NaN, z0 = NaN, lookup: LonLat | null = null,
    focusBefore: LonLat | null = null, loaded = false, tick = -1, revision = -1, tier: GazelleTier = "close",
    parts: ReturnType<typeof part>[] = [], animals: ReturnType<typeof describe>[] = [];
  const describe = (member: Gazelle) => ({code:member.code,...gazelleStateAt(member,tick)});
  function stop() {
    workerFailed = true; pending = null; worker?.terminate(); worker = undefined;
  }
  function request(id: string, point: LonLat) {
    if (pending !== null || workerFailed || cache.has(id)) return;
    try {
      if (!worker) {
        worker = new Worker(new URL("./gazelle-worker.ts",import.meta.url),{type:"module",name:workerNameForSeed(WORLD_SEED)});
        worker.onerror = stop;
        worker.onmessage = ({data}: MessageEvent<GazelleLookupResult>) => {
          if (data.id !== pending) return;
          if (data.seed !== WORLD_SEED) { stop(); return; }
          completedSeed = data.seed; pending = null; dirty = true;
          cache.set(data.id,!data.rejected && data.herd?.territory === data.id ? data.herd : null);
          while (cache.size > cacheLimit) cache.delete(cache.keys().next().value!);
        };
      }
      pending = id;
      const message: GazelleLookup = { id, seed: WORLD_SEED, point };
      worker.postMessage(message);
    } catch { stop(); }
  }
  app.once("destroy",()=>{
    stop(); cache.clear();
    root.destroy();
    for(const p of parts){p.mesh.destroy();p.buffer.destroy();}
    material.destroy();
  });
  return {
    update(enabled: boolean,x: number,z: number,halfHeightM: number,fantasyTick: number) {
      if(!enabled || halfHeightM >= 70){
        desired=null; focusBefore=null; root.enabled=false; animals=[];
        return;
      }
      if (!desired || !lookup || x!==x0 || z!==z0) {
        x0=x;z0=z;lookup=sourceToLonLat(x,z);
        const id=cellId(lookup);
        if (desired?.id!==id) { desired={id,focus:lookup}; focusBefore=null; }
      }
      const focus=lookup!, id=desired!.id, wanted:GazelleTier=halfHeightM<20?"hero":"close";
      if(!cache.has(id)){
        root.enabled=false; animals=[];
        request(id,desired!.focus);
        return;
      }
      if(!dirty&&focusBefore&&greatCircleDistance(focusBefore,focus)<.5&&tick===fantasyTick&&revision===frame.stats.rebases&&tier===wanted)return;
      dirty=false; focusBefore=focus; tick=fantasyTick; tier=wanted; revision=frame.stats.rebases;
      animals=(cache.get(id)?.members??[]).filter(m=>greatCircleDistance(m.position,focus)<=55).slice(0,LIMIT).map(describe);
      if(animals.length&&!loaded){parts=modelKeys.map(k=>part(k.tier,k.pose));loaded=true;}
      for(const p of parts)p.count=0;
      for(const animal of animals){
        const batch=parts.find(p=>p.tier===tier&&p.pose===(animal.action==="graze"?"graze":"upright"));
        if(!batch)continue;
        const source=lonLatToSource(animal.position.lon,animal.position.lat),
          ground=frame.sourceToRender(source.x,source.z,animal.position.elevation);
        pos.set(ground.x,ground.y,ground.z);
        rot.setFromEulerAngles(0,animal.yaw,0);
        batch.matrix.set(mat.setTRS(pos,rot,scale).data,batch.count++*16);
      }
      root.enabled=animals.length>0;
      for(const p of parts){
        p.instance.instancingCount=p.count;
        p.entity.enabled=p.count>0;
        if(p.count)p.buffer.setData(p.matrix);
      }
    },
    evidence:()=>({tier,fantasyTick:tick,territory:desired?.id??null,seed:completedSeed,pending,
      registryKnown:desired!==null&&cache.has(desired.id),workerFailed,animals,batches:parts.filter(p=>p.tier===tier)
      .map(p=>({pose:p.pose,triangles:p.triangles,count:root.enabled?p.count:0}))}),
  };
}
