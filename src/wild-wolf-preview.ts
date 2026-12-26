import * as pc from "playcanvas";
import { enuToPosition, type CanonicalPosition } from "./planet.ts";
import { wildWolfModel, wolfPoseForState, type WolfPose, type WolfTier, type WolfVisualState, type WolfGazeResolver } from "./wild-wolf-model.ts";

import {wolfAttackModel,wolfAttackPoseForState,type WolfAttackPose} from "./wolf-attack-visual.ts";

type WolfState = WolfVisualState;
type VisualPose=WolfPose|WolfAttackPose;
type Point = Readonly<{ x: number; y: number; z: number }>;
type Project = (p: CanonicalPosition) => Point;

/** Render supplied states only. Focus gates mesh instances, not simulation. */
export function createWildWolfPreview(app: pc.AppBase, parent: pc.Entity, project: Project, unitsPerMetre: number) {
  const material = new pc.StandardMaterial();
  const models = new Map<string, pc.Mesh>(), entities = new Map<string, { entity: pc.Entity; key: string; instance:pc.MeshInstance }>();
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.specular = new pc.Color(.036, .034, .029);
  material.update();
  const root = new pc.Entity("Wild fauna: controlled wolf preview");
  parent.addChild(root);
  function meshFor(tier: WolfTier, pose: VisualPose) {
    const key = `${tier}/${pose}`, cached = models.get(key);
    if (cached) return cached;
    const render = pose.startsWith("attack-")?wolfAttackModel(pose as WolfAttackPose):wildWolfModel(tier, pose as WolfPose), mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(render.positions);
    mesh.setNormals(pc.calculateNormals(render.positions, Uint16Array.from({ length: render.positions.length / 3 }, (_, i) => i)));
    mesh.setColors32(render.colors);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    // Own a reference while instance count falls to zero after focus loss.
    mesh.incRefCount();
    models.set(key, mesh);
    return mesh;
  }
  function clear() {
    for (const { entity } of entities.values()) entity.destroy();
    entities.clear();
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    app.off("destroy", dispose);
    clear();
    root.destroy();
    for (const mesh of models.values()) {
      mesh.decRefCount();
      if(mesh.refCount<1)mesh.destroy();
    }
    models.clear();
    material.destroy();
  }
  app.once("destroy", dispose);
  return {
    update(states: readonly WolfState[], tick: number, tier: WolfTier, focused: boolean, gaze?:WolfGazeResolver) {
      if (disposed) return [];
      if (!focused) { clear(); return []; }
      const current = new Set(states.map(w => w.code));
      for (const [code, item] of entities) if (!current.has(code)) { item.entity.destroy(); entities.delete(code); }
      return states.map(state => {
        const pos = project(state.position);
        const ahead = project(enuToPosition({ east: Math.sin(state.bearing), north: Math.cos(state.bearing), up: 0 }, state.position));
        const yaw = Math.atan2(ahead.x - pos.x, ahead.z - pos.z) * 180 / Math.PI;
        const attack=state.attackStartedTick===undefined?undefined:wolfAttackPoseForState(tier,state.action,true,tick-state.attackStartedTick);
        // Only the authorized native contact key takes precedence; neither
        // asynchronous idle nor a gaze callback can create an attack.
        const targetYaw=!attack&&tier==="hero"&&(state.action==="rest"||state.action==="watch")
          ?gaze?.(state.code,state.position,state.bearing):undefined;
        const pose = attack??(targetYaw===undefined?wolfPoseForState(state, tick,tier):wolfPoseForState(state,tick,tier,targetYaw)), key = `${tier}/${pose}`;
        let item = entities.get(state.code);
        if (!item) {
          const entity = new pc.Entity(state.code),mesh=meshFor(tier,pose),instance=new pc.MeshInstance(mesh,material);
          instance.setCustomAabb(mesh.aabb);
          entity.addComponent("render", { meshInstances: [instance], castShadows: true });
          root.addChild(entity);
          entity.setLocalScale(unitsPerMetre, unitsPerMetre, unitsPerMetre);
          item = { entity, key, instance };
          entities.set(state.code, item);
        }else if(item.key!==key){
          const mesh=meshFor(tier,pose);item.instance.mesh=mesh;item.instance.setCustomAabb(mesh.aabb);item.key=key;
        }
        item.entity.setLocalPosition(pos.x, pos.y, pos.z);
        item.entity.setLocalEulerAngles(0, yaw, 0);
        return { code: state.code, action: state.action, pose, pos, yaw };
      });
    },
    renderedCount: () => root.children.length,
    dispose,
  };
}
