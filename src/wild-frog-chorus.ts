import {livingWindowPhase} from "./living-schedule-window.ts";
import { localDayIndex, localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { canonicalCell, enuToPosition, type CanonicalPosition, type LonLat } from "./planet.ts";

const BANK_CLASSES = new Set<TerrainClass>(["meadow", "grassland", "temperate-forest", "lake"]);
const BANK_GRADE = Math.tan(15 * Math.PI / 180);
export const FROG_HOP_M = 1.2, FROG_NATIVE_HOP_SECONDS = 6;
const HOP_M = FROG_HOP_M, laneGapM = 1.1, hopSteps = 6;

export type FrogBankSample = Readonly<{
  terrain: TerrainClass;
  grade: number;
  elevation: number;
  unreserved: boolean;
  walkable: boolean;
  water: Readonly<{ kind: "lake" | "river" | "ocean"; code: string; depthM: number }> | null;
}>;
export type FrogBank = Readonly<{ shore: LonLat; waterCode: string; towardWater: number; edgeProbeM?: number }>;
type Frog = Readonly<{code:string;bank:CanonicalPosition;heights:readonly number[]}>;
export type WildFrogChorus = Readonly<{code:string;shore:LonLat;towardWater:number;members:readonly Frog[]}>;

function digest(text:string) {
  let h=2166136261;
  for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
  return h>>>0;
}

export function frogOffset(p:LonLat,bearing:number,metres:number):LonLat {
  const q=enuToPosition({east:Math.sin(bearing)*metres,north:Math.cos(bearing)*metres,up:0},{...p,elevation:0});
  return {lon:q.lon,lat:q.lat};
}

function bankLegal(s:FrogBankSample) {
  return s.unreserved && s.walkable && s.water===null && BANK_CLASSES.has(s.terrain) &&
    Number.isFinite(s.elevation) && Number.isFinite(s.grade) && s.grade>=0 && s.grade<=BANK_GRADE;
}

/** Bounded bank pilot. A lawful narrow strip needs verified, adjacent fresh
 * water at every member's lane, but the first hop cycle stays on dry ground. */
export function resolveWildFrogChorus(bank:FrogBank,seed:string,generation:string,
  sample:(p:LonLat)=>FrogBankSample,certifies?:(a:LonLat,b:LonLat)=>boolean):WildFrogChorus|null {
  const {shore,waterCode,towardWater,edgeProbeM=1.6}=bank;
  if(!waterCode || !Number.isFinite(shore.lon) || Math.abs(shore.lon)>Math.PI ||
    !Number.isFinite(shore.lat) || Math.abs(shore.lat)>=Math.PI/2 || !Number.isFinite(towardWater) ||
    !Number.isFinite(edgeProbeM) || edgeProbeM<=0 || edgeProbeM>8 || !bankLegal(sample(shore))) return null;
  const cell=canonicalCell(shore.lon,shore.lat,12,seed,generation),
    code=`${cell.id}/WILD/frogs/WATER/${encodeURIComponent(waterCode)}/HERD/0`,
    count=2+digest(code+"/COUNT")%3,members:Frog[]=[];
  for(let i=0;i<count;i++) {
    const moveSide=(i-(count-1)/2)*laneGapM,
      p=frogOffset(shore,towardWater+Math.PI/2,moveSide),
      edge=sample(frogOffset(p,towardWater,edgeProbeM));
    if(certifies && (!certifies(shore,p) || !certifies(p,frogOffset(p,towardWater+Math.PI,HOP_M)))) return null;
    if(!edge.unreserved || !edge.water || edge.water.kind==="ocean" || edge.water.code!==waterCode ||
      !Number.isFinite(edge.water.depthM) || edge.water.depthM<.02) return null;
    // Habitat proximity only, not a route to the water. Reject man-made
    // barriers and other waters; the frogs never traverse this strip.
    const bankSteps=Math.ceil(edgeProbeM/.5);
    let enteredWater=false;
    for(let step=1;step<bankSteps;step++){
      const strip=sample(frogOffset(p,towardWater,edgeProbeM*step/bankSteps));
      if(!strip.unreserved || (strip.water
        ? strip.water.code!==waterCode || strip.water.kind!==edge.water.kind
        : enteredWater)) return null;
      enteredWater ||= strip.water!==null;
    }
    const heights:number[]=[];
    for(let k=0;k<=hopSteps;k++) {
      const ground=sample(frogOffset(p,towardWater+Math.PI,HOP_M*k/hopSteps));
      if(!bankLegal(ground) || (k>0 && Math.abs(ground.elevation-heights[k-1])>BANK_GRADE*(HOP_M/hopSteps))) return null;
      heights.push(ground.elevation);
    }
    members.push(Object.freeze({code:`${code}/${i}`,bank:Object.freeze({...p,elevation:heights[0]}),heights:Object.freeze(heights)}));
  }
  return Object.freeze({code,shore:Object.freeze({...shore}),towardWater,members:Object.freeze(members)});
}

type FrogAction = "bask" | "hop" | "croak";

export function frogAtLaneFraction(chorus: WildFrogChorus, frog: Frog,
  fraction: number, action: FrogAction, awayFromWater: boolean) {
  const liftM = action === "hop" ? .13 * 4 * fraction * (1 - fraction) : 0;
  const k=Math.min(hopSteps-1,Math.floor(fraction*hopSteps)),
    t=fraction*hopSteps-k,elevation=frog.heights[k]*(1-t)+frog.heights[k+1]*t;
  const bearing=chorus.towardWater+(awayFromWater?Math.PI:0);
  return {code:frog.code,action,liftM,bearing,
    position:{...frogOffset(frog.bank,chorus.towardWater+Math.PI,HOP_M*fraction),elevation}};
}

export function wildFrogIntentAt(chorus:WildFrogChorus,tick:number) {
  if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError("Expected a non-negative Fantasy tick");
  const seconds=localSecondOfDay(tick,chorus.shore.lon),day=localDayIndex(tick,chorus.shore.lon);
  return chorus.members.map(frog=>{
    const phase=(seconds+digest(`${frog.code}/${day}/HOP`)%17)%90;
    const window=livingWindowPhase(phase-23,FROG_NATIVE_HOP_SECONDS,27),
      away=window==="outbound"||window==="dwell";
    let action:FrogAction="bask",fraction=0;
    if(window==="outbound"){action="hop";fraction=(phase-23)/FROG_NATIVE_HOP_SECONDS;}
    else if(window==="dwell"){action="croak";fraction=1;}
    else if(window==="returning"){action="hop";fraction=1-(phase-56)/FROG_NATIVE_HOP_SECONDS;}
    return {action, fraction, away, target: away ? 1 : 0};
  });
}

export function wildFrogsAt(chorus:WildFrogChorus,tick:number) {
  return wildFrogIntentAt(chorus,tick).map(({fraction,action,away},i)=>
    frogAtLaneFraction(chorus,chorus.members[i],fraction,action,away));
}
