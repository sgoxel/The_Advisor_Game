import * as pc from "playcanvas";
import { parseGlb, type AssetMesh } from "./asset-meshes.ts";
import { enuToPosition, greatCircleDistance, lonLatToSource, sourceToLonLat, type LonLat } from "./planet.ts";
import type { RabbitEntrance } from "./rabbit-warren-entrance.ts";
import { RABBIT_POSES, rabbitForageHop, rabbitPoseMesh, type RabbitPose } from "./rabbit-pose.ts";
import { rabbitStateAt, type Rabbit, type RabbitState } from "./rabbit-warren.ts";
import { rabbitEntranceStatesAt, type RabbitEntranceState } from "./rabbit-warren-crossing.ts";
import { createRabbitSceneQuery, RABBIT_VISIBLE_LIMIT } from "./rabbit-scene-query.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import { seededRabbitSceneWarrenAt } from "./world-rabbit-warrens.ts";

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

export async function createRabbitScene(app: pc.AppBase, parent: pc.Entity, frame: LocalRenderFrame) {
  const cpu = await Promise.all([readMesh(urls.hero), readMesh(urls.close)]);
  const device = app.graphicsDevice, material = new pc.StandardMaterial(), root = new pc.Entity("Wildlife: rabbits");
  material.diffuse = new pc.Color(1, 1, 1);
  material.diffuseVertexColor = true;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  material.specular = new pc.Color(.02, .02, .02);
  material.cull = pc.CULLFACE_BACK;
  material.update();
  const format = pc.VertexFormat.getDefaultInstancingFormat(device),
    poses = Object.fromEntries(RABBIT_POSES.map(pose => {
      const matrices = new Float32Array(RABBIT_VISIBLE_LIMIT * 16),
        buffer = new pc.VertexBuffer(device, format, RABBIT_VISIBLE_LIMIT, { usage: pc.BUFFER_DYNAMIC, data: matrices }),
        meshFor = (level: Tier, model: AssetMesh) => {
          const mesh = geometryFromAsset(device, rabbitPoseMesh(model, pose)),
            entity = new pc.Entity(`Rabbits · ${level} · ${pose}`),
            instance = new pc.MeshInstance(mesh, material);
          instance.setInstancing(buffer, false);
          entity.addComponent("render", { meshInstances: [instance], layers: [pc.LAYERID_WORLD],
            castShadows: false, receiveShadows: true });
          entity.enabled = false;
          root.addChild(entity);
          return { mesh, instance, entity, triangles: model.triangles };
        };
      return [pose, { matrices, buffer, count: 0, tiers: { hero: meshFor("hero", cpu[0]), close: meshFor("close", cpu[1]) } }] as const;
    })) as Record<RabbitPose, {
      matrices: Float32Array; buffer: pc.VertexBuffer; count: number;
      tiers: Record<Tier, { mesh: pc.Mesh; instance: pc.MeshInstance; entity: pc.Entity; triangles: number }>;
    }>,
    query = createRabbitSceneQuery(seededRabbitSceneWarrenAt, schedule);
  const mouthMaterial = material.clone();
  mouthMaterial.cull = pc.CULLFACE_NONE;
  mouthMaterial.update();
  const mouths: { entity: pc.Entity; source?: AssetMesh; mesh?: pc.Mesh }[] = [];
  root.enabled = false;
  parent.addChild(root);
  const matrix = new pc.Mat4(), position = new pc.Vec3(), rotation = new pc.Quat(),
    scale = new pc.Vec3(elevationToRenderY(1), elevationToRenderY(1), elevationToRenderY(1));
  type DisplayState = RabbitState & { code: string; anchor: Rabbit["position"]; pose: RabbitPose; liftM: number; pitch: number; phase?: RabbitEntranceState["phase"] };
  let focus: LonLat | null = null, visible: readonly Rabbit[] = [], previousRevision = -1,
    rebase = -1, tier: Tier = "close", tick = -1, disposed = false,
    states: readonly DisplayState[] = [], denStates: readonly RabbitEntranceState[] = [], entrances: readonly { entrance: RabbitEntrance; mesh: AssetMesh }[] = [];
  app.once("destroy", () => {
    disposed = true;
    query.request(null);
    root.destroy();
    for (const batch of Object.values(poses)) {
      for (const { mesh } of Object.values(batch.tiers)) mesh.destroy();
      batch.buffer.destroy();
    }
    for (const mouth of mouths) mouth.mesh?.destroy();
    mouthMaterial.destroy();
    material.destroy();
  });
  return {
    update(enabled: boolean, sourceX: number, sourceZ: number, halfHeightM: number, fantasyTick: number) {
      if (disposed) return;
      if (!enabled || halfHeightM >= 80) {
        if (focus) query.request(null);
        focus = null; visible = []; states = []; denStates = []; entrances = []; root.enabled = false;
        return;
      }
      const point = sourceToLonLat(sourceX, sourceZ), wanted: Tier = halfHeightM < 20 ? "hero" : "close",
        moved = !focus || greatCircleDistance(focus, point) >= 2,
        changed = moved || wanted !== tier || previousRevision !== query.revision || rebase !== frame.stats.rebases;
      if (moved) { focus = point; query.request(point); }
      query.step();
      if (!changed && fantasyTick === tick) return;
      tick = fantasyTick;
      if (changed) {
        visible = query.visible(point);
        entrances = query.entrances(point);
        while (mouths.length < entrances.length) {
          const mouth = new pc.Entity("Rabbit warren exterior");
          mouth.addComponent("render", { meshInstances: [],
            layers: [pc.LAYERID_WORLD], castShadows: false, receiveShadows: true });
          mouth.setLocalScale(scale);
          root.addChild(mouth);
          mouths.push({ entity: mouth });
        }
        mouths.forEach((item, i) => {
          const { entity } = item, record = entrances[i];
          entity.enabled = Boolean(record);
          if (!record) return;
          const { entrance, mesh: source } = record;
          if (item.source !== source) {
            const next = geometryFromAsset(device, source);
            entity.render!.meshInstances = [new pc.MeshInstance(next, mouthMaterial)];
            item.mesh?.destroy();
            item.mesh = next;
            item.source = source;
          }
          const p = entrance.mouth, bearing = entrance.bearing * Math.PI / 180,
            face = enuToPosition({ east: Math.sin(bearing), north: Math.cos(bearing), up: 0 }, p),
            a = lonLatToSource(p.lon, p.lat), b = lonLatToSource(face.lon, face.lat),
            ground = frame.sourceToRender(a.x, a.z, p.elevation), forward = frame.sourceToRender(b.x, b.z, p.elevation),
            yaw = Math.atan2(forward.x - ground.x, forward.z - ground.z) * 180 / Math.PI;
          entity.setLocalPosition(ground.x, ground.y, ground.z);
          entity.setLocalEulerAngles(0, yaw, 0);
        });
      }
      denStates = entrances.flatMap(({ entrance }) => rabbitEntranceStatesAt(entrance, tick));
      const grouped = denStates.flatMap((r): DisplayState[] => {
        if (!r.position) return [];
        const gait = r.forageStride ? rabbitForageHop(r.forageStride.elapsed, r.forageStride.duration) :
          { pose: r.tucked ? "tucked" : r.phase === "feeding" ? "forage" : "rest", liftM: 0, pitch: 0 } as const;
        return [{ code: r.rabbitCode, anchor: r.position, position: r.position, action: r.phase === "feeding" ? "forage" : "rest",
          travel: r.phase === "exiting" || r.phase === "forage-outbound" ? "outbound" : r.phase === "returning" || r.phase === "forage-inbound" ? "returning" : null,
          yaw: (540 - r.bearing) % 360, ...gait, phase: r.phase }];
      });
      const next: DisplayState[] = [...grouped, ...visible.map((rabbit): DisplayState => {
        const state = rabbitStateAt(rabbit, tick);
        return { ...state, code: rabbit.code, anchor: rabbit.position, liftM: 0, pitch: 0, pose: state.travel ? "rest" as const : state.action };
      })].slice(0, RABBIT_VISIBLE_LIMIT);
      if (!changed && next.length === states.length && next.every(({ code, action, travel, position, yaw, pose, liftM, pitch, phase }, i) => {
        const old = states[i];
        return old?.code === code && old.action === action && old.travel === travel && old.yaw === yaw && old.pose === pose && old.liftM === liftM && old.pitch === pitch && old.phase === phase &&
          old.position.lon === position.lon && old.position.lat === position.lat && old.position.elevation === position.elevation;
      })) return;
      states = next;
      tier = wanted;
      previousRevision = query.revision;
      rebase = frame.stats.rebases;
      for (const pose of RABBIT_POSES) poses[pose].count = 0;
      for (const state of states) {
        const p = lonLatToSource(state.position.lon, state.position.lat),
          ground = frame.sourceToRender(p.x, p.z, state.position.elevation);
        position.set(ground.x, ground.y + elevationToRenderY(state.liftM), ground.z);
        rotation.setFromEulerAngles(state.pitch, state.yaw, 0);
        const batch = poses[state.pose];
        batch.matrices.set(matrix.setTRS(position, rotation, scale).data, batch.count++ * 16);
      }
      root.enabled = states.length > 0 || entrances.length > 0;
      for (const batch of Object.values(poses)) {
        if (batch.count) batch.buffer.setData(batch.matrices);
        for (const level of ["hero", "close"] as const) {
          batch.tiers[level].entity.enabled = level === tier && batch.count > 0;
          batch.tiers[level].instance.instancingCount = level === tier ? batch.count : 0;
        }
      }
    },
    evidence() {
      return { tier, fantasyTick: tick, triangles: poses.rest.tiers[tier].triangles,
        instances: root.enabled ? states.length : 0,
        renderedPoses: Object.fromEntries(RABBIT_POSES.map(pose =>
          [pose, root.enabled ? poses[pose].tiers[tier].instance.instancingCount : 0])),
        entranceTriCount: entrances[0]?.mesh.triangles ?? 0,
        entrances: entrances.map(({ entrance: { code, mouth, bearing } }) => ({ code, mouth, bearing })),
        layer: pc.LAYERID_WORLD,
        rabbits: states, denStates };
    },
  };
}
