import type { LivestockWaterCertificate } from "./livestock-water-access.ts";
import { lonLatToSource, wrapSourceX, type LonLat } from "./planet.ts";
import { livestockClearsCanonicalRiver } from "./livestock-river-sweep.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";

type Point = Readonly<{ x: number; z: number }>;
type Rect = Readonly<{ minX: number; minZ: number; maxX: number; maxZ: number }>;
export type LivestockGroundCell = Readonly<{
  access: "public" | "owned";
  ownerId?: string;
  dry: boolean;
  clear: boolean;
  maxGrade: number;
}>;
export type LivestockGroundSurvey = Readonly<{
  // Row-major, closed 1 m cells in the source-metric frame at origin.
  origin: LonLat;
  minX: number;
  minZ: number;
  width: number;
  depth: number;
  // Each assertion must cover the entire cell, not just sampled points.
  cells: readonly (LivestockGroundCell | null)[];
  // Conservative bounds of known solids, including sub-cell solid features.
  solids: readonly Rect[];
}>;

const epsilon = .00001;
const finiteRect = (r: Rect) => [r.minX,r.minZ,r.maxX,r.maxZ].every(Number.isFinite)
  && r.minX <= r.maxX && r.minZ <= r.maxZ;
const valid = (p: LonLat) => Math.abs(p.lon) <= Math.PI && Math.abs(p.lat) < Math.PI / 2;

/** Closed swept box against the closed rectangle. Treat near corner grazing
 * as blocked rather than underestimate the circular footprint. */
function hits(a: Point,b: Point,r: Rect,pad: Point) {
  let entry=0,exit=1;
  for (const [start,end,min,max,margin] of [
    [a.x,b.x,r.minX,r.maxX,pad.x],[a.z,b.z,r.minZ,r.maxZ,pad.z],
  ]) {
    const d=end-start;
    if (d===0) {
      if (start<min-margin || start>max+margin) return false;
    } else {
      const u=(min-margin-start)/d,v=(max+margin-start)/d;
      entry=Math.max(entry,Math.min(u,v));
      exit=Math.min(exit,Math.max(u,v));
      if (entry>exit) return false;
    }
  }
  return true;
}

/** Geometry/access predicate shared by water and stable routes. This takes
 * independent whole-cell evidence; it neither generates a route nor grants
 * access. Rebuild after any Simulation change to occupancy/access. */
export function livestockCorridorCertificate(ownerId: string, maxGrade: number,
  survey: LivestockGroundSurvey | null): LivestockWaterCertificate | null {
  if (!ownerId || !Number.isFinite(maxGrade) || maxGrade<0 || !survey || !valid(survey.origin)) return null;
  const {minX,minZ,width,depth}=survey, maxX=minX+width, maxZ=minZ+depth;
  if (![minX,minZ,width,depth].every(Number.isInteger)
    || minX>0 || minZ>0 || maxX<=0 || maxZ<=0 || width>256 || depth>256 || width*depth>16384
    || survey.cells.length!==width*depth || survey.solids.length>1024) return null;
  const origin=lonLatToSource(survey.origin.lon,survey.origin.lat);
  const scale=sourceUnitsPerMetreAt(origin.z);
  const local=(p: LonLat): Point => {
    const q=lonLatToSource(p.lon,p.lat);
    return {x:wrapSourceX(q.x-origin.x)/scale.x,z:(q.z-origin.z)/scale.z};
  };
  const xPadScale=Math.max(sourceUnitsPerMetreAt(origin.z+minZ*scale.z).x,
    sourceUnitsPerMetreAt(origin.z+maxZ*scale.z).x)/scale.x;
  const solids=survey.solids.map(s=>({...s}));
  if (!solids.every(finiteRect)) return null;
  const legal=Array.from(survey.cells,c=>c?.clear===true && c.dry===true
    && c.maxGrade>=0 && c.maxGrade<=maxGrade
    && (c.access==="public" ? c.ownerId===undefined : c.access==="owned" && c.ownerId===ownerId));
  return (from,to,radius) => {
    if (!(radius>0 && radius<=1.5) || !valid(from) || !valid(to)) return false;
    const a=local(from),b=local(to),pad={x:radius*xPadScale+epsilon,z:radius+epsilon};
    const loX=Math.min(a.x,b.x)-pad.x,hiX=Math.max(a.x,b.x)+pad.x;
    const loZ=Math.min(a.z,b.z)-pad.z,hiZ=Math.max(a.z,b.z)+pad.z;
    if (loX<=minX || loZ<=minZ || hiX>=maxX || hiZ>=maxZ || Math.hypot(a.x-b.x,a.z-b.z)>26) return false;
    for (let z=Math.ceil(loZ)-1;z<=Math.floor(hiZ);z++)
      for (let x=Math.ceil(loX)-1;x<=Math.floor(hiX);x++)
        if (!legal[(z-minZ)*width+x-minX]
          && hits(a,b,{minX:x,minZ:z,maxX:x+1,maxZ:z+1},pad)) return false;
    return !solids.some(s=>hits(a,b,s,pad)) && livestockClearsCanonicalRiver(from,to,radius);
  };
}
