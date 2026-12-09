import { certifyEagleRimSupport, EAGLE_RIM_SUPPORT_RADIUS_M, type EagleSupportFacet } from "./eagle-rim-support.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import type { FinalSurface } from "./final-surface.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE, SOURCE_PRESENTATION_POLE_DISTANCE, sourceToLonLat, wrapSourceX, type CanonicalPosition } from "./planet.ts";
import { landformAt, landformCell } from "./wilderness-terrain.ts";
import { finalSurfaceAt, tileForPosition, type Tile } from "./world.ts";

type CliffPoint = Readonly<{ x: number; z: number; position: Readonly<CanonicalPosition> }>;
export type SeededEagleCliffCandidate = Readonly<{
  cliffId: string;
  openBearing: number;
  rim: CliffPoint;
  face: CliffPoint;
  foot: CliffPoint;
  reliefM: number;
}>;

const unreservedDry = (q: FinalSurface) =>
  q.water.kind === "none" && q.deckHeight === null && q.reservedUse === null
  && q.groundMaterialOwnerId === null && Number.isFinite(q.groundHeight);

/** Fixed formation address only, no visibility or exploratory territory search.
 * The rim is a terrain witness, not a flat eyrie, spawn or airspace certificate. */
export function seededEagleCliffForCell(xCell: number, zCell: number): SeededEagleCliffCandidate | null {
  if (!Number.isSafeInteger(xCell) || !Number.isSafeInteger(zCell)
    || Math.abs(zCell) >= SOURCE_PRESENTATION_POLE_DISTANCE / 256) return null;
  const form = landformCell(xCell, zCell);
  if (form?.kind !== "cliff") return null;
  const metric = sourceUnitsPerMetreAt(form.z), s = Math.sin(form.yaw), c = Math.cos(form.yaw);
  const probe = (distanceM: number) => {
    // Local cliff recipe rises in +b. The outward vector is -b, i.e. east=sin(yaw), north=cos(yaw).
    const x = wrapSourceX(form.x + distanceM * s * metric.x), z = form.z - distanceM * c * metric.z;
    if (landformAt(x, z)?.f.code !== form.code) return null;
    const q = finalSurfaceAt(x, z);
    if (!unreservedDry(q)) return null;
    const point = Object.freeze({ x, z, position: Object.freeze({ ...sourceToLonLat(x, z), elevation: q.groundHeight }) });
    return { q, point };
  };
  const rim = probe(-6), face = probe(0), foot = probe(6);
  if (!rim || !face || !foot || !rim.q.walkable || !foot.q.walkable || face.q.walkable
    || face.q.groundMaterial !== "Highlands" || rim.q.groundHeight <= face.q.groundHeight
    || face.q.groundHeight <= foot.q.groundHeight) return null;
  const reliefM = rim.q.groundHeight - foot.q.groundHeight;
  if (reliefM < 10) return null;
  return Object.freeze({ cliffId: form.code, openBearing: form.yaw,
    rim: rim.point, face: face.point, foot: foot.point, reliefM });
}

type EagleTerrainPatch=Readonly<{tile:Tile; terrain:Readonly<{positions:Float32Array;indices:Uint32Array}>}>;
/** Required finest native terrain pieces, including any support-footprint seam.
 * Small bounded pad, not an exploratory scan. Extra margin only selects tiles. */
export function eagleRimSupportTiles(cliff:SeededEagleCliffCandidate): readonly Tile[] {
  const metric=sourceUnitsPerMetreAt(cliff.rim.z), reach=EAGLE_RIM_SUPPORT_RADIUS_M+.01;
  const tiles=new Map<string,Tile>();
  for(const dx of [-reach,reach])for(const dz of [-reach,reach]){
    const tile=tileForPosition(wrapSourceX(cliff.rim.x+dx*metric.x),cliff.rim.z+dz*metric.z);
    tiles.set(tile.key,tile);
  }
  return [...tiles.values()];
}

/** Read the exact worker-emitted terrain in the renderer's local frame. This
 * only certifies the landing pad; scenery/airspace can still veto any eagle. */
export function inspectEmittedEagleRim(cliff:SeededEagleCliffCandidate, supplied:readonly EagleTerrainPatch[]) {
  const required=eagleRimSupportTiles(cliff), missing={ok:false,why:"incomplete"} as const,
    invalid={ok:false,why:"invalid"} as const;
  if(!required.length||supplied.length!==required.length)return missing;
  const frame=new LocalRenderFrame(cliff.rim.x,cliff.rim.z), facets:EagleSupportFacet[]=[];
  let faces=0;
  for(const tile of required){
    const patch=supplied.find(p=>p.tile.key===tile.key&&p.tile.level===tile.level&&
      p.tile.minX===tile.minX&&p.tile.minZ===tile.minZ&&p.tile.size===tile.size);
    if(!patch)return missing;
    const {positions:p,indices}=patch.terrain;
    if(!(p instanceof Float32Array)||!(indices instanceof Uint32Array)||!indices.length||p.length%3||indices.length%3)
      return invalid;
    faces+=indices.length/3;
    if(faces>262144)return invalid;
    const tr=frame.patchTransform(tile), yaw=tr.yawDegrees*Math.PI/180, c=Math.cos(yaw),s=Math.sin(yaw),
      toPoint=(i:number)=>({east:(tr.x+c*p[i]+s*p[i+2])*SCALE,
        north:-(tr.z-s*p[i]+c*p[i+2])*SCALE,up:p[i+1]*SCALE-cliff.rim.position.elevation});
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,d=indices[i+2]*3;
      if(Math.max(a,b,d)+2>=p.length)return invalid;
      const u=toPoint(a),v=toPoint(b),w=toPoint(d);
      if(![u,v,w].every(p=>[p.east,p.north,p.up].every(Number.isFinite)))return invalid;
      const r=EAGLE_RIM_SUPPORT_RADIUS_M;
      if(Math.max(u.east,v.east,w.east)<-r||Math.min(u.east,v.east,w.east)>r||
        Math.max(u.north,v.north,w.north)<-r||Math.min(u.north,v.north,w.north)>r)continue;
      facets.push([u,v,w]);
      if(facets.length>4096)return invalid;
    }
  }
  return certifyEagleRimSupport(facets);
}
