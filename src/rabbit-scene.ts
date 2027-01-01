import type {WildlifeReactionResolver,WildlifeReactionState} from "./wildlife-player-proximity.ts";
import * as pc from "playcanvas";
import { parseGlb, type AssetMesh } from "./asset-meshes.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, greatCircleDistance, lonLatToSource, sourceToLonLat, wrapSourceX, type LonLat } from "./planet.ts";
import { RABBIT_POSES } from "./rabbit-pose.ts";
import { RABBIT_HERO_VISUAL_POSES, rabbitVisualMesh, rabbitVisualPoseForState, rabbitVisualBase, type RabbitVisualPose } from "./rabbit-idle-visual.ts";
import {certifiedKerranRabbitFocusRoute,hasKerranRabbitFocusRoute,existingRabbitForageRoute,rabbitForageIntentAt,rabbitForageStateAt,rabbitStateOnCertifiedRoute,type RabbitForageState,type RabbitForageRoute} from "./rabbit-forage-state.ts";
import type {Rabbit} from "./rabbit-warren.ts";
import type {createLocalRabbitCertificateQueue} from "./local-rabbit-certificate-queue.ts";
import { createRabbitSceneQuery, RABBIT_VISIBLE_LIMIT } from "./rabbit-scene-query.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import { seededRabbitWarrenAt } from "./world-rabbit-warrens.ts";
import {inFocusAdmissionArea,type FocusFootprint} from "./focus-locomotion.ts";
import {trackRabbitForage} from "./rabbit-forage-focus.ts";

type Observation=Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>;
/** Caller provides a current, authoritative real-player/NPC LOS target, relative to native heading. */
export type RabbitGazeResolver=(rabbit:Readonly<RabbitForageState>)=>number|undefined;
type Carry=Readonly<{origin:{x:number;z:number};walk:ReturnType<typeof trackRabbitForage>}>;
const metre=CANONICAL_METRES_PER_SOURCE_UNIT;
const project=(p:{x:number;z:number},origin:{x:number;z:number})=>({
  eastM:wrapSourceX(p.x-origin.x)*metre,northM:(origin.z-p.z)*metre,
});
function areaAt(camera:Observation|undefined,origin:Carry["origin"],extentM:number){
  if(!camera)return;
  const area={...camera.shape,origin:project(camera,origin)};
  const margin=area.exitBufferM-area.entryBufferM+extentM;
  return inFocusAdmissionArea({eastM:0,northM:0},area,margin)?area:undefined;
}
function areaFor(camera:Observation|undefined,carried:Carry){return areaAt(camera,carried.origin,carried.walk.extentM);}

const urls = {
  hero: new URL("./models/rabbit_hero.glb", import.meta.url).href,
  close: new URL("./models/rabbit_close.glb", import.meta.url).href,
};
type Tier = keyof typeof urls;
const schedule = (run: () => void) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 750 });
  else setTimeout(run, 40);
};

async function readMesh(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw Error(`Rabbit asset failed: ${response.status}`);
  return parseGlb(await response.arrayBuffer());
}
function geometryFromAsset(device: pc.GraphicsDevice, source: AssetMesh) {
  const points = new Float32Array(source.indices.length * 3), normals = new Float32Array(points.length),
    rgba = new Uint8Array(source.indices.length * 4);
  const linearToSrgb = (v: number) => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055));
  const a = new pc.Vec3(), b = new pc.Vec3(), c = new pc.Vec3(), normal = new pc.Vec3();
  const pointAt = (v: pc.Vec3, i: number) => v.set(points[i], points[i + 1], points[i + 2]);
  for (let t = 0; t < source.triangles; t++) {
    for (let j = 0; j < 3; j++) {
      const i = t * 3 + j, p = source.indices[i] * 3;
      points.set(source.positions.subarray(p, p + 3), i * 3);
      const [r, g, b] = source.colors.subarray(t * 3, t * 3 + 3);
      rgba.set([linearToSrgb(r / 255), linearToSrgb(g / 255), linearToSrgb(b / 255), 255], i * 4);
    }
    const p = t * 9;
    pointAt(a, p); pointAt(b, p + 3).sub(a); pointAt(c, p + 6).sub(a);
    normal.cross(b, c).normalize();
    for (let j = 0; j < 3; j++) normals.set([normal.x, normal.y, normal.z], p + j * 3);
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(points);
  mesh.setNormals(normals);
  mesh.setColors32(rgba);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

export async function createRabbitScene(app: pc.AppBase, parent: pc.Entity, frame: LocalRenderFrame, animalFocusPreview=false, nativeQueue?:()=>ReturnType<typeof createLocalRabbitCertificateQueue>|undefined) {
  const cpu = await Promise.all([readMesh(urls.hero), readMesh(urls.close)]);
  const device = app.graphicsDevice, material = new pc.StandardMaterial(), root = new pc.Entity("Wildlife: rabbits");
  material.diffuse = new pc.Color(1, 1, 1);
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.specular = new pc.Color(.02, .02, .02);
  material.cull = pc.CULLFACE_BACK;
  material.update();
  const format = pc.VertexFormat.getDefaultInstancingFormat(device);
  type MeshTier = { mesh: pc.Mesh; instance: pc.MeshInstance; entity: pc.Entity; triangles: number };
  type PoseBatch = { matrices: Float32Array; buffer: pc.VertexBuffer; count: number;
    tiers: {hero:MeshTier;close?:MeshTier} };
  const poses: Partial<Record<RabbitVisualPose,PoseBatch>> = {};
  function batchFor(pose:RabbitVisualPose) {
    const existing=poses[pose];
    if(existing)return existing;
    const matrices = new Float32Array(RABBIT_VISIBLE_LIMIT * 16),
      buffer = new pc.VertexBuffer(device, format, RABBIT_VISIBLE_LIMIT, { usage: pc.BUFFER_DYNAMIC, data: matrices });
    function meshFor(level:Tier,model:AssetMesh):MeshTier {
      const mesh = geometryFromAsset(device, rabbitVisualMesh(model, pose)),
        entity = new pc.Entity(`Rabbits · ${level} · ${pose}`),
        instance = new pc.MeshInstance(mesh, material);
      instance.setInstancing(buffer, false);
      entity.addComponent("render", { meshInstances: [instance], layers: [pc.LAYERID_WORLD],
        castShadows: false, receiveShadows: true });
      entity.enabled = false;
      root.addChild(entity);
      return { mesh, instance, entity, triangles:model.triangles };
    }
    // The two legacy batches retain both tiers. The five additional keys
    // are created only on first actual hero admission; no close variants.
    const hero=meshFor("hero",cpu[0]);
    const close=pose==="rest"||pose==="forage"?meshFor("close",cpu[1]):undefined;
    return poses[pose]={matrices,buffer,count:0,tiers:{hero,close}};
  }
  for(const pose of RABBIT_POSES)batchFor(pose);
  const query = createRabbitSceneQuery(seededRabbitWarrenAt, schedule);
  root.enabled = false;
  parent.addChild(root);
  const matrix = new pc.Mat4(), position = new pc.Vec3(), rotation = new pc.Quat(),
    scale = new pc.Vec3(elevationToRenderY(1), elevationToRenderY(1), elevationToRenderY(1));
  let focus: LonLat | null = null, visible: readonly RabbitForageState[] = [], previousRevision = -1,
    rebase = -1, tier: Tier = "close", tick = -1, disposed = false,
    actions: readonly RabbitVisualPose[] = [], extraSignature="";
  const kFocus=animalFocusPreview&&hasKerranRabbitFocusRoute;
  let previousCamera:Observation|undefined,movementTick=0;
  const movement=new Map<string,Carry>();
  const adopted=new Map<string,RabbitForageRoute>();
  let lastQueue:ReturnType<typeof createLocalRabbitCertificateQueue>|undefined,lastQueueVersion=-1,lastQueueRevision=-1;
  const reactions=new Map<string,WildlifeReactionState>();let previousReactionVisual="";
  function advance(tick:number,observed?:Observation){
    movementTick=Math.max(movementTick,tick);
    for(const [code,carried] of movement){
      carried.walk.step(movementTick,areaFor(previousCamera,carried));
      if(!areaFor(observed,carried)&&carried.walk.matchesNative())movement.delete(code);
    }
    previousCamera=observed;
  }
  app.once("destroy", () => {
    disposed = true;
    query.request(null);nativeQueue?.()?.update(null,[]);adopted.clear();
    root.destroy();
    for (const pose of RABBIT_HERO_VISUAL_POSES) {
      const batch=poses[pose];if(!batch)continue;
      batch.tiers.hero.mesh.destroy();batch.tiers.close?.mesh.destroy();
      batch.buffer.destroy();
    }
    material.destroy();
  });
  return {
    clearFocus(tick:number){advance(tick);},
    update(enabled: boolean, sourceX: number, sourceZ: number, halfHeightM: number, fantasyTick: number,
      supplemental:readonly Rabbit[]=[],observed?:Observation,react?:WildlifeReactionResolver,gaze?:RabbitGazeResolver) {
      if (disposed) return;
      const camera=animalFocusPreview?observed:undefined;
      advance(fantasyTick,camera);
      if ((!enabled&&!camera) || halfHeightM >= 80) {
        if (focus) query.request(null);
        nativeQueue?.()?.update(null,[]);lastQueueRevision=-1;adopted.clear();
        focus = null; visible = []; actions = []; extraSignature=""; root.enabled = false;
        return;
      }
      const point = sourceToLonLat(sourceX, sourceZ), wanted: Tier = halfHeightM < 20 ? "hero" : "close",
        nextExtraSignature=supplemental.map(r=>r.code).join("|"),
        moved = !focus || greatCircleDistance(focus, point) >= 2,
        changed = moved || wanted !== tier || previousRevision !== query.revision || rebase !== frame.stats.rebases ||
          nextExtraSignature!==extraSignature;
      extraSignature=nextExtraSignature;
      if (moved) { focus = point; query.request(point); }
      query.step();
      const queue=nativeQueue?.(),members=query.members();
      const queueChanged=!!queue&&(queue!==lastQueue||lastQueueVersion!==queue.version);
      if(queue&&(moved||queueChanged||lastQueueRevision!==query.revision)){
        // Existing legacy route owners keep their certified movement; no new simultaneous lane in that warren.
        queue.update(point,query.warrens().filter(w=>!w.rabbits.some(r=>existingRabbitForageRoute(r))));
        lastQueue=queue;lastQueueRevision=query.revision;lastQueueVersion=queue.version;
      }
      const ids=new Set(members.map(r=>r.code));
      for(const id of adopted.keys())if(!ids.has(id)&&!movement.has(id))adopted.delete(id);
      function routeFor(member:Rabbit){
        const legacy=kFocus?certifiedKerranRabbitFocusRoute(member):null;if(legacy)return legacy;
        if(existingRabbitForageRoute(member))return null;
        const old=adopted.get(member.code);if(old)return old;
        const proposed=queue?.lookup(member);if(!proposed)return null;
        const prior=visible.find(r=>r.code===member.code);
        // Never teleport a currently rendered rabbit to a late mid-cycle route.
        // A newly entering rabbit or one at its native home is safe to adopt.
        if(prior&&(reactions.has(member.code)||rabbitForageIntentAt(member,proposed,fantasyTick).portion!==0||
          greatCircleDistance(prior.position,member.position)>1e-7))return null;
        adopted.set(member.code,proposed);return proposed;
      }
      if(camera) for(const member of members){
        if(movement.has(member.code))continue;
        const route=routeFor(member);
        if(!route)continue;
        const origin=lonLatToSource(member.position.lon,member.position.lat);
        const projectPosition=(p:LonLat)=>project(lonLatToSource(p.lon,p.lat),origin);
        const a=projectPosition(route.knots[0]),b=projectPosition(route.knots.at(-1)!);
        const extent=Math.max(Math.hypot(a.eastM,a.northM),Math.hypot(b.eastM,b.northM));
        // No walking cursor for a legal route that cannot enter the buffer.
        if(!areaAt(camera,origin,extent))continue;
        const walk=trackRabbitForage(member,route,movementTick,projectPosition);
        movement.set(member.code,{origin,walk});
      }
      // A native certificate can arrive while the evidence clock is pinned.
      // Process that edge once; do not require the player or clock to move.
      if (!changed && !queueChanged && fantasyTick === tick && enabled) return;
      const localRoutes=new Map(members.map(member=>[member.code,routeFor(member)]));
      tick = fantasyTick;
      reactions.clear();const reactRabbit=(base:RabbitForageState)=>{
        const r=react?.("rabbit",base.code,base.position);if(!r)return base;reactions.set(base.code,r);
        return {...base,position:r.position,yaw:(180-r.bearing*180/Math.PI+360)%360,phase:"home" as const,action:"rest" as const};
      };
      const existing=query.visibleAt(point,tick,member=>{
        const actual=movement.get(member.code)?.walk.read();
        const route=localRoutes.get(member.code)??null;
        return reactRabbit(actual??(route?rabbitStateOnCertifiedRoute(member,tick,route):rabbitForageStateAt(member,tick)));
      },member=>!queue?.hydrating(member)||visible.some(previous=>previous.code===member.code));
      const current=supplemental.length===0?existing:
        [...new Map([...existing,...supplemental.map(r=>reactRabbit(rabbitForageStateAt(r,tick,null)))].map(r=>[r.code,r])).values()]
          .map(r=>({r,d:greatCircleDistance(r.position,point)})).filter(q=>q.d<=90)
          .sort((a,b)=>a.d-b.d||a.r.code.localeCompare(b.r.code)).slice(0,RABBIT_VISIBLE_LIMIT).map(q=>q.r);
      if(!enabled){visible=[];actions=[];root.enabled=false;tick=-1;return;}
      const next = current.map(rabbit=>{
        const canAnimate=wanted==="hero"&&!reactions.has(rabbit.code)&&greatCircleDistance(point,rabbit.position)<20;
        const relative=canAnimate&&rabbit.phase==="home"&&rabbit.action==="rest"?gaze?.(rabbit):undefined;
        return rabbitVisualPoseForState(rabbit,tick,wanted,canAnimate,relative);
      });
      const reactionVisual=current.map(r=>{const a=reactions.get(r.code);return a?`${r.code}/${a.reaction}/${a.moving}`:"";}).join("|");
      const sameVisual=!changed&&reactionVisual===previousReactionVisual&&current.length===visible.length&&current.every((r,i)=>{
        const p=visible[i];return p.code===r.code&&p.yaw===r.yaw&&p.position.lon===r.position.lon&&
          p.position.lat===r.position.lat&&p.position.elevation===r.position.elevation&&actions[i]===next[i];
      });
      previousReactionVisual=reactionVisual;visible=current;
      if(sameVisual)return;
      actions = next;
      tier = wanted;
      previousRevision = query.revision;
      rebase = frame.stats.rebases;
      for (const pose of RABBIT_HERO_VISUAL_POSES) {const batch=poses[pose];if(batch)batch.count=0;}
      for (const [i, rabbit] of visible.entries()) {
        const p = lonLatToSource(rabbit.position.lon, rabbit.position.lat),
          ground = frame.sourceToRender(p.x, p.z, rabbit.position.elevation);
        const r=reactions.get(rabbit.code),hop=r?.moving?Math.abs(Math.sin(r.travelledM*Math.PI/.48))*.10:0;
        position.set(ground.x, ground.y+elevationToRenderY(hop), ground.z);
        rotation.setFromEulerAngles(0,rabbit.yaw,0);
        const batch = batchFor(actions[i]);
        batch.matrices.set(matrix.setTRS(position, rotation, scale).data, batch.count++ * 16);
      }
      root.enabled = visible.length > 0;
      for (const pose of RABBIT_HERO_VISUAL_POSES) {
        const batch=poses[pose];if(!batch)continue;
        if (batch.count) batch.buffer.setData(batch.matrices);
        const hero=tier==="hero"?batch.count:0,close=tier==="close"?batch.count:0;
        batch.tiers.hero.entity.enabled=hero>0;
        batch.tiers.hero.instance.instancingCount=hero;
        if(batch.tiers.close){
          batch.tiers.close.entity.enabled=close>0;
          batch.tiers.close.instance.instancingCount=close;
        }
      }
    },
    evidence() {
      let rest=0,forage=0;
      if(root.enabled)for(const pose of RABBIT_HERO_VISUAL_POSES){
        const count=poses[pose]?.tiers[tier]?.instance.instancingCount??0;
        if(rabbitVisualBase(pose)==="rest")rest+=count;else forage+=count;
      }
      return { tier, triangles: poses.rest!.tiers[tier]!.triangles,
        instances: root.enabled ? visible.length : 0,
        renderedPoses: {rest,forage},
        layer: pc.LAYERID_WORLD,
        forageCertified:query.routesCertified, dynamicForageCertified:adopted.size, kFocusCertified:kFocus, rabbits:visible.map((r,i)=>({...r,visualPose:actions[i],...reactions.get(r.code)?{reaction:reactions.get(r.code)!.reaction}:{}})) };
    },
  };
}
