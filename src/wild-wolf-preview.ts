import * as pc from "playcanvas";
import { enuToPosition, type CanonicalPosition } from "./planet.ts";
import { wildWolfModel, wolfPoseForState, type WolfPose, type WolfTier } from "./wild-wolf-model.ts";
import type { wildWolfPackWithChaseAt } from "./wolf-chase.ts";

type WolfState = ReturnType<typeof wildWolfPackWithChaseAt>[number];
type Point = Readonly<{ x: number; y: number; z: number }>;
type Project = (p: CanonicalPosition) => Point;

/** Render supplied states only. Focus gates mesh instances, not simulation. */
export function createWildWolfPreview(app: pc.AppBase, parent: pc.Entity, project: Project, unitsPerMetre: number) {
  const material = new pc.StandardMaterial();
  const models = new Map<string, pc.Mesh>(), entities = new Map<string, { entity: pc.Entity; key: string }>();
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.specular = new pc.Color(.036, .034, .029);
  material.update();
  const root = new pc.Entity("Wild fauna: controlled wolf preview");
  parent.addChild(root);
  function meshFor(tier: WolfTier, pose: WolfPose) {
    const key = `${tier}/${pose}`, cached = models.get(key);
    if (cached) return cached;
    const render = wildWolfModel(tier, pose), mesh = new pc.Mesh(app.graphicsDevice);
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
      mesh.destroy();
    }
    models.clear();
    material.destroy();
  }
  app.once("destroy", dispose);
  return {
    update(states: readonly WolfState[], tick: number, tier: WolfTier, focused: boolean) {
      if (disposed) return [];
      if (!focused) { clear(); return []; }
      const current = new Set(states.map(w => w.code));
      for (const [code, item] of entities) if (!current.has(code)) { item.entity.destroy(); entities.delete(code); }
      return states.map(state => {
        const pos = project(state.position);
        const ahead = project(enuToPosition({ east: Math.sin(state.bearing), north: Math.cos(state.bearing), up: 0 }, state.position));
        const yaw = Math.atan2(ahead.x - pos.x, ahead.z - pos.z) * 180 / Math.PI;
        const pose = wolfPoseForState(state, tick), key = `${tier}/${pose}`;
        let item = entities.get(state.code);
        if (item?.key !== key) {
          item?.entity.destroy();
          const entity = new pc.Entity(state.code);
          entity.addComponent("render", { meshInstances: [new pc.MeshInstance(meshFor(tier, pose), material)], castShadows: true });
          root.addChild(entity);
          entity.setLocalScale(unitsPerMetre, unitsPerMetre, unitsPerMetre);
          item = { entity, key };
          entities.set(state.code, item);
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
