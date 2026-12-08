import type { LivestockGroundSurvey } from "./livestock-route-corridor.ts";
import { buildTile } from "./geometry.ts";
import { rebuildNaturalSurface } from "./natural-surface-mesh.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { lonLatToSource, wrapSourceX } from "./planet.ts";
import type { Tile } from "./world.ts";

type Vertex = { x: number; y: number; z: number };
type CellGrid = Pick<LivestockGroundSurvey, "minX" | "minZ" | "width" | "depth">;
type SourcePoint = Readonly<{ x: number; z: number }>;
type GradePiece = { vertices: Vertex[]; grade: number; tile: number };
type Terrain = { positions: Float32Array; indices: Uint32Array; surfaceVertices: number };
export type TerrainWitness = Readonly<{tile: Pick<Tile,"minX"|"minZ"|"size">; terrain: Terrain}>;
const maxTiles=4;
const areaEpsilon = 1e-8;
const maxFaces = 32000, maxFragmentsPerCell = 96;
const cross = (a: Vertex, b: Vertex, p: Vertex) =>
  (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

// Sutherland–Hodgman clipping; carry the terrain height at every crossing.
function clip(points: readonly Vertex[], side: (p: Vertex) => number) {
  const result: Vertex[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length], da = side(a), db = side(b);
    if (da >= 0) result.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return result;
}
const area = (poly: readonly Vertex[]) => {
  let twice = 0;
  for (let i = 1; i + 1 < poly.length; i++) twice += cross(poly[0], poly[i], poly[i + 1]);
  return Math.abs(twice) / 2;
};
function sharedArea(a: readonly Vertex[], b: readonly Vertex[]) {
  let p = [...a];
  for (let k = 0; k < b.length && p.length; k++) {
    const start = b[k], end = b[(k + 1) % b.length];
    p = clip(p, v => cross(start, end, v));
  }
  return area(p);
}

// Float32 heights and clipping can introduce tiny differences, even at the
// same physical point. This is a witness-agreement tolerance, not a step limit.
const seamHorizontalEpsilon=1e-6, seamHeightEpsilon=.005;
function mismatchedSeam(a: GradePiece,b: GradePiece) {
  if(a.tile===b.tile)return false;
  const pointDisagrees=(p:Vertex,poly:readonly Vertex[])=>poly.some((s,i)=>{
    const e=poly[(i+1)%poly.length],dx=e.x-s.x,dz=e.z-s.z,len=Math.hypot(dx,dz);
    if(len<=seamHorizontalEpsilon)return false;
    const along=((p.x-s.x)*dx+(p.z-s.z)*dz)/len;
    if(along < -seamHorizontalEpsilon || along > len+seamHorizontalEpsilon ||
      Math.abs(cross(s,e,p))>len*seamHorizontalEpsilon)return false;
    const t=Math.min(1,Math.max(0,along/len));
    return Math.abs(p.y-(s.y+(e.y-s.y)*t))>seamHeightEpsilon;
  });
  // The difference along a shared straight edge is linear: its maximum
  // absolute value is at an overlap endpoint, a vertex from either fragment.
  return a.vertices.some(p=>pointDisagrees(p,b.vertices)) || b.vertices.some(p=>pointDisagrees(p,a.vertices));
}

/** A conservative upper grade bound for each wholly covered 1 m cell.
 * Accumulate all adjacent top fragments in the same frame before assessing
 * coverage. Unknown coverage, double surfaces and missing faces yield null.
 * This is geometry only: never infer dry/legal/collision from it. */
export function emittedTerrainGradeCells(origin: SourcePoint, grid: CellGrid,
  witnesses: readonly TerrainWitness[]): readonly (number | null)[] | null {
  const {minX,minZ,width,depth}=grid;
  if (![origin.x,origin.z].every(Number.isFinite)
    || ![minX,minZ,width,depth].every(Number.isInteger)
    || !(width>0 && depth>0 && width<=32 && depth<=32) || Math.abs(minX)>64 || Math.abs(minZ)>64
    || witnesses.length===0 || witnesses.length>maxTiles) return null;
  const units=sourceUnitsPerMetreAt(origin.z);
  const pieces: Array<GradePiece[] | null> = Array.from({ length: width * depth }, () => []);
  const seen=new Set<string>();
  for (const {tile,terrain} of witnesses) {
    const {positions,indices,surfaceVertices}=terrain;
    if (![tile.minX,tile.minZ,tile.size].every(Number.isFinite) || !(tile.size>0 && tile.size<=64)
      || !Number.isInteger(surfaceVertices) || surfaceVertices<=0 || positions.length%3
      || surfaceVertices*3>positions.length || indices.length%3 || indices.length/3>maxFaces) return null;
    const cx=wrapSourceX(tile.minX+tile.size/2-origin.x),cz=tile.minZ+tile.size/2-origin.z;
    const key=`${cx}/${cz}/${tile.size}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const vertex=(i:number):Vertex=>({
      x:(cx+positions[i*3])/units.x,y:positions[i*3+1],z:(cz+positions[i*3+2])/units.z,
    });
    for (let i = 0; i < indices.length; i += 3) {
      const ids = [indices[i], indices[i + 1], indices[i + 2]];
      if (ids.some(id => id * 3 + 2 >= positions.length)) return null;
      if (ids.some(id => id >= surfaceVertices)) continue;
      const a = vertex(ids[0]), b = vertex(ids[1]), c = vertex(ids[2]);
      if (![a, b, c].every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) return null;
      const det = cross(a, b, c);
      if (Math.abs(det) < 1e-12) continue;
      const dy = b.y - a.y, dz = c.y - a.y;
      const slopeX = (dy * (c.z - a.z) - dz * (b.z - a.z)) / det;
      const slopeZ = (dz * (b.x - a.x) - dy * (c.x - a.x)) / det;
      // Metres in the fixed survey frame; account also for changing latitude
      // over the triangle from that frame (greatest source units per physical metre).
      const loSourceZ = origin.z + Math.min(a.z, b.z, c.z) * units.z,
        hiSourceZ = origin.z + Math.max(a.z, b.z, c.z) * units.z;
      const grade = Math.hypot(slopeX * Math.max(sourceUnitsPerMetreAt(loSourceZ).x, sourceUnitsPerMetreAt(hiSourceZ).x) / units.x, slopeZ);
      const tri = det > 0 ? [a, b, c] : [a, c, b];
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) - minX));
      const x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x) - minX));
      const z0 = Math.max(0, Math.floor(Math.min(a.z, b.z, c.z) - minZ));
      const z1 = Math.min(depth - 1, Math.floor(Math.max(a.z, b.z, c.z) - minZ));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const k = z * width + x, q = pieces[k], left = x + minX, top = z + minZ;
        if (!q) continue;
        const poly = clip(clip(clip(clip(tri, p => p.x - left), p => left + 1 - p.x), p => p.z - top), p => top + 1 - p.z);
        if (area(poly) <= 0) continue;
        if (q.length >= maxFragmentsPerCell || !Number.isFinite(grade)) pieces[k] = null;
        else q.push({ vertices: poly, grade, tile:seen.size });
      }
    }
  }
  const grades=pieces.map(q => {
    if (!q || !q.length) return null;
    let covered = 0, maxGrade = 0;
    for (let i = 0; i < q.length; i++) {
      covered += area(q[i].vertices);
      maxGrade = Math.max(maxGrade, q[i].grade);
      for (let j = 0; j < i; j++) if (sharedArea(q[i].vertices, q[j].vertices) > areaEpsilon || mismatchedSeam(q[i],q[j])) return null;
    }
    return Math.abs(covered - 1) <= areaEpsilon ? maxGrade : null;
  });
  if(witnesses.length===1)return grades;
  // A tile seam can also lie exactly on a survey-cell boundary, including a
  // shared corner. Invalidate both covered cells regardless of witness order.
  const covered=grades.map(g=>g!==null);
  for(let z=0;z<depth;z++)for(let x=0;x<width;x++){
    const i=z*width+x;
    if(!covered[i])continue;
    for(const [dx,dz] of [[1,0],[-1,1],[0,1],[1,1]]){
      const j=(z+dz)*width+x+dx;
      if(x+dx<0||x+dx>=width||z+dz>=depth||!covered[j])continue;
      if(pieces[i]!.some(a=>pieces[j]!.some(b=>mismatchedSeam(a,b)))) grades[i]=grades[j]=null;
    }
  }
  return grades;
}

/** Intersect independent access/dry/solid assertions with continuous
 * emitted terrain slope evidence. Rendering cannot grant access or dry ground. */
export function withLivestockTerrainWitnesses(survey: LivestockGroundSurvey,
  witnesses: readonly TerrainWitness[]): LivestockGroundSurvey | null {
  const {origin,width,depth}=survey;
  if (!(Math.abs(origin.lon)<=Math.PI && Math.abs(origin.lat)<Math.PI/2)
    || survey.cells.length!==width*depth) return null;
  const grades=emittedTerrainGradeCells(lonLatToSource(origin.lon,origin.lat),survey,witnesses);
  return grades ? { ...survey, cells: Array.from(survey.cells,(cell,i)=>{
    const grade=grades[i];
    return cell && grade!==null && Number.isFinite(cell.maxGrade) && cell.maxGrade>=0
      ? {...cell,maxGrade:Math.max(cell.maxGrade,grade)} : null;
  }) } : null;
}

/** Accept only explicitly supplied, bounded emitted detail tiles. A missing or
 * unrebuildable tile never becomes a flat plane. */
export function withLivestockTerrainGrades(survey: LivestockGroundSurvey,
  tiles: readonly Tile[]): LivestockGroundSurvey | null {
  const {origin,width,depth,minX,minZ}=survey;
  if (!(Math.abs(origin.lon)<=Math.PI && Math.abs(origin.lat)<Math.PI/2)
    || ![width,depth,minX,minZ].every(Number.isInteger) || width<1 || depth<1 || width>32 || depth>32
    || Math.abs(minX)>64 || Math.abs(minZ)>64 || survey.cells.length!==width*depth
    || tiles.length===0 || tiles.length>maxTiles || new Set(tiles.map(t=>t.key)).size!==tiles.length
    || tiles.some(t=>!(t.size>=2 && t.size<=64) || ![t.minX,t.minZ].every(Number.isFinite))) return null;
  const witnesses: TerrainWitness[]=[];
  for (const tile of tiles) {
    const surface=rebuildNaturalSurface(tile,buildTile(tile,{terrainOnly:true}).terrain);
    if (!surface.replaced) return null;
    witnesses.push({tile,terrain:{
      positions:surface.geometry.positions,indices:surface.geometry.indices,surfaceVertices:surface.surfaceVertices,
    }});
  }
  return withLivestockTerrainWitnesses(survey,witnesses);
}
