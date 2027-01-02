import {workerNameForActiveCampaign} from "./clock.ts";
import type {WildlifeReactionResolver,WildlifeReactionState} from "./wildlife-player-proximity.ts";
import * as pc from "playcanvas";
import { WORLD_SEED } from "./config.ts";
import { createGazelleSceneQuery, gazelleCellAt, GAZELLE_VISIBLE_LIMIT } from "./gazelle-scene-query.ts";
import { createGazelleContact } from "./gazelle-contact.ts";
import { gazelleModel, gazelleWalkPose, type GazellePose, type GazelleTier } from "./gazelle-model.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, greatCircleDistance, lonLatToSource, sourceToLonLat, wrapSourceX, type LonLat, type CanonicalPosition } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import type { GazelleLookup, GazelleLookupResult } from "./gazelle-worker.ts";
import { inFocusAdmissionArea, type FocusFootprint } from "./focus-locomotion.ts";
import {gazelleStateAt} from "./gazelle-herd.ts";
import { trackGazelleWalk } from "./gazelle-focus.ts";
import {gazelleIdlePoseKey,gazelleIdlePreviewMesh,type GazelleIdleKey} from "./gazelle-idle-preview.ts";
import {gazelleForagePoseKey,gazelleForagePreviewMesh,type GazelleForageKey} from "./gazelle-forage-preview.ts";

type GazelleVisualKey=GazelleIdleKey|GazelleForageKey;
export type GazelleAttentionResolver=(species:"gazelle",code:string,position:CanonicalPosition,bearingRad:number,nowMs:number)=>number|undefined;
export const GAZELLE_VISUAL_SAMPLE_MS=200;
/** Art can only decorate the real stationary authority. A blocked fleeing or
 * recovering animal is not an idle or feeding animal. */
export function gazelleSceneVisualKey(tier:GazelleTier,pose:GazellePose,action:"graze"|"walk"|"rest",
 reacting:boolean,code:string,elapsedS:number,headYawRad=0):GazelleVisualKey|null{
 if(tier!=="hero"||reacting)return null;
 if(action==="graze")return gazelleForagePoseKey(tier,pose,action,code,elapsedS,0);
 // Model local +Z yaw is opposite a canonical north-clockwise bearing.
 if(action==="rest")return gazelleIdlePoseKey(tier,pose,code,elapsedS,0,true,-headYawRad);
 return null;
}

type Observation = Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>;
type Carry = { origin:{x:number;z:number}; walk:NonNullable<ReturnType<typeof trackGazelleWalk>> };
const metre=CANONICAL_METRES_PER_SOURCE_UNIT;
const project=(position:{x:number;z:number},origin:{x:number;z:number})=>({
  eastM:wrapSourceX(position.x-origin.x)*metre,northM:(origin.z-position.z)*metre,
});
function areaFor(camera:Observation|undefined, carried:Carry) {
  if(!camera) return;
  const area={...camera.shape,origin:project(camera,carried.origin)};
  const margin=area.exitBufferM-area.entryBufferM+carried.walk.extentM;
  return inFocusAdmissionArea({eastM:0,northM:0},area,margin)?area:undefined;
}

const LIMIT = GAZELLE_VISIBLE_LIMIT;
const modelKeys = (["hero","close"] as const).flatMap(tier => (["upright","graze"] as const).map(pose => ({tier,pose})));

/** Camera schedules a bounded read of territory state, never owns it. Only
 * resolved animals within the detail band draw or allocate model buffers. */
export function createGazelleScene(app: pc.AppBase, parent: pc.Entity, frame: LocalRenderFrame) {
  const device = app.graphicsDevice, root = new pc.Entity("Wild fauna: gazelles"), material = new pc.StandardMaterial(),
    selection = createGazelleSceneQuery(),
    size = elevationToRenderY(1), scale = new pc.Vec3(size,size,size), pos = new pc.Vec3(), rot = new pc.Quat(), mat = new pc.Mat4();
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.specular = new pc.Color(.02,.02,.02); material.update();
  root.enabled = false;
  parent.addChild(root);
  function part(tier: GazelleTier, pose: GazellePose, visual?:GazelleVisualKey) {
    const data = visual?(visual.startsWith("forage-")?gazelleForagePreviewMesh(visual as GazelleForageKey):gazelleIdlePreviewMesh(visual as GazelleIdleKey)):gazelleModel(tier,pose), mesh = new pc.Mesh(device);
    mesh.setPositions(data.positions);
    mesh.setNormals(pc.calculateNormals(data.positions, Uint16Array.from({length:data.positions.length/3},(_,i)=>i)));
    mesh.setColors32(data.colors);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const matrix = new Float32Array(LIMIT*16), buffer = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device),
      LIMIT,{data:matrix,usage:pc.BUFFER_DYNAMIC}), instance = new pc.MeshInstance(mesh,material),
      entity = new pc.Entity(`Gazelle · ${tier} · ${visual??pose}`);
    instance.setInstancing(buffer,false);
    entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
    entity.enabled = false;
    root.addChild(entity);
    return {tier,pose,visual,mesh,buffer,matrix,instance,entity,triangles:data.triangles,count:0};
  }

  let desired: string | null = null, worker: Worker | undefined,
    pending: string | null = null, workerFailed = false, dirty = false, completedSeed: string | null = null,
    x0 = NaN, z0 = NaN, lastRadius = NaN, lookup: LonLat | null = null,
    focusBefore: LonLat | null = null, loaded = false, tick = -1, revision = -1, tier: GazelleTier = "close",
    contact: ReturnType<typeof createGazelleContact> | undefined,
    parts: ReturnType<typeof part>[] = [], animals: ReturnType<typeof selection.visible> = [];
  let previousCamera:Observation|undefined, movementTick=0;
  const movement=new Map<string,Carry>();
  const reactions=new Map<string,WildlifeReactionState>();
  let visualSlot=-1;
  // At most the existing eight visible animals. Shared immutable shape keys
  // outlive only their cached draw batch, never animal ownership or position.
  const visualByCode=new Map<string,GazelleVisualKey>();
  const displayedVisuals=new Map<string,GazelleVisualKey>();
  const resetVisuals=()=>{visualSlot=-1;visualByCode.clear();displayedVisuals.clear();};
  function advance(nextTick:number,focus?:Observation) {
    movementTick=Math.max(movementTick,nextTick);
    // Query eviction and draw culling do not own a walking position.
    for(const [code,carried] of movement) {
      carried.walk.step(movementTick,areaFor(previousCamera,carried));
      if(!areaFor(focus,carried)&&carried.walk.matchesNative())movement.delete(code);
    }
    previousCamera=focus;
  }
  const poseFor=(animal:(typeof animals)[number]):GazellePose=>{
    const reaction=reactions.get(animal.code);
    const travelled=reaction?.moving?reaction.travelledM:reaction?undefined:animal.action==="walk"?movement.get(animal.code)?.walk.walkDistanceM():undefined;
    return travelled!==undefined?gazelleWalkPose(travelled):animal.action==="graze"?"graze":"upright";
  };
  function stop() {
    workerFailed = true; pending = null; worker?.terminate(); worker = undefined;
  }
  function request() {
    if (pending !== null || workerFailed) return;
    const next=selection.next();
    if (!next) return;
    const [id,point]=next;
    try {
      if (!worker) {
        worker = new Worker(new URL("./gazelle-worker-bootstrap.ts",import.meta.url),{type:"module",name:workerNameForActiveCampaign()});
        worker.onerror = stop;
        worker.onmessage = ({data}: MessageEvent<GazelleLookupResult>) => {
          if (data.id !== pending) return;
          if (data.seed !== WORLD_SEED) { stop(); return; }
          completedSeed = data.seed; pending = null; dirty = true;
          selection.remember(data.id,!data.rejected ? data.herd : null,data.density);
        };
      }
      pending = id;
      const message: GazelleLookup = { id, seed: WORLD_SEED, point, includeDensity: true };
      worker.postMessage(message);
    } catch { stop(); }
  }
  app.once("destroy",()=>{
    stop(); selection.clear();
    contact?.destroy();
    root.destroy();
    for(const p of parts){p.mesh.destroy();p.buffer.destroy();}
    material.destroy();
  });
  return {
    clearFocus(fantasyTick:number) { advance(fantasyTick); },
    update(enabled: boolean,x: number,z: number,halfHeightM: number,fantasyTick: number,focusArea?:Observation,react?:WildlifeReactionResolver,attention?:GazelleAttentionResolver) {
      advance(fantasyTick,focusArea);
      if((!enabled && !focusArea) || halfHeightM >= 70){
        if (desired!==null) selection.request(null);
        desired=null; focusBefore=null; root.enabled=false; animals=[];resetVisuals();
        return;
      }
      const radius=focusArea?Math.hypot(focusArea.shape.halfWidthM+focusArea.shape.exitBufferM,
        focusArea.shape.halfDepthM+focusArea.shape.exitBufferM):0;
      const queryRadius=focusArea?radius+Math.hypot(wrapSourceX(focusArea.x-x)*metre,(focusArea.z-z)*metre)+2:0;
      if (!desired || !lookup || x!==x0 || z!==z0 || queryRadius!==lastRadius) {
        x0=x;z0=z;lastRadius=queryRadius;lookup=sourceToLonLat(x,z);
        const id=gazelleCellAt(lookup).id;
        if (desired!==id) focusBefore=null;
        desired=id; selection.request(lookup,queryRadius);
      }
      const focus=lookup!, wanted:GazelleTier=halfHeightM<20?"hero":"close";
      request();
      if(focusArea) {
        const center=sourceToLonLat(focusArea.x,focusArea.z);
        for(const member of selection.members()) {
          if(!member.forageWalk||movement.has(member.code)||greatCircleDistance(center,member.position)>radius+2)continue;
          const origin=lonLatToSource(member.position.lon,member.position.lat);
          const walk=trackGazelleWalk(member,movementTick,p=>project(lonLatToSource(p.lon,p.lat),origin));
          if(walk&&areaFor(focusArea,{origin,walk})) movement.set(member.code,{origin,walk});
        }
      }
      // Presentation toggles must take effect even if the fantasy tick and
      // spatial focus are unchanged. Keep the local movement cursor above,
      // but do not re-query or react for a hidden presentation.
      if(!enabled){
        if(root.enabled||animals.length||focusBefore){
          root.enabled=false;animals=[];focusBefore=null;resetVisuals();
        }
        return;
      }
      const now=wanted==="hero"?performance.now():0,slot=Math.floor(now/GAZELLE_VISUAL_SAMPLE_MS);
      const visualDue=wanted==="hero"&&enabled&&animals.length>0&&slot!==visualSlot;
      const baseDue=dirty||!focusBefore||greatCircleDistance(focusBefore,focus)>=.5||tick!==fantasyTick||revision!==frame.stats.rebases||tier!==wanted;
      if(!baseDue&&!visualDue)return;
      // A visual-only refresh must not re-query native actors or invoke the
      // real reaction authority again at the same unchanged simulation tick.
      if(baseDue){
        dirty=false; focusBefore=focus; tick=fantasyTick; tier=wanted; revision=frame.stats.rebases;
        reactions.clear();const nextAnimals=selection.visible(focus,tick,member=>{
          const base=movement.get(member.code)?.walk.read()??gazelleStateAt(member,tick),r=react?.("gazelle",member.code,base.position);
          if(!r)return base;reactions.set(member.code,r);
          return {...base,position:r.position,yaw:(180-r.bearing*180/Math.PI+360)%360,action:r.moving?"walk":"rest"};
        });
        animals=nextAnimals;
      }
      if(tier!=="hero"||!animals.length)resetVisuals();
      else if(slot!==visualSlot){
        visualSlot=slot;visualByCode.clear();
        for(const animal of animals){
          const reacting=reactions.has(animal.code),pose=poseFor(animal);
          const yaw=!reacting&&animal.action==="rest"&&pose==="upright"?
            attention?.("gazelle",animal.code,animal.position,Math.PI-animal.yaw*Math.PI/180,now):undefined;
          const key=gazelleSceneVisualKey(tier,pose,animal.action,reacting,animal.code,slot*GAZELLE_VISUAL_SAMPLE_MS/1000,yaw);
          if(key)visualByCode.set(animal.code,key);
        }
      }
      displayedVisuals.clear();
      if(animals.length&&!loaded){parts=modelKeys.map(k=>part(k.tier,k.pose));contact=createGazelleContact(device,root);loaded=true;}
      contact?.begin();
      for(const p of parts)p.count=0;
      for(const animal of animals){
        const pose=poseFor(animal);
        // A state transition between two visual samples must never reuse the
        // prior stationary animation for a moving/reaction/other-phase animal.
        const cached=tier==="hero"&&!reactions.has(animal.code)?visualByCode.get(animal.code):undefined;
        const visual=cached&&((animal.action==="graze"&&pose==="graze"&&cached.startsWith("forage-"))||
          (animal.action==="rest"&&pose==="upright"&&!cached.startsWith("forage-")))?cached:undefined;
        let batch=parts.find(p=>p.tier===tier&&p.pose===pose&&p.visual===visual);
        if(!batch){batch=part(tier,pose,visual);parts.push(batch);}
        if(visual)displayedVisuals.set(animal.code,visual);
        const source=lonLatToSource(animal.position.lon,animal.position.lat),
          ground=frame.sourceToRender(source.x,source.z,animal.position.elevation);
        pos.set(ground.x,ground.y,ground.z);
        rot.setFromEulerAngles(0,animal.yaw,0);
        mat.setTRS(pos,rot,scale);
        batch.matrix.set(mat.data,batch.count++*16);
        if(animal.contactAllowed)contact?.add(mat);
      }
      root.enabled=animals.length>0;
      contact?.flush();
      for(const p of parts){
        p.instance.instancingCount=p.count;
        p.entity.enabled=p.count>0;
        if(p.count)p.buffer.setData(p.matrix);
      }
    },
    supplementalRabbits:selection.supplementalRabbits,
    evidence:()=>({densityCells:selection.densityEvidence(),tier,fantasyTick:tick,territory:desired,seed:completedSeed,pending,
      registryKnown:desired!==null&&selection.known(desired),workerFailed,animals:animals.map(({contactAllowed,...animal})=>{
        const pose=poseFor({...animal,contactAllowed});
        const reaction=reactions.get(animal.code)?.reaction;
        const visualKey=displayedVisuals.get(animal.code);
        return pose.startsWith("walk-")?{...animal,walkPose:pose,...reaction?{reaction}:{}}:{...animal,...reaction?{reaction}:{},...visualKey?{visualKey}:{}};
      }),
      contactInstances:root.enabled?(contact?.count??0):0,batches:parts.filter(p=>p.tier===tier)
      .map(p=>({pose:p.pose,...p.visual?{visualKey:p.visual}:{},triangles:p.triangles,count:root.enabled?p.count:0}))}),
  };
}
