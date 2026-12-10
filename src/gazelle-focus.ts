import { TIME_SCALE } from "./clock.ts";
import { advanceFocusRoute, metricCursorAt, metricRoutePosition, prepareMetricRoute,
  type FocusFootprint, type MetricRoutePoint } from "./focus-locomotion.ts";
import { GAZELLE_NATIVE_WALK_SECONDS, gazelleAtLanePortion, gazelleForageIntentAt,
  gazelleStateAt, type Gazelle } from "./gazelle-herd.ts";
import type { LonLat } from "./planet.ts";

export const OBSERVED_GAZELLE_WALK_MPS = 1.2;
const EPS = 1e-8;

/** Retimes one certified forage lane without changing habitat, pose geometry,
 * clock or registry. Keep this cursor until it rejoins the analytic lane. */
export function trackGazelleWalk(member:Gazelle, initialTick:number, project:(p:LonLat)=>MetricRoutePoint) {
  const lane=member.forageWalk;
  if(!lane) return null;
  const laneYaw=lane.yaw;
  const from=project(member.position), end=project(gazelleAtLanePortion(member,1,lane.yaw,"walk").position);
  const outward=prepareMetricRoute([from,end]), inward=prepareMetricRoute([end,from]);
  const physicalLengthM=Math.hypot(lane.east,lane.north), scale=outward.lengthM/physicalLengthM;
  if(!Number.isFinite(scale)||scale<=0) return null;
  const pace={nearMps:OBSERVED_GAZELLE_WALK_MPS*scale,farMps:outward.lengthM/GAZELLE_NATIVE_WALK_SECONDS*TIME_SCALE};
  let tick=initialTick, intent=gazelleForageIntentAt(member,tick), portion=intent.portion, insideFocus=false;
  const walking=()=>Math.abs(portion-intent.destination)>EPS;
  const matchesNative=()=>Math.abs(portion-intent.portion)<=EPS;
  function read() {
    if(!walking()) {
      if(matchesNative()) return gazelleStateAt(member,tick);
      return gazelleAtLanePortion(member,portion,intent.yaw,intent.destination===1?"graze":intent.action==="walk"?"rest":intent.action);
    }
    return gazelleAtLanePortion(member,portion,portion<intent.destination?laneYaw:(laneYaw+180)%360,"walk");
  }
  return {
    extentM:Math.max(Math.hypot(from.eastM,from.northM),Math.hypot(end.eastM,end.northM)),read,matchesNative,
    walkDistanceM:()=>walking()?(intent.destination===1?portion:1-portion)*physicalLengthM:undefined,
    step(nextTick:number,area?:FocusFootprint) {
      if(!Number.isSafeInteger(nextTick)||nextTick<tick)throw new RangeError("Gazelle walk cannot rewind");
      while(tick<nextTick&&(area||!matchesNative())) {
        if(walking()) {
          const movingOut=intent.destination===1, path=movingOut?outward:inward;
          const progress=(movingOut?portion:1-portion)*path.lengthM;
          const next=advanceFocusRoute(path,metricCursorAt(path,progress,insideFocus),
            1/TIME_SCALE,pace,area);
          insideFocus=next.insideFocus;
          const at=metricRoutePosition(path,next);
          portion=at.arrived?intent.destination:movingOut?at.distanceM/path.lengthM:1-at.distanceM/path.lengthM;
        }
        intent=gazelleForageIntentAt(member,++tick);
      }
      if(!area&&tick<nextTick) {
        intent=gazelleForageIntentAt(member,tick=nextTick);
        portion=intent.portion;insideFocus=false;
      }
      return read();
    },
  };
}
