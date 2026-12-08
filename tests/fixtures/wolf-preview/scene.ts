import * as pc from "playcanvas";
import { parseGlb } from "../../../src/asset-meshes.ts";
import { tickAtLocalTime, localDayIndex } from "../../../src/clock.ts";
import { sourceUnitsPerMetreAt } from "../../../src/physical-scale.ts";
import { positionToEnu, sourceToLonLat, type CanonicalPosition } from "../../../src/planet.ts";
import { wolfLanePointAt, wolfPatrolStart, wolfPatrolLegSeconds } from "../../../src/wild-wolf-pack.ts";
import { seededWolfHabitatForCell, wildWolfPackForCell } from "../../../src/world-wild-wolf.ts";
import { resolveWolfChase, wildWolfPackWithChaseAt } from "../../../src/wolf-chase.ts";
import { createWildWolfPreview } from "../../../src/wild-wolf-preview.ts";
import type { WolfTier } from "../../../src/wild-wolf-model.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const caption = document.querySelector<HTMLElement>("#state")!;
const site = seededWolfHabitatForCell(-6112, 1451)!;
const geometryScale = sourceUnitsPerMetreAt(site.centre.z);
const territory = { id: "controlled-wolf-territory", habitatId: site.id, centre: site.centre,
  bearing: Math.PI / 2, packSize: 3, distanceM: 24 };
const certifies = (a: { x: number; z: number }, b: { x: number; z: number }, radius: number) =>
  [a, b].every(p => {
    const x = (p.x - site.centre.x) / geometryScale.x, z = (p.z - site.centre.z) / geometryScale.z;
    return x - radius >= -2 && x + radius <= 27 && Math.abs(z) + radius <= 4;
  });
const pack = wildWolfPackForCell(-6112, 1451, territory, certifies)!;
const localTick = (s: number) => tickAtLocalTime(3, s, pack.lon);
const start = wolfPatrolStart(pack, localDayIndex(localTick(43200), pack.lon), "dawn");
const slot = localTick(start + wolfPatrolLegSeconds(pack) + 1 + start % 3);
function preyAt(tick: number) {
  const laneMetres = 19 - (tick - slot) * 1.75;
  const point = wolfLanePointAt(pack.members[0].lane, laneMetres / pack.distanceM);
  return { code: "controlled-small-wildlife", alive: true, eligible: true, territoryId: territory.id,
    laneMetres, position: { ...sourceToLonLat(point.x, point.z), elevation: point.elevation } };
}
const chase = resolveWolfChase(pack, slot, preyAt, certifies);
const absent = resolveWolfChase(pack, slot, () => null, certifies);
if (!chase) throw new Error("Fixture pursuit must be legal at its fixed slot");
const origin = { ...sourceToLonLat(site.centre.x, site.centre.z), elevation: pack.members[0].lane[0].elevation };
function project(p: CanonicalPosition) {
  const e = positionToEnu(p, origin);
  return { x: e.east, y: e.up, z: -e.north };
}

const device = await pc.createGraphicsDevice(canvas, { deviceTypes: ["webgl2"], antialias: true });
const opts = new pc.AppOptions();
opts.graphicsDevice = device;
opts.componentSystems = [pc.RenderComponentSystem, pc.LightComponentSystem, pc.CameraComponentSystem];
const app = new pc.AppBase(canvas);
app.init(opts);
app.setCanvasFillMode(pc.FILLMODE_NONE);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.resizeCanvas(innerWidth, innerHeight);
app.scene.ambientLight = new pc.Color(.58, .61, .65);
const camera = new pc.Entity("Controlled camera"), light = new pc.Entity("Sun");
camera.addComponent("camera", { clearColor: new pc.Color(.25, .33, .31), fov: 34, nearClip: .025, farClip: 90 });
app.root.addChild(camera);
light.addComponent("light", { type: "directional", intensity: 1.27, castShadows: true, shadowDistance: 20,
  shadowResolution: 1024, shadowBias: .13, normalOffsetBias: .04 });
light.setEulerAngles(48, 28, 0);
app.root.addChild(light);
const base = new pc.StandardMaterial();
base.diffuse = new pc.Color(.27, .31, .18);
base.gloss = .08;
base.update();
// A local review stage, not a reproduction of Alderwick's ground mesh.
const pad = new pc.Entity("Review stage");
pad.addComponent("render", { type: "box", castShadows: false });
pad.render!.material = base;
pad.setLocalPosition(13, -.109, 0);
pad.setLocalScale(45, .18, 28);
app.root.addChild(pad);
const preview = createWildWolfPreview(app, app.root, project, 1);
// Reuse the existing visual mesh only. The test prey uses the supplied
// route above, not any rabbit gameplay or spawn path.
const preyFile = await fetch(new URL("../../../src/models/rabbit_hero.glb", import.meta.url));
if (!preyFile.ok) throw new Error("Fixture prey mesh unavailable");
const visual = parseGlb(await preyFile.arrayBuffer()), raw = new pc.Mesh(device);
raw.setPositions(visual.positions);
raw.setIndices(Array.from(visual.indices));
raw.setNormals(pc.calculateNormals(visual.positions, visual.indices));
raw.update(pc.PRIMITIVE_TRIANGLES);
const hide = new pc.StandardMaterial();
hide.diffuse = new pc.Color(.72, .58, .44);
hide.update();
const animal = new pc.Entity("Controlled visual prey");
animal.addComponent("render", { meshInstances: [new pc.MeshInstance(raw, hide)] });
animal.setEulerAngles(0, -90, 0);
app.root.addChild(animal);
const scenes = { empty: slot + 2, mixed: localTick(start + 16), turned: localTick(start + 28), pursue: slot + 2,
  recover: slot + 5, rest: localTick(start - 1) };
function show(name: keyof typeof scenes, tier: WolfTier = "hero", focused = true, portrait = false) {
  const tick = scenes[name], event = name === "pursue" || name === "recover" ? chase : null;
  const input = wildWolfPackWithChaseAt(pack, tick, name === "empty" ? absent : event);
  const prey = name === "pursue" || name === "recover" ? preyAt(tick) : null;
  animal.enabled = focused && !!prey;
  if (prey) { const p = project(prey.position); animal.setPosition(p.x, p.y, p.z); }
  const rendered = preview.update(input, tick, tier, focused);
  if (rendered.length) {
    const centre = portrait ? rendered[0].pos.x : prey
      ? (Math.min(project(prey.position).x, ...rendered.map(w => w.pos.x)) + Math.max(...rendered.map(w => w.pos.x))) / 2
      : rendered.reduce((sum, w) => sum + w.pos.x, 0) / rendered.length;
    if (portrait) { camera.setPosition(centre + 1.2, 1.0, 2.75); camera.lookAt(centre, .48, 0); }
    else { camera.setPosition(centre + .25, prey ? 4.9 : 4.1, prey ? 10.2 : 7.75); camera.lookAt(centre, .36, 0); }
  }
  caption.textContent = focused ? `${name} • ${tier} • Fantasy tick ${tick} • ${rendered.map(w => w.action).join(" / ")}`
    : `Out of focus • no wolf mesh • Fantasy tick ${tick}`;
  const centres = rendered.map(w => w.pos);
  if (animal.enabled && prey) centres.push(project(prey.position));
  const framed = !portrait && centres.every(p => {
    const q = camera.camera!.worldToScreen(new pc.Vec3(p.x, p.y + .35, p.z));
    return q.x > 56 && q.x < canvas.clientWidth - 56 && q.y > 45 && q.y < canvas.clientHeight - 45;
  });
  return { tick, rendered, count: preview.renderedCount(), input, prey: animal.enabled ? prey : null, framed,
    device: device.deviceType };
}
Object.assign(window, { showWolfFixture: show });
show("mixed");
app.start();
