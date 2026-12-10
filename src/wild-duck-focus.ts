import { TIME_SCALE } from "./clock.ts";
import { advanceFocusRoute, metricCursorAt, metricRoutePosition, prepareMetricRoute,
  type FocusFootprint, type MetricRoutePoint } from "./focus-locomotion.ts";
import { greatCircleDistance, type LonLat } from "./planet.ts";
import { duckOffset, duckSwimCycleAt, wildDucksAt, SWIM_LEG_M as DUCK_LANE_M, LEG_SECONDS,
  DUCK_DABBLE_TICKS, DUCK_RETURN_TICK, DUCK_SWIM_START_TICK, type WildDuckRaft, type WildDuckState } from "./wild-duck-raft.ts";

/** A first species calibration for sustained ordinary paddling, not a sprint. */
export const OBSERVED_DUCK_PADDLE_MPS = 0.6;
type SwimPhase = "outbound" | "dabble" | "inbound" | "preen";

const nativePhase = (t:number):SwimPhase => t < DUCK_SWIM_START_TICK ? "preen"
  : t < DUCK_SWIM_START_TICK + LEG_SECONDS ? "outbound"
  : t < DUCK_RETURN_TICK ? "dabble"
  : t < DUCK_RETURN_TICK + LEG_SECONDS ? "inbound" : "preen";

/** Carry an already-certified swim. A scheduled return is not permission to
 * abandon an observed outbound leg, or to claim the duck is already feeding. */
export function trackWildDuckRaft(raft: WildDuckRaft, tick: number, toMetric: (position: LonLat) => MetricRoutePoint) {
  const atStart = wildDucksAt(raft, tick);
  const lanes = raft.members.map((member, i) => {
    const sample = (m: number) => duckOffset(member.bankward, raft.inwardBearing, raft.firstWetOffsetM + m);
    const bankward = sample(0);
    const forward = prepareMetricRoute([toMetric(bankward), toMetric(sample(DUCK_LANE_M))]);
    const backward = prepareMetricRoute([...forward.points].reverse());
    if (forward.lengthM < 1e-3) throw new RangeError("Duck lane projection collapsed");
    const projectedScale = forward.lengthM / DUCK_LANE_M;
    const cycle = duckSwimCycleAt(raft,member.code,tick),phase=nativePhase(cycle);
    return { member, sample, forward, backward, projectedScale, phase,
      waitUntil:phase==="dabble"?tick+DUCK_RETURN_TICK-cycle:0,
      offsetM: phase==="preen"?0:phase==="dabble"?DUCK_LANE_M:
        Math.min(DUCK_LANE_M, greatCircleDistance(bankward, atStart[i].position)), insideFocus: false };
  });
  let currentTick = tick;

  function read(): WildDuckState[] {
    return lanes.map(({ member, sample, offsetM,phase }) => ({
      code:member.code, action:phase==="preen"||phase==="dabble"?phase:"swim",
      position:{...sample(offsetM),elevation:raft.waterElevation},
      bearing:raft.inwardBearing+(phase==="inbound"?Math.PI:0),
    }));
  }

  function matchesNative() {
    const schedule=wildDucksAt(raft,currentTick);
    return lanes.every((lane,i)=>{
      const cycle=duckSwimCycleAt(raft,lane.member.code,currentTick);
      return lane.phase===nativePhase(cycle)&&greatCircleDistance(lane.sample(lane.offsetM),schedule[i].position)<=1e-6
        &&(lane.phase!=="dabble"||lane.waitUntil===currentTick+DUCK_RETURN_TICK-cycle);
    });
  }
  function sync(tick:number) {
    const schedule=wildDucksAt(raft,tick);
    for(const [i,lane] of lanes.entries()) {
      const cycle=duckSwimCycleAt(raft,lane.member.code,tick);
      lane.phase=nativePhase(cycle);
      lane.waitUntil=lane.phase==="dabble"?tick+DUCK_RETURN_TICK-cycle:0;
      lane.offsetM=lane.phase==="preen"?0:lane.phase==="dabble"?DUCK_LANE_M:
        Math.min(DUCK_LANE_M,greatCircleDistance(lane.sample(0),schedule[i].position));
      lane.insideFocus=false;
    }
    currentTick=tick;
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
      while (currentTick < nextTick) {
        if(!previousFootprint&&matchesNative()){sync(nextTick);break;}
        currentTick++;
        for (const lane of lanes) {
          if(lane.phase==="preen") {
            // Departure requests during busy swims are skipped, never queued.
            if(duckSwimCycleAt(raft,lane.member.code,currentTick)===DUCK_SWIM_START_TICK) {
              lane.phase="outbound";lane.insideFocus=false;
            }
            continue;
          }
          if(lane.phase==="dabble"){
            if(currentTick===lane.waitUntil)lane.phase="inbound";
            continue;
          }
          const outward = lane.phase==="outbound",route=outward?lane.forward:lane.backward;
          const {projectedScale}=lane;
          const progress=(outward?lane.offsetM:DUCK_LANE_M-lane.offsetM)*projectedScale;
          const cursor=advanceFocusRoute(route,metricCursorAt(route,Math.min(progress,route.lengthM),lane.insideFocus),
            1/TIME_SCALE,{nearMps:OBSERVED_DUCK_PADDLE_MPS*projectedScale,
              farMps:DUCK_LANE_M/LEG_SECONDS*TIME_SCALE*projectedScale},previousFootprint);
          const position=metricRoutePosition(route,cursor);
          lane.insideFocus=cursor.insideFocus;
          if(position.arrived){
            lane.offsetM=outward?DUCK_LANE_M:0;
            lane.phase=outward?"dabble":"preen";
            lane.waitUntil=outward?currentTick+DUCK_DABBLE_TICKS:0;
          }else{
            const length=Math.min(DUCK_LANE_M,position.distanceM/projectedScale);
            lane.offsetM=outward?length:DUCK_LANE_M-length;
          }
        }
      }
      return read();
    },
  };
}
