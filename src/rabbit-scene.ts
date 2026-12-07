import * as pc from "playcanvas";
import { parseGlb, type AssetMesh } from "./asset-meshes.ts";
import { greatCircleDistance, lonLatToSource, sourceToLonLat, type LonLat } from "./planet.ts";
import { rabbitActionAt, type Rabbit } from "./rabbit-warren.ts";
import { createRabbitSceneQuery, RABBIT_VISIBLE_LIMIT } from "./rabbit-scene-query.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import { seededRabbitWarrenAt } from "./world-rabbit-warrens.ts";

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
  const matrices = new Float32Array(RABBIT_VISIBLE_LIMIT * 16),
    format = pc.VertexFormat.getDefaultInstancingFormat(device),
    buffer = new pc.VertexBuffer(device, format, RABBIT_VISIBLE_LIMIT, { usage: pc.BUFFER_DYNAMIC, data: matrices }),
    meshFor = (tier: Tier, model: AssetMesh) => {
      const mesh = geometryFromAsset(device, model), entity = new pc.Entity(`Rabbits · ${tier}`),
        instance = new pc.MeshInstance(mesh, material);
      instance.setInstancing(buffer, false);
      entity.addComponent("render", { meshInstances: [instance], layers: [pc.LAYERID_WORLD],
        castShadows: false, receiveShadows: true });
      entity.enabled = false;
      root.addChild(entity);
      return { mesh, instance, entity, triangles: model.triangles };
    },
    tiers = { hero: meshFor("hero", cpu[0]), close: meshFor("close", cpu[1]) },
    query = createRabbitSceneQuery(seededRabbitWarrenAt, schedule);
  root.enabled = false;
  parent.addChild(root);
  const matrix = new pc.Mat4(), position = new pc.Vec3(), rotation = new pc.Quat(),
    scale = new pc.Vec3(elevationToRenderY(1), elevationToRenderY(1), elevationToRenderY(1));
  let focus: LonLat | null = null, visible: readonly Rabbit[] = [], previousRevision = -1,
    rebase = -1, tier: Tier = "close", tick = 0, disposed = false;
  app.once("destroy", () => {
    disposed = true;
    query.request(null);
    root.destroy();
    for (const { mesh } of Object.values(tiers)) mesh.destroy();
    buffer.destroy();
    material.destroy();
  });
  return {
    update(enabled: boolean, sourceX: number, sourceZ: number, halfHeightM: number, fantasyTick: number) {
      if (disposed) return;
      tick = fantasyTick;
      if (!enabled || halfHeightM >= 80) {
        if (focus) query.request(null);
        focus = null; visible = []; root.enabled = false;
        return;
      }
      const point = sourceToLonLat(sourceX, sourceZ), wanted: Tier = halfHeightM < 20 ? "hero" : "close",
        moved = !focus || greatCircleDistance(focus, point) >= 2,
        changed = moved || wanted !== tier || previousRevision !== query.revision || rebase !== frame.stats.rebases;
      if (moved) { focus = point; query.request(point); }
      query.step();
      if (!changed) return;
      tier = wanted;
      previousRevision = query.revision;
      rebase = frame.stats.rebases;
      visible = query.visible(point);
      for (const [i, rabbit] of visible.entries()) {
        const p = lonLatToSource(rabbit.position.lon, rabbit.position.lat),
          ground = frame.sourceToRender(p.x, p.z, rabbit.position.elevation);
        position.set(ground.x, ground.y, ground.z);
        // Fixed authored heading variation, never a direction derived from the view.
        let heading = 0;
        for (let i = 0; i < rabbit.code.length; i++) heading = (Math.imul(31, heading) + rabbit.code.charCodeAt(i)) | 0;
        rotation.setFromEulerAngles(0, (heading >>> 0) % 360, 0);
        matrices.set(matrix.setTRS(position, rotation, scale).data, i * 16);
      }
      if (visible.length) buffer.setData(matrices);
      root.enabled = visible.length > 0;
      for (const level of ["hero", "close"] as const) {
        tiers[level].entity.enabled = level === tier && visible.length > 0;
        tiers[level].instance.instancingCount = level === tier ? visible.length : 0;
      }
    },
    evidence() {
      return { tier, triangles: tiers[tier].triangles,
        instances: root.enabled ? tiers[tier].instance.instancingCount : 0,
        layer: pc.LAYERID_WORLD,
        rabbits: visible.map(rabbit => ({ code: rabbit.code, position: rabbit.position, action: rabbitActionAt(rabbit, tick) })) };
    },
  };
}
