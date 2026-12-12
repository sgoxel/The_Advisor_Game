import type { Enu } from "./planet.ts";

export type CrowObstacleBounds = Readonly<{
  min: Readonly<Enu>;
  max: Readonly<Enu>;
  /** Supply only for the exact wooden support triangles, never a whole tree. */
  branchCode?: string;
}>;

const axes = ["east","north","up"] as const;
const finite = (q: Readonly<Enu>) => axes.every(k => Number.isFinite(q[k]));
const validBounds = (b: CrowObstacleBounds) =>
  finite(b.min) && finite(b.max) && axes.every(k => b.min[k] <= b.max[k]);

/** Axis-aligned boxes enclose actual triangles. Expanded boxes err on the
 * blocked side at corners, never on the clearance side. */
export function crowTriangleBounds(points: readonly [Readonly<Enu>,Readonly<Enu>,Readonly<Enu>],
  branchCode?: string): CrowObstacleBounds | null {
  if (!points.every(finite)) return null;
  const [a,b,c] = points;
  return {
    min: { east:Math.min(a.east,b.east,c.east), north:Math.min(a.north,b.north,c.north), up:Math.min(a.up,b.up,c.up) },
    max: { east:Math.max(a.east,b.east,c.east), north:Math.max(a.north,b.north,c.north), up:Math.max(a.up,b.up,c.up) },
    branchCode,
  };
}

function intersects(a: Readonly<Enu>, b: Readonly<Enu>, box: CrowObstacleBounds, margin: number): boolean {
  let first=0,last=1;
  for (const k of axes) {
    const lo=box.min[k]-margin, hi=box.max[k]+margin, d=b[k]-a[k];
    if (d===0) {
      if (a[k]<lo || a[k]>hi) return false;
      continue;
    }
    const u=(lo-a[k])/d, v=(hi-a[k])/d;
    first=Math.max(first,Math.min(u,v)); last=Math.min(last,Math.max(u,v));
    if (first>last) return false;
  }
  return true;
}

export type CrowStaticAirspace = Readonly<{
  /** ENU region fully covered by the supplied environment geometry, including
   * any mesh overhang from neighbours. An unknown region is not empty. */
  coverage: CrowObstacleBounds;
  obstacles: readonly CrowObstacleBounds[];
}>;
export type CrowEndpointContact = Readonly<{ branchCode: string; endpoint: "from" | "to" }>;

/** Compile a read-only static-air checker. Caller certifies coverage; partial
 * geometry and invalid triangle bounds must never be labelled complete.
 * The trajectory is the bird's foot datum; the flight envelope extends up
 * from it. Supporting timber can be touched at departure/arrival only while
 * the path moves away upwards, not on an unlabelled transit segment. */
export function makeCrowStaticAirCheck(airspace: CrowStaticAirspace) {
  if (!validBounds(airspace.coverage) || !airspace.obstacles.every(validBounds)) return () => false;
  const within=(a: Readonly<Enu>, margin: number) =>
    axes.every(k=>a[k]-margin >= airspace.coverage.min[k] && a[k]+margin <= airspace.coverage.max[k]);
  return (from: Readonly<Enu>,to: Readonly<Enu>,radius: number,contact?: CrowEndpointContact): boolean => {
    if (!finite(from) || !finite(to) || !Number.isFinite(radius) || radius<=0 || radius>1) return false;
    const a={...from,up:from.up+radius},b={...to,up:to.up+radius};
    if (!within(a,radius)||!within(b,radius)) return false;
    const endpoint=contact?.endpoint==="from"?from:to, other=contact?.endpoint==="from"?to:from;
    for (const obstacle of airspace.obstacles) {
      if (!intersects(a,b,obstacle,radius)) continue;
      // A conservative whole-box maximum below the departing foot is safe
      // after leaving the one recognized timber top; higher trunk/canopy or
      // an uphill branch cannot borrow the exception.
      if (contact?.branchCode && obstacle.branchCode===contact.branchCode &&
        other.up>endpoint.up && obstacle.max.up<=endpoint.up+1e-5) continue;
      return false;
    }
    return true;
  };
}

/** Convert the actual indexed render buffers to conservative obstacle bounds.
 * A bad vertex or index invalidates the mesh instead of dropping obstacles. */
export function crowMeshBounds(mesh: Readonly<{ positions: Float32Array; indices: Uint32Array }>,
  toEnu: (x: number,y: number,z: number) => Enu): CrowObstacleBounds[] | null {
  if (mesh.positions.length%3 || mesh.indices.length%3 ||
      mesh.positions.length>150_000 || mesh.indices.length>60_000) return null;
  const vertices: Enu[]=[];
  for (let i=0;i<mesh.positions.length;i+=3) {
    const p=toEnu(mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]);
    if (!finite(p)) return null;
    vertices.push(p);
  }
  const boxes: CrowObstacleBounds[]=[];
  for (let i=0;i<mesh.indices.length;i+=3) {
    const a=vertices[mesh.indices[i]],b=vertices[mesh.indices[i+1]],c=vertices[mesh.indices[i+2]];
    if (!a||!b||!c) return null;
    boxes.push(crowTriangleBounds([a,b,c])!);
  }
  return boxes;
}
