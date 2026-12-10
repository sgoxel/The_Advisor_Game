import { TIME_SCALE } from "./clock.ts";
import { advanceFocusRoute, metricCursorAt, metricRoutePosition, prepareMetricRoute,
  type FocusFootprint, type MetricRoutePoint } from "./focus-locomotion.ts";
import type { LonLat } from "./planet.ts";
import { FROG_NATIVE_HOP_SECONDS, frogAtLaneFraction,
  wildFrogIntentAt, type WildFrogChorus } from "./wild-frog-chorus.ts";

const EPS = 1e-7;
export const OBSERVED_FROG_HOP_SECONDS = .60;

export function trackWildFrogChorus(chorus:WildFrogChorus, startTick:number,
  toMetric:(position:LonLat)=>MetricRoutePoint) {
  let tick = startTick;
  let native = wildFrogIntentAt(chorus,tick);
  const lanes = chorus.members.map((frog, i) => {
    const point = (fraction:number) => toMetric(frogAtLaneFraction(chorus,frog,fraction,"bask",true).position);
    const towardLand = prepareMetricRoute([point(0),point(1)]);
    const towardWater = prepareMetricRoute([...towardLand.points].reverse());
    const { action, fraction, target } = native[i];
    return {frog, towardLand, towardWater, fraction, inside:false,
      committed: action === "hop" ? target : undefined as number|undefined};
  });
  function read() {
    return lanes.map((lane,i) => {
      const intent = native[i];
      const underway = lane.committed !== undefined;
      return frogAtLaneFraction(chorus,lane.frog,lane.fraction,
        underway ? "hop" : lane.fraction >= 1-EPS ? "croak" : "bask",
        underway ? lane.committed === 1 : lane.fraction >= 1-EPS && intent.away);
    });
  }
  function agreesWithNative() {
    return lanes.every(({fraction,committed},i)=>{
      const plan = native[i];
      return Math.abs(fraction-plan.fraction) <= EPS &&
        committed === (plan.action === "hop" ? plan.target : undefined);
    });
  }
  const extentM = Math.max(0, ...lanes.flatMap(lane=>lane.towardLand.points.map(p=>Math.hypot(p.eastM,p.northM))));
  return {
    read, agreesWithNative, extentM,
    step(nextTick:number, area?:FocusFootprint) {
      if(!Number.isSafeInteger(nextTick) || nextTick<tick) throw new RangeError("Frog hop cannot rewind");
      while(tick<nextTick && (area || !agreesWithNative())) {
        for(const [i,lane] of lanes.entries()) {
          if(lane.committed === undefined && Math.abs(lane.fraction-native[i].target)>EPS)
            lane.committed = native[i].target;
          if(lane.committed === undefined) continue;
          const away = lane.committed === 1;
          const path = away ? lane.towardLand : lane.towardWater;
          const progress = (away ? lane.fraction : 1-lane.fraction)*path.lengthM;
          const cursor = advanceFocusRoute(path,metricCursorAt(path,progress,lane.inside),
            1/TIME_SCALE, {nearMps:path.lengthM/OBSERVED_FROG_HOP_SECONDS,
              farMps:path.lengthM/FROG_NATIVE_HOP_SECONDS*TIME_SCALE},area);
          const moving = metricRoutePosition(path,cursor);
          const frac = moving.distanceM/path.lengthM;
          lane.fraction = moving.arrived ? lane.committed : away ? frac : 1-frac;
          lane.inside = cursor.insideFocus;
          if(moving.arrived) lane.committed = undefined;
        }
        native = wildFrogIntentAt(chorus,++tick);
      }
      if(!area && tick<nextTick) {
        native = wildFrogIntentAt(chorus,tick=nextTick);
        for(const [i,lane] of lanes.entries()) {
          lane.fraction=native[i].fraction;
          lane.committed=native[i].action==="hop"?native[i].target:undefined;
          lane.inside=false;
        }
      }
      return read();
    },
  };
}
