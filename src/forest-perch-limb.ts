import type { ForestCover } from "./forest-cover.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { sourceToLonLat } from "./planet.ts";
import type { CrowPerch } from "./woodland-crow.ts";

export type LimbPoint = [east: number, up: number, south: number];
type LimbTriangle = [LimbPoint, LimbPoint, LimbPoint];
export type ForestPerchLimb = Readonly<{
  triangles: readonly LimbTriangle[];
  support: CrowPerch;
}>;

/** Shared metre-space shape for the renderer and candidate contact query.
 * The upper face is solid timber. Its contact is an interior point, not
 * an estimate derived from the height of the tree or a canopy apex. */
export function forestPerchLimb(tree: ForestCover): ForestPerchLimb | null {
  if (tree.family !== "warm-dry-woodland" || (tree.variant & 7) !== 0) return null;
  const angle = ((tree.variant >>> 11) % 4096) / 4096 * 2 * Math.PI,
    ex = Math.cos(angle), sz = Math.sin(angle), length = tree.radiusM * .89,
    base = tree.heightM * .29, rise = .24;
  const pt = (distance: number, across: number, up: number): LimbPoint =>
    [distance * ex - across * sz, up, distance * sz + across * ex];
  const a = pt(0,-.15,base), b = pt(0,.15,base),
    c = pt(length,-.085,base+rise), d = pt(length,.085,base+rise),
    undersideRoot = pt(0,0,base-.3), undersideTip = pt(length,0,base+rise-.135);
  const triangles: LimbTriangle[] = [
    [a,b,d],[a,d,c], // top
    [b,undersideRoot,undersideTip],[b,undersideTip,d],
    [undersideRoot,a,c],[undersideRoot,c,undersideTip],
    [a,undersideRoot,b],[c,d,undersideTip],
  ];
  const here = pt(length*.8,0,base+rise*.8), metric = sourceUnitsPerMetreAt(tree.z);
  const contact = { ...sourceToLonLat(tree.x + here[0]*metric.x,tree.z + here[2]*metric.z),
    elevation: tree.y + here[1] };
  return { triangles, support: { treeCode: tree.code, branchCode: tree.code + "/OUTER-LIMB/0", contact } };
}
