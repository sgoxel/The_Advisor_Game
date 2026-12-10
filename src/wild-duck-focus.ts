import { TIME_SCALE } from "./clock.ts";
import { advanceFocusRoute, metricCursorAt, metricRoutePosition, prepareMetricRoute,
  type FocusFootprint, type MetricRoutePoint } from "./focus-locomotion.ts";
import { greatCircleDistance, type LonLat } from "./planet.ts";
import { duckOffset, wildDucksAt, SWIM_LEG_M as DUCK_LANE_M, LEG_SECONDS as LEG_FANTASY_SECONDS, type WildDuckRaft, type WildDuckState } from "./wild-duck-raft.ts";

/** A first species calibration for sustained ordinary paddling, not a sprint. */
export const OBSERVED_DUCK_PADDLE_MPS = 0.6;
const EPSILON = 1e-7;

/**
 * The supplied metre projection must match the host's focus footprint.
 * Do not reconstruct this controller on view/visibility changes. Continue
 * stepping it without a footprint until it matches the analytic native routes.
 */
export function trackWildDuckRaft(raft: WildDuckRaft, tick: number, toMetric: (position: LonLat) => MetricRoutePoint) {
  const atStart = wildDucksAt(raft, tick);
  const lanes = raft.members.map((member, i) => {
    const sample = (m: number) => duckOffset(member.bankward, raft.inwardBearing, raft.firstWetOffsetM + m);
    const bankward = sample(0);
    const seaward = sample(DUCK_LANE_M);
    const forward = prepareMetricRoute([toMetric(bankward), toMetric(seaward)]);
    const backward = prepareMetricRoute([...forward.points].reverse());
    if (forward.lengthM < 1e-3) throw new RangeError("Duck lane projection collapsed");
    const projectedScale = forward.lengthM / DUCK_LANE_M;
    return { member, sample, forward, backward, projectedScale,
      offsetM: Math.min(DUCK_LANE_M, greatCircleDistance(bankward, atStart[i].position)), insideFocus: false };
  });
  let currentTick = tick;
  let schedule = atStart;
  const movingInland = (plan: WildDuckState) => plan.action === "swim" &&
    Math.cos(plan.bearing - raft.inwardBearing) < 0;
  const target = (plan: WildDuckState) => plan.action === "preen" || movingInland(plan) ? 0 : DUCK_LANE_M;

  function read(): WildDuckState[] {
    return lanes.map(({ member, sample, offsetM }, i) => {
      const desired = target(schedule[i]);
      return { code: member.code,
        action: Math.abs(offsetM - desired) > EPSILON ? "swim" : desired === 0 ? "preen" : "dabble",
        position: { ...sample(offsetM), elevation: raft.waterElevation },
        bearing: raft.inwardBearing + (offsetM > desired + EPSILON ? Math.PI : 0) };
    });
  }

  function matchesNative() {
    return lanes.every((lane, i) =>
      greatCircleDistance(lane.sample(lane.offsetM), schedule[i].position) <= 1e-6);
  }
  const extentM = Math.max(0,...lanes.flatMap(lane => lane.forward.points.map(p =>
    Math.hypot(p.eastM,p.northM))));
  return {
    read,
    matchesNative,
    extentM,
    step(nextTick: number, previousFootprint?: FocusFootprint): WildDuckState[] {
      if (!Number.isSafeInteger(nextTick) || nextTick < currentTick)
        throw new RangeError("Duck focus continuation cannot rewind");
      // Skip a distant interval only once every duck physically matches the
      // native wet lane at the current tick; never discard by timeout.
      while (currentTick < nextTick && (previousFootprint || !matchesNative())) {
        for (const [i, lane] of lanes.entries()) {
          const directionalGoal = target(schedule[i]);
          if (Math.abs(directionalGoal - lane.offsetM) <= EPSILON) continue;
          const outward = directionalGoal > 0;
          const route = outward ? lane.forward : lane.backward;
          const { projectedScale } = lane;
          const progress = (outward ? lane.offsetM : DUCK_LANE_M - lane.offsetM) * projectedScale;
          const cursor = advanceFocusRoute(route, metricCursorAt(route, Math.min(progress, route.lengthM), lane.insideFocus),
            1 / TIME_SCALE, {
              nearMps: OBSERVED_DUCK_PADDLE_MPS * projectedScale,
              farMps: DUCK_LANE_M / LEG_FANTASY_SECONDS * TIME_SCALE * projectedScale,
            }, previousFootprint);
          const length = Math.min(DUCK_LANE_M, metricRoutePosition(route, cursor).distanceM / projectedScale);
          lane.offsetM = outward ? length : DUCK_LANE_M - length;
          lane.insideFocus = cursor.insideFocus;
        }
        schedule = wildDucksAt(raft, ++currentTick);
      }
      if (!previousFootprint && currentTick < nextTick) {
        schedule = wildDucksAt(raft, nextTick);
        currentTick = nextTick;
        lanes.forEach((lane, i) => {
          lane.offsetM = Math.min(DUCK_LANE_M, greatCircleDistance(lane.sample(0), schedule[i].position));
          lane.insideFocus = false;
        });
      }
      return read();
    },
  };
}
