import type * as pc from "playcanvas";
import { CANONICAL_METRES_PER_SOURCE_UNIT, lonLatToSource, sourceToLonLat, wrapSourceX } from "./planet.ts";
import { inFocusAdmissionArea, type FocusFootprint } from "./focus-locomotion.ts";
import { trackWildDuckRaft } from "./wild-duck-focus.ts";
import type { LocalRenderFrame } from "./render-frame.ts";
import { createWildDuckPreview } from "./wild-duck-preview.ts";
import { wildDuckRaftNearFocus, wildDuckRaftsInMotionRange } from "./world-wild-ducks.ts";

/** Settlement/lake identity still comes from the canonical registry. Optional
 * buffered movement is stateful, so hiding an animal never replaces its route. */
export function createWildDuckScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const preview=createWildDuckPreview(app,parent,frame);
  let loaded=false, lastX=0,lastZ=0,lastHeight=0,raft:ReturnType<typeof wildDuckRaftNearFocus>=null,
    tier:"hero"|"close"="hero";
  let previousCamera: Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>|undefined;
  type Carry = {
    origin: ReturnType<typeof lonLatToSource>;
    walk: ReturnType<typeof trackWildDuckRaft>;
    actual?: ReturnType<ReturnType<typeof trackWildDuckRaft>["read"]>;
  };
  const movement = new Map<string, Carry>();
  let lastQuery: { x: number; z: number; radius: number;
    rafts: ReturnType<typeof wildDuckRaftsInMotionRange> } | undefined;
  let movementTick = 0;
  const metre = CANONICAL_METRES_PER_SOURCE_UNIT;
  const project = (position:{x:number;z:number}, origin:{x:number;z:number}) => ({
    eastM: wrapSourceX(position.x-origin.x)*metre, northM:(origin.z-position.z)*metre,
  });
  function areaFor(camera: typeof previousCamera, carried: Carry) {
    if (!camera) return undefined;
    const area = { ...camera.shape, origin: project(camera,carried.origin) };
    // Cull only if even the full lane footprint lies outside the camera
    // buffer. Use the projected extent, which can grow near the poles.
    return inFocusAdmissionArea({eastM:0,northM:0},area,carried.walk.extentM+1) ? area : undefined;
  }
  function advance(tick:number,focus?:typeof previousCamera) {
    tick = movementTick = Math.max(movementTick, tick);
    // Spend elapsed time under the prior camera before replacing it.
    for (const [code, carried] of movement) {
      carried.actual = carried.walk.step(tick,areaFor(previousCamera,carried));
      // Retire only a position that physically matches the canonical lane,
      // never because a timeout elapsed after a pan/zoom/portal exit.
      if(!areaFor(focus,carried)&&carried.walk.matchesNative()) movement.delete(code);
    }
    previousCamera=focus;
  }
  return {
    /** Call on tab hide or before asynchronous camera/portal replacement. */
    clearFocus(tick:number) { advance(tick); },
    update(detail:boolean,x:number,z:number,halfHeightM:number,tick:number,focus?:typeof previousCamera) {
      advance(tick,focus);
      if(!detail && !focus) {
        if(loaded) preview.update(null,false,tick,tier);
        loaded=false;
        return;
      }
      if(!loaded || x!==lastX || z!==lastZ || halfHeightM!==lastHeight) {
        raft=wildDuckRaftNearFocus(sourceToLonLat(x,z),halfHeightM);
        lastX=x;lastZ=z;lastHeight=halfHeightM;
      }
      loaded=true;
      tier=halfHeightM<=14?"hero":"close";
      if (focus) {
        const radius = Math.hypot(focus.shape.halfWidthM + focus.shape.exitBufferM,
          focus.shape.halfDepthM + focus.shape.exitBufferM);
        // Cache candidates across small pans, not across a trajectory change.
        const cached = lastQuery;
        if (!cached || radius + Math.hypot(wrapSourceX(cached.x - focus.x) * metre,
            (cached.z - focus.z) * metre) > cached.radius) {
          lastQuery = { x: focus.x, z: focus.z, radius: radius + 12,
            rafts: wildDuckRaftsInMotionRange(sourceToLonLat(focus.x, focus.z), radius + 12) };
        }
        for (const candidate of lastQuery!.rafts) {
          if (movement.has(candidate.code)) continue;
          const origin = lonLatToSource(candidate.shore.lon,candidate.shore.lat);
          const walk = trackWildDuckRaft(candidate,movementTick,
            p=>project(lonLatToSource(p.lon,p.lat),origin));
          const carried = { origin, walk };
          if (areaFor(focus,carried)) movement.set(candidate.code,carried);
        }
      }
      const carried = raft && movement.get(raft.code);
      preview.update(raft,detail&&raft!==null,tick,tier,carried ? carried.actual??carried.walk.read() : undefined);
    },
    evidence:()=>({tier,visual:preview.visualEvidence(),animals:preview.evidence().map(({code,position,action,bearing,visualKey,entitySerial})=>({code,position,action,bearing,visualKey,entitySerial}))}),
  };
}
