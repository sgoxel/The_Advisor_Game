import * as pc from "playcanvas";
import { parseGlb, type AssetMesh } from "./asset-meshes.ts";
import { cattleHerdsFor, cattleStateAt, type CattleHerd, type CattleMember } from "./domestic-cattle.ts";
import { nearbyPlaces, type Place } from "./geography.ts";
import { greatCircleDistance, lonLatToSource, sourceToLonLat } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

const URLs = {
  hero: { upright: new URL("./models/cow_hero_upright.glb", import.meta.url).href,
    graze: new URL("./models/cow_hero_graze.glb", import.meta.url).href },
  close: { upright: new URL("./models/cow_close_upright.glb", import.meta.url).href,
    graze: new URL("./models/cow_close_graze.glb", import.meta.url).href },
};
type Tier = keyof typeof URLs;
type Pose = keyof typeof URLs.hero;
const LIMIT = 12;
const SLOTS = (["hero", "close"] as const).flatMap(tier => (["upright", "graze"] as const).map(pose => ({ tier, pose })));

function meshFor(device: pc.GraphicsDevice, source: AssetMesh) {
  const points = new Float32Array(source.indices.length * 3), colors = new Uint8Array(source.indices.length * 4);
  const gamma = (v: number) => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055));
  for (let i = 0; i < source.indices.length; i++) {
    const start = source.indices[i] * 3, c = Math.floor(i / 3) * 3;
    points.set(source.positions.subarray(start, start + 3), i * 3);
    colors.set([gamma(source.colors[c] / 255), gamma(source.colors[c + 1] / 255), gamma(source.colors[c + 2] / 255), 255], i * 4);
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(points);
  mesh.setNormals(pc.calculateNormals(points, Uint32Array.from(source.indices, (_, i) => i)));
  mesh.setColors32(colors);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** Draw existing settlement-owned animals. The provider supplies canonical
 * herd facts, not renderer-chosen positions; changing view only changes draw
 * membership. Model fetch is deferred until a grounded herd is visible. */
export function createCattleScene(app: pc.AppBase, parent: pc.Entity, frame: LocalRenderFrame,
  herdProvider: (place: Place) => readonly CattleHerd[] = cattleHerdsFor) {
  const device = app.graphicsDevice, root = new pc.Entity("Domestic fauna: cattle"), material = new pc.StandardMaterial(),
    data = new Map<string, readonly CattleHerd[]>(), scaleValue = elevationToRenderY(1),
    scale = new pc.Vec3(scaleValue, scaleValue, scaleValue), pos = new pc.Vec3(), quat = new pc.Quat(), transform = new pc.Mat4();
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.diffuse = new pc.Color(1, 1, 1);
  material.specular = new pc.Color(.02, .02, .02);
  material.update();
  parent.addChild(root);
  root.enabled = false;
  const format = pc.VertexFormat.getDefaultInstancingFormat(device);
  const part = (source: AssetMesh, tier: Tier, pose: Pose) => {
    const mesh = meshFor(device, source), instance = new pc.MeshInstance(mesh, material),
      matrices = new Float32Array(LIMIT * 16), buffer = new pc.VertexBuffer(device, format, LIMIT, { data: matrices, usage: pc.BUFFER_DYNAMIC }),
      entity = new pc.Entity(`Cattle · ${tier} · ${pose}`);
    instance.setInstancing(buffer, false);
    entity.addComponent("render", { meshInstances: [instance], layers: [pc.LAYERID_WORLD], castShadows: false, receiveShadows: true });
    entity.enabled = false;
    root.addChild(entity);
    return { mesh, instance, buffer, matrices, entity, tier, pose, triangles: source.triangles, count: 0 };
  };
  let parts: ReturnType<typeof part>[] = [], requested = false, disposed = false;
  function prepare() {
    requested = true;
    void Promise.all(SLOTS.map(async ({ tier, pose }) => {
      const response = await fetch(URLs[tier][pose]);
      if (!response.ok) throw new Error(`Cattle asset failed: ${response.status}`);
      return parseGlb(await response.arrayBuffer());
    })).then(meshes => {
      if (!disposed) parts = meshes.map((m, i) => part(m, SLOTS[i].tier, SLOTS[i].pose));
    }).catch(error => console.warn("Owned cattle could not be displayed", error));
  }
  type Entry = { cattle: CattleMember; herd: CattleHerd };
  let visible: Entry[] = [], selected: ReturnType<typeof sourceToLonLat> | undefined, revision = -1,
    entries: ReturnType<typeof display>[] = [], tier: Tier = "close", tick = -1, previousParts = 0;
  function display({ cattle, herd }: Entry) {
    const state = cattleStateAt(cattle, tick);
    return { ...state, code: cattle.code, ownerId: herd.ownerId, pastureId: herd.pastureId };
  }
  app.once("destroy", () => {
    disposed = true;
    root.destroy();
    for (const p of parts) { p.mesh.destroy(); p.buffer.destroy(); }
    material.destroy();
  });
  return {
    update(enabled: boolean, x: number, z: number, halfHeightM: number, fantasyTick: number) {
      if (disposed) return;
      if (!enabled || halfHeightM >= 80) {
        root.enabled = false; selected = undefined; visible = []; entries = [];
        return;
      }
      const focus = sourceToLonLat(x, z), wanted: Tier = halfHeightM < 20 ? "hero" : "close",
        changed = !selected || greatCircleDistance(selected, focus) > 8;
      if (changed) {
        selected = focus;
        const places = nearbyPlaces(x, z).filter(p => p.kind === "village")
          .map(p => ({ p, distance: greatCircleDistance(p.canonicalPosition, focus) }))
          .filter(v => v.distance <= 650).sort((a, b) => a.distance - b.distance || (a.p.code < b.p.code ? -1 : 1)).slice(0, 2);
        visible = places.flatMap(({ p }) => {
          let herds = data.get(p.code);
          if (!herds) {
            herds = herdProvider(p); data.set(p.code, herds);
            if (data.size > 8) data.delete(data.keys().next().value!);
          }
          return herds.flatMap(herd => herd.members.map(cattle => ({ herd, cattle })));
        }).filter(v => greatCircleDistance(v.cattle.position, focus) <= 120).slice(0, LIMIT);
        if (visible.length && !requested) prepare();
      }
      if (!changed && tick === fantasyTick && revision === frame.stats.rebases && wanted === tier && previousParts === parts.length) return;
      tick = fantasyTick; revision = frame.stats.rebases; tier = wanted; previousParts = parts.length;
      entries = visible.map(display);
      for (const p of parts) p.count = 0;
      for (const state of entries) {
        const pose: Pose = state.action === "graze" ? "graze" : "upright",
          batch = parts.find(p => p.tier === tier && p.pose === pose);
        if (!batch) continue;
        const source = lonLatToSource(state.position.lon, state.position.lat),
          ground = frame.sourceToRender(source.x, source.z, state.position.elevation);
        pos.set(ground.x, ground.y, ground.z);
        quat.setFromEulerAngles(0, state.yaw, 0);
        batch.matrices.set(transform.setTRS(pos, quat, scale).data, batch.count++ * 16);
      }
      root.enabled = parts.length > 0 && entries.length > 0;
      for (const p of parts) {
        p.instance.instancingCount = p.count;
        p.entity.enabled = p.count > 0;
        if (p.count) p.buffer.setData(p.matrices);
      }
    },
    evidence() {
      return { tier, fantasyTick: tick, animals: entries,
        batches: parts.filter(p => p.tier === tier).map(p => ({ pose: p.pose, triangles: p.triangles, count: root.enabled ? p.count : 0 })) };
    },
  };
}
