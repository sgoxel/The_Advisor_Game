import { forestCoverForTile, fpsForestCoverForTile, type ForestCover } from "./forest-cover.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import {elevationToRenderY} from "./render-frame.ts";
import type { ForestFamily, RGB } from "./climate.ts";
import {
  vegetationForTile,
  type VegetationTelemetry,
} from "./vegetation.ts";
import type { Tile } from "./world.ts";

type Point = [number, number, number];
type Geometry = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint32Array;
  /** Per-vertex breeze weight, 0 on trunks and rocks up to 1 at a crown tip.
   * Float32Array so the vertex stride is 4 bytes, which WebGPU requires. */
  leafSway?: Float32Array;
};

const TREE_COLORS: Readonly<Record<ForestFamily, readonly [RGB, RGB]>> = {
  "conifer-boreal": [
    [43, 79, 58],
    [58, 96, 65],
  ],
  "temperate-deciduous-mixed": [
    [69, 116, 63],
    [88, 132, 72],
  ],
  "warm-dry-woodland": [
    [104, 117, 69],
    [124, 132, 76],
  ],
};

class Builder {
  private origin = { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 };
  /** Vertices emitted so far; used to record crown ranges for the breeze. */
  get vertexCount() { return this.positions.length / 3; }
  /** Vertical origin and scale of the tree being emitted; crown ranges must be
   * recorded in final vertex units, which are source units, not metres. */
  get yBase() { return this.origin.y; }
  get yScale() { return this.origin.sy; }
  placeAt(x: number, y: number, z: number, sourceZ: number) {
    const metric = sourceUnitsPerMetreAt(sourceZ);
    this.origin = { x, y, z, sx: metric.x, sy: metric.z, sz: metric.z };
  }
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  private triangle(a: Point, b: Point, c: Point, tint: RGB) {
    // Dense Hero/Close forests emit thousands of triangles. Retain the exact
    // transform, cross-product and float conversion order without allocating
    // three transformed points, vector maps and normal arrays per triangle.
    const o = this.origin,
      ax = o.x + a[0] * o.sx, ay = o.y + a[1] * o.sy, az = o.z + a[2] * o.sz,
      bx = o.x + b[0] * o.sx, by = o.y + b[1] * o.sy, bz = o.z + b[2] * o.sz,
      cx = o.x + c[0] * o.sx, cy = o.y + c[1] * o.sy, cz = o.z + c[2] * o.sz,
      ux = bx - ax, uy = by - ay, uz = bz - az,
      vx = cx - ax, vy = cy - ay, vz = cz - az,
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      length = Math.hypot(nx, ny, nz) || 1,
      normalX = nx / length, normalY = ny / length, normalZ = nz / length,
      start = this.positions.length / 3;
    this.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.normals.push(normalX, normalY, normalZ,
      normalX, normalY, normalZ, normalX, normalY, normalZ);
    this.colors.push(tint[0], tint[1], tint[2], 255,
      tint[0], tint[1], tint[2], 255, tint[0], tint[1], tint[2], 255);
    this.indices.push(start, start + 1, start + 2);
  }

  private quad(a: Point, b: Point, c: Point, d: Point, tint: RGB) {
    this.triangle(a, b, c, tint);
    this.triangle(a, c, d, tint);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, tint: RGB) {
    const ax = x - w / 2,
      bx = x + w / 2,
      az = z - d / 2,
      bz = z + d / 2,
      top = y + h;
    this.quad([ax, y, az], [ax, top, az], [bx, top, az], [bx, y, az], tint);
    this.quad([bx, y, bz], [bx, top, bz], [ax, top, bz], [ax, y, bz], tint);
    this.quad([ax, y, bz], [ax, top, bz], [ax, top, az], [ax, y, az], tint);
    this.quad([bx, y, az], [bx, top, az], [bx, top, bz], [bx, y, bz], tint);
    this.quad([ax, top, az], [ax, top, bz], [bx, top, bz], [bx, top, az], tint);
  }

  cone(
    x: number,
    y: number,
    z: number,
    radius: number,
    h: number,
    tint: RGB,
    sides: number,
    rotation: number,
    apexDX = 0,
    apexDZ = 0,
  ) {
    for (let index = 0; index < sides; index++) {
      const a = rotation + (index * Math.PI * 2) / sides,
        b = rotation + ((index + 1) * Math.PI * 2) / sides;
      this.triangle(
        [x + Math.cos(b) * radius, y, z + Math.sin(b) * radius],
        [x + apexDX, y + h, z + apexDZ],
        [x + Math.cos(a) * radius, y, z + Math.sin(a) * radius],
        tint,
      );
    }
  }

  finish(): Geometry {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Uint8Array(this.colors),
      indices: new Uint32Array(this.indices),
    };
  }
}

function variantAngle(variant: number) {
  return (((variant >>> 8) % 4096) / 4096) * Math.PI * 2;
}

/** The same tree retains its large cone/lobe landmarks through the first FPS
 * canopy handoff. A distant proxy changes only ring resolution per lobe. */
export function stockForestCrown(
  patch: Pick<ForestCover,"family"|"radiusM"|"heightM"|"variant">,
  detail:"stock"|"distant",
) {
  const { family, radiusM:r, heightM:h, variant } = patch;
  const a=variantAngle(variant), shades=TREE_COLORS[family];
  const lobe=(x:number,y:number,z:number,radius:number,height:number,tint:RGB,sides:number,angle:number,tipX=0) =>
    ({x,y,z,radius,height,tint,sides,angle,tipX});
  if (family==="conifer-boreal") return [
    lobe(0,h*.18,0,r,h*.7,shades[0],6,a),
    lobe(0,h*.46,0,r*.74,h*.54,shades[1],6,a+.25),
  ];
  const distant=detail==="distant";
  return [
    lobe(0,h*.4,0,r,h*.5,shades[0],distant?4:7,a,r*.12),
    lobe(r*.4,h*.48,r*.15,r*.7,h*.45,shades[1],distant?4:6,a+.4),
    lobe(-r*.32,h*.45,-r*.22,r*.68,h*.42,shades[0],distant?4:6,a-.3),
  ];
}

function emitStockForestCrown(builder:Builder,patch:ForestCover,detail:"stock"|"distant") {
  for (const lobe of stockForestCrown(patch,detail)) {
    const {x,y,z,radius,height,tint,sides,angle,tipX}=lobe;
    builder.cone(x,y,z,radius,height,tint,sides,angle,tipX);
  }
}

/**
 * Presentation-only mesh variation for canonical vegetation records. Logical
 * positions and exclusion remain in vegetation.ts / forest-cover.ts; this
 * layer only changes silhouette using the stable per-feature variant.
 */
export function buildVegetationGeometry(tile: Tile, options?: { rocksOnly?: boolean; features?: ReturnType<typeof vegetationForTile>; forest?: readonly ForestCover[] }): {
  geometry: Geometry;
  telemetry: VegetationTelemetry;
} {
  const { features, telemetry } = options?.features ?? vegetationForTile(tile),
    builder = new Builder(),
    originX = tile.minX + tile.size / 2,
    originZ = tile.minZ + tile.size / 2,
    timber: RGB = [78, 59, 42],
    rock: RGB = [126, 132, 116],
    /** Vertex ranges [start, end, baseY, topY] of tree crowns, so leaves can sway
     * while trunks stay planted. */
    crownRanges: [number, number, number, number][] = [];

  for (const feature of features) {
    if (feature.family) continue; // Forests use dense, physically scaled crowns below.
    builder.placeAt(feature.x-originX,elevationToRenderY(feature.y),feature.z-originZ,feature.z);
    const x = 0, z = 0, y = 0,
      size = feature.scale,
      angle = variantAngle(feature.variant),
      dx = Math.cos(angle),
      dz = Math.sin(angle);

    if (feature.kind === "rock") {
      builder.cone(
        x,
        y - 0.18,
        z,
        1.25 * size,
        1.25 * size,
        rock,
        5,
        angle,
        dx * 0.18 * size,
        dz * 0.18 * size,
      );
      builder.cone(
        x + dx * 0.42 * size,
        y - 0.1,
        z + dz * 0.42 * size,
        0.78 * size,
        0.9 * size,
        [143, 145, 126],
        5,
        angle + 0.7,
        -dz * 0.12 * size,
        dx * 0.12 * size,
      );
      continue;
    }

    if (options?.rocksOnly) continue;
    const colors=TREE_COLORS["temperate-deciduous-mixed"],h=(7.2+(feature.variant%5))*size,r=2.6*size;
    builder.box(x,y-.05,z,.6*size,h*.5,.6*size,timber);
    // Crown vertices are recorded so only leaves can sway; the trunk never does.
    const crownStart=builder.vertexCount,
      crownBase=builder.yBase+(y+h*.35)*builder.yScale, crownTop=builder.yBase+(y+h*.5+h*.45)*builder.yScale;
    builder.cone(x,y+h*.35,z,r,h*.55,colors[0],8,angle);
    builder.cone(x+r*.4,y+h*.5,z,r*.7,h*.45,colors[1],7,angle+.3);
    crownRanges.push([crownStart,builder.vertexCount,crownBase,crownTop]);
  }

  const cover = options?.rocksOnly ? [] : options?.forest ?? forestCoverForTile(tile).patches;
  for (const patch of cover) {
    builder.placeAt(patch.x-originX,elevationToRenderY(patch.y),patch.z-originZ,patch.z);
    const h = patch.heightM;
    builder.box(0,-.05,0,.48,h*.55,.48,timber);
    const crownStart=builder.vertexCount,
      crownBase=builder.yBase+(h*.18)*builder.yScale, crownTop=builder.yBase+h*builder.yScale;
    emitStockForestCrown(builder,patch,"stock");
    crownRanges.push([crownStart,builder.vertexCount,crownBase,crownTop]);
  }
  const geometry = builder.finish(),
    triangles = geometry.indices.length / 3,
    estimatedVertices = triangles * 3,
    estimatedBytes =
      estimatedVertices * (3 * 4 + 3 * 4 + 4) + triangles * 3 * 4;
  // Breeze weight per vertex: zero everywhere, rising to 1 at the crown tip so a
  // shared material can move leaves without moving trunks, rocks or props. Only
  // emitted when this tile actually has trees.
  if (crownRanges.length) {
    const sway = new Float32Array(geometry.positions.length / 3);
    for (const [start, end, baseY, topY] of crownRanges) {
      const span = Math.max(1e-6, topY - baseY);
      for (let v = start; v < end; v++) {
        const height = (geometry.positions[v * 3 + 1] - baseY) / span;
        sway[v] = Math.max(0, Math.min(1, height));
      }
    }
    geometry.leafSway = sway;
  }
  return {
    geometry,
    telemetry: {
      ...telemetry,
      triangles,
      estimatedBytes,
      trees: features.filter(f=>f.kind==="tree"&&!f.family).length + cover.length,
      visibleInstances: features.filter(f=>!f.family).length + cover.length,
      maxInstances: Math.max(telemetry.maxInstances, 320),
      maxTriangles: Math.max(telemetry.maxTriangles, 8192),
      drawCalls: triangles ? 1 : 0, materialCount: triangles ? 1 : 0,
    },
  };
}

// High FPS uses a bounded crown silhouette anchored on exactly the close tree.
export function buildFpsDistantCanopy(tile: Tile): Geometry | undefined {
  const { patches } = fpsForestCoverForTile(tile);
  if (!patches.length) return;
  const builder = new Builder(), x0 = tile.minX + tile.size / 2, z0 = tile.minZ + tile.size / 2;
  for (const patch of patches) {
    builder.placeAt(patch.x - x0, elevationToRenderY(patch.y), patch.z - z0, patch.z);
    emitStockForestCrown(builder,patch,"distant");
  }
  return builder.finish();
}
