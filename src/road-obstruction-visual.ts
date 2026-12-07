import * as pc from "playcanvas";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";
import { transportObstacleFrame, type ResidentJourneyObstruction } from "./resident-transport-journey.ts";
import { finalSurfaceAt } from "./world-core.ts";

/** An existing, independently verified world fact can be drawn, never created
 * or advanced by the renderer. It shares world depth, shadows and rebasing. */
export function createRoadObstructionVisual(
  parent: pc.Entity, frame: LocalRenderFrame, incident: ResidentJourneyObstruction,
) {
  const { fact, origin } = incident, local = transportObstacleFrame(origin), radius = fact.footprint.radiusM,
    diameter = elevationToRenderY(radius * 2),
    a = local.unproject(fact.footprint.a), b = local.unproject(fact.footprint.b);
  const support = (p: typeof a) => finalSurfaceAt(p.x, p.z).surfaceHeight + radius;
  const aHeight = support(a), bHeight = support(b);
  const log = new pc.Entity("Verified campaign road obstruction");
  function cylinder(name: string, diffuse: [number, number, number]) {
    const material = new pc.StandardMaterial();
    material.name = name;
    material.diffuse.set(...diffuse);
    material.gloss = .16;
    material.useMetalness = false;
    material.update();
    const entity = new pc.Entity(name);
    entity.addComponent("render", { type: "cylinder", material, castShadows: true, receiveShadows: true });
    // Keep the log physical without making it an interactive actor target.
    for (const instance of entity.render?.meshInstances ?? []) instance.pick = false;
    log.addChild(entity);
    return entity;
  }
  const bark = cylinder("Fallen log bark", [.23, .096, .041]),
    cut = cylinder("Fallen log cut ends", [.63, .36, .16]),
    start = new pc.Vec3(), end = new pc.Vec3(), axis = new pc.Vec3(),
    orientation = new pc.Quat();
  parent.addChild(log);
  log.enabled = false;
  let rebase = -1;
  return {
    update(tick: number, showWorld: boolean) {
      log.enabled = showWorld && tick >= fact.activeFrom &&
        (fact.activeUntil === undefined || tick < fact.activeUntil);
      if (!log.enabled || rebase === frame.stats.rebases) return;
      rebase = frame.stats.rebases;
      const p = frame.sourceToRender(a.x, a.z, aHeight), q = frame.sourceToRender(b.x, b.z, bHeight);
      start.set(p.x, p.y, p.z);
      end.set(q.x, q.y, q.z);
      axis.sub2(end, start);
      const length = axis.length();
      if (!(length > 0)) { log.enabled = false; return; }
      log.setLocalPosition((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
      log.setLocalRotation(orientation.setFromDirections(pc.Vec3.UP, axis.normalize()));
      bark.setLocalScale(diameter, length, diameter);
      cut.setLocalScale(diameter * .82, length + elevationToRenderY(.012), diameter * .82);
    },
    get visible() { return log.enabled && parent.enabled; },
  };
}
