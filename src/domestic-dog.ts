import { localDayIndex, localSecondOfDay } from "./clock.ts";
import {livingWindowPhase} from "./living-schedule-window.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE, SOURCE_PRESENTATION_WIDTH, sourceToLonLat, wrapSourceX } from "./planet.ts";

export type DogPoint = Readonly<{ x: number; z: number }>;
export type DogHousehold = Readonly<{
  settlementId: string; homeId: string; ownerId: string;
  /** Exterior resting anchor, not the house centre or threshold. */
  home: DogPoint;
  facingRad: number;
}>;
export type RegisteredDog = Readonly<{ id: string; settlementId: string; homeId: string; ownerId: string }>;
export type DogGround = Readonly<{
  at: (point: DogPoint) => Readonly<{ elevation: number; grade: number }> | null;
  /** Full swept occupancy, access and dry ground for this dog/home pair.
   * False for unknown spans. Probing only the endpoints cannot certify a segment. */
  certifies: (from: DogPoint, to: DogPoint, radiusM: number) => boolean;
}>;
type DogNode = DogPoint & Readonly<{ elevation: number; distance: number }>;
export type DomesticDog = Readonly<{
  code: string; homeId: string; ownerId: string; lon: number; facingRad: number; lane: readonly DogNode[];
}>;

const morning = 7 * 3600, afternoon = 15 * 3600;
export const DOG_WALK_MPS = 1.25, DOG_SNIFF_TICKS = 18;
export type DogAction = "home" | "outbound" | "sniff" | "returning";
const radiusM = .45, maxRouteM = 45;
export const DOG_MAX_GRADE = Math.tan(18 * Math.PI / 180);
const validPoint = (p: DogPoint) => p.x >= -SOURCE_PRESENTATION_WIDTH / 2 && p.x < SOURCE_PRESENTATION_WIDTH / 2
  && Math.abs(p.z) < SOURCE_PRESENTATION_POLE_DISTANCE;
const samePoint = (a: DogPoint, b: DogPoint) => a.x === b.x && a.z === b.z;
const interpolate = (a: DogPoint, b: DogPoint, t: number): DogPoint =>
  t === 0 ? a : t === 1 ? b : { x: wrapSourceX(a.x + wrapSourceX(b.x - a.x) * t), z: a.z + (b.z - a.z) * t };
function digest(s: string) {
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/** Consume supplied owned access and a complete route, without minting a pet,
 * placing a kennel, or trying other sites. */
export function resolveDomesticDog(home: DogHousehold, record: RegisteredDog | null,
  route: readonly DogPoint[], ground: DogGround, seed: string, generation: string): DomesticDog | null {
  if (!record?.id || !seed || !generation || !home.settlementId || !home.homeId || !home.ownerId
    || record.settlementId !== home.settlementId || record.homeId !== home.homeId || record.ownerId !== home.ownerId
    || !validPoint(home.home) || !Number.isFinite(home.facingRad) || route.length < 2 || route.length > 24
    || !route.every(validPoint) || !samePoint(route[0], home.home)) return null;
  const lane: DogNode[] = [];
  const metres = sourceUnitsPerMetreAt(home.home.z);
  const distance = (a: DogPoint, b: DogPoint) =>
    Math.hypot(wrapSourceX(b.x - a.x) / metres.x, (b.z - a.z) / metres.z);
  if (!(distance(home.home, route.at(-1)!) >= 3)) return null;
  let travelled = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], length = distance(a, b);
    if (!(length >= .1) || travelled + length > maxRouteM) return null;
    const samples = Math.ceil(length / .5);
    for (let s = i === 1 ? 0 : 1; s <= samples; s++) {
      const q = interpolate(a, b, s / samples), facts = ground.at(q), prev = lane.at(-1);
      const offset = s / samples * length, d = travelled + offset;
      if (!facts || !Number.isFinite(facts.elevation) || !(facts.grade >= 0 && facts.grade <= DOG_MAX_GRADE)
        || (prev && (Math.abs(prev.elevation - facts.elevation) > DOG_MAX_GRADE * (d - prev.distance)
          || !ground.certifies(prev, q, radiusM)))) return null;
      lane.push(Object.freeze({ ...q, distance: d, elevation: facts.elevation }));
    }
    travelled += length;
  }
  return Object.freeze({ code: [seed, generation, home.homeId, "PET", "DOG", record.id].map(encodeURIComponent).join("/"),
    homeId: home.homeId, ownerId: home.ownerId, facingRad: home.facingRad,
    lon: sourceToLonLat(home.home.x, home.home.z).lon, lane: Object.freeze(lane) });
}

export function dogWalkStart(dog: DomesticDog, localDay: number, period: "morning" | "afternoon") {
  return (period === "morning" ? morning : afternoon) + digest(`${dog.code}/WALK/${localDay}/${period}`) % 300;
}

/** Single authoritative state at a Fantasy tick, regardless of caller/focus. */
export function domesticDogAt(dog: DomesticDog, tick: number) {
  return domesticDogPresentationAt(dog,tick,0).state;
}

/** Sample the certified polyline in the same logical interval. A fractional
 * pose is never saved, and can never advance the authority clock or schedule. */
export function domesticDogPresentationAt(dog: DomesticDog, tick: number, fraction: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  if(!Number.isFinite(fraction)||fraction<0||fraction>=1)throw new RangeError("Expected fraction in [0,1)");
  const {distance, action}=dogNativeWalkAt(dog,tick,fraction);
  return dogPresentationAtDistance(dog,distance,action);
}

export const dogWalkTicks = (dog:DomesticDog) => Math.ceil(dog.lane.at(-1)!.distance / DOG_WALK_MPS);

export function dogNativeWalkAt(dog:DomesticDog,tick:number,fraction=0) {
  const second = localSecondOfDay(tick, dog.lon), day = localDayIndex(tick, dog.lon);
  const end = dog.lane.at(-1)!;
  const travelSeconds = dogWalkTicks(dog);
  const period = second < afternoon ? "morning" : "afternoon";
  const t = second - dogWalkStart(dog, day, period) + fraction;
  let distance = 0, action:DogAction = "home";
  const phase=livingWindowPhase(t,travelSeconds,DOG_SNIFF_TICKS);
  // Preserve native multiply-then-divide distance and fractional precision.
  if (phase === "outbound") {
    action = "outbound"; distance = end.distance * t / travelSeconds;
  } else if (phase === "dwell") {
    action = "sniff"; distance = end.distance;
  } else if (phase === "returning") {
    action = "returning"; distance = end.distance * (2 * travelSeconds + DOG_SNIFF_TICKS - t) / travelSeconds;
  }
  return {distance,action,second,day,period,t};
}

export function dogPresentationAtDistance(dog:DomesticDog,distance:number,action:DogAction) {
  const {lane}=dog,end=lane.at(-1)!;
  let lo = 0, hi = lane.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >>> 1;
    if (lane[mid].distance < distance || (lane[mid].distance === distance && action !== "returning")) lo = mid;
    else hi = mid;
  }
  const a = lane[lo], b = lane[hi], part = (distance - a.distance) / (b.distance - a.distance);
  const p = interpolate(a, b, part), scale = sourceUnitsPerMetreAt(p.z), reverse = action === "returning" ? -1 : 1;
  // Source +Z is south; actors use bearings clockwise from canonical north.
  const bearing = action === "home" ? Math.atan2(Math.sin(dog.facingRad), -Math.cos(dog.facingRad)) : Math.atan2(
    reverse * wrapSourceX(b.x - a.x) / scale.x, -reverse * (b.z - a.z) / scale.z);
  const state={code:dog.code,homeId:dog.homeId,ownerId:dog.ownerId,action,bearing,atHome:distance===0,
    position:{...sourceToLonLat(p.x,p.z),elevation:a.elevation+(b.elevation-a.elevation)*part}};
  return {state,travelM:action==="returning"?end.distance-distance:distance};
}
