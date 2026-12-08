import { natureWindPhase, natureWindWeight } from "./nature-wind.ts";
import {climateSampleAt} from "./climate.ts";
import {treeCrownTints,vegetationTint} from "./vegetation-palette.ts";
import { HERO_GROUND_COVER_LIMITS, heroGroundCoverForTile } from "./hero-ground-cover.ts";
import { forestCoverForTile } from "./forest-cover.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import {elevationToRenderY} from "./render-frame.ts";
import type { RGB } from "./climate.ts";
import {
  vegetationForTile,
  type VegetationTelemetry,
} from "./vegetation.ts";
import { sourceToLonLat, wrapSourceX } from "./planet.ts";
import { nearbyWilderness } from "./wilderness.ts";
import type { Tile } from "./world.ts";

type Point = [number, number, number];
type Geometry = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint32Array;
  wind?: Uint8Array;
};

class Builder {
  private wind: number[] | undefined;
  private bend: { phase:number; base:number; height:number; maxM:number } | undefined;
  private hasBend = false;
  constructor(windy: boolean) { if(windy)this.wind=[]; }
  bendLeaves(variant:number,base:number,height:number,maxM:number){
    if(this.wind)this.bend={phase:natureWindPhase(variant),base,height,maxM};
  }
  private windAt(y:number){
    if(!this.wind)return;
    const b=this.bend,w=b?natureWindWeight(y,b.base,b.height,b.maxM):0;
    this.hasBend ||= w>0;
    this.wind.push(w,w?b!.phase:0,0,0);
  }
  private origin = { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 };
  placeAt(x: number, y: number, z: number, sourceZ: number) {
    this.bend=undefined;
    const metric = sourceUnitsPerMetreAt(sourceZ);
    this.origin = { x, y, z, sx: metric.x, sy: metric.z, sz: metric.z };
  }
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  private triangle(a: Point, b: Point, c: Point, tint: RGB, foliageNormal?: Point) {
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
      normalX = foliageNormal?.[0] ?? nx / length, normalY = foliageNormal?.[1] ?? ny / length,
      normalZ = foliageNormal?.[2] ?? nz / length,
      start = this.positions.length / 3;
    this.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    if(this.wind){this.windAt(a[1]);this.windAt(b[1]);this.windAt(c[1]);}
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

  /** Restrict indexed sharing to smooth foliage, where all the reused
   * vertices deliberately share the same color and normal. Flat-shaded
   * tree/rock/crown facets keep their original independent vertices. */
  private foliage(points:readonly Point[],faces:readonly number[],tint:RGB,normal:Point){
    const o=this.origin,start=this.positions.length/3;
    for(const p of points){
      this.positions.push(o.x+p[0]*o.sx,o.y+p[1]*o.sy,o.z+p[2]*o.sz);
      this.windAt(p[1]);
      this.normals.push(normal[0],normal[1],normal[2]);
      this.colors.push(tint[0],tint[1],tint[2],255);
    }
    for(const i of faces)this.indices.push(start+i);
  }

  grass(radius: number, height: number, angle: number, tint: RGB) {
    // Tapered leaves curve away from a shared, tightly spaced root crown.
    // Upward-biased foliage normals also light the reverse faces, avoiding
    // alternating black strips at an overhead camera.
    const up: Point = [0,1,0];
    for (let i = 0; i < 6; i++) {
      const radial = angle+i*2.399963, dx=Math.cos(radial), dz=Math.sin(radial),
        width=radius*(.075+(i%3)*.017), h=height*(.70+(i%4)*.1),
        x=dx*radius*.13, z=dz*radius*.13, wx=-dz*width,wz=dx*width;
      const a:Point=[x-wx,.018,z-wz], b:Point=[x+wx,.018,z+wz],
        c:Point=[x+dx*radius*.24+wx*.65,h*.58,z+dz*radius*.24+wz*.65],
        d:Point=[x+dx*radius*.24-wx*.65,h*.58,z+dz*radius*.24-wz*.65],
        tip:Point=[x+dx*radius*.80-dz*radius*.12,h,z+dz*radius*.80+dx*radius*.12];
      this.foliage([a,b,c,d,tip],[0,1,2, 2,1,0, 0,2,3, 3,2,0, 3,2,4, 4,2,3],tint,up);
    }
  }

  shrubLobe(x:number,z:number,radius:number,height:number,angle:number,tint:RGB) {
    const sides=7,up:Point=[0,1,0];
    const leafTint=(gain:number):RGB=>tint.map(v=>Math.min(255,Math.round(v*gain))) as unknown as RGB;
    const point=(i:number,radial:number,y:number):Point=>{
      const a=angle+i*Math.PI*2/sides, uneven=1+.16*Math.sin(a*3)+.07*Math.cos(a*5);
      return [x+Math.cos(a)*radius*radial*uneven,y*(1+.06*Math.sin(a*2)),z+Math.sin(a)*radius*radial*uneven];
    };
    for(let i=0;i<sides;i++){
      const a=point(i,.48,.022),b=point(i,1,height*.43),c=point(i,.62,height*.82),
        d=point(i+1,.48,.022),e=point(i+1,1,height*.43),f=point(i+1,.62,height*.82);
      this.quad(a,b,e,d,leafTint(.84+i%3*.055));
      this.quad(b,c,f,e,leafTint(1.06+i%3*.05));
      this.triangle(f,[x,height,z],c,leafTint(1.18+i%3*.026),up);
    }
    // Small bright leaves interrupt the facets, even when seen top-down.
    for(let i=0;i<3;i++){
      const a=angle+i*2.399963,dx=Math.cos(a),dz=Math.sin(a),
        bx=x+dx*radius*.20,bz=z+dz*radius*.20, width=radius*.14, span=radius*.54,
        start:Point=[bx,height*1.018,bz],
        left:Point=[bx+dx*span*.46-dz*width,height*1.025,bz+dz*span*.46+dx*width],
        right:Point=[bx+dx*span*.46+dz*width,height*1.022,bz+dz*span*.46-dx*width],
        end:Point=[bx+dx*span,height*.875,bz+dz*span];
      const leaf=leafTint(1.32+i*.08);
      this.foliage([start,left,end,right],[0,1,2,0,2,3],leaf,up);
    }
  }

  get triangles() { return this.indices.length / 3; }

  finish(): Geometry {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Uint8Array(this.colors),
      indices: new Uint32Array(this.indices),
      ...(this.hasBend && this.wind ? {wind:new Uint8Array(this.wind)} : {}),
    };
  }
}

function variantAngle(variant: number) {
  return (((variant >>> 8) % 4096) / 4096) * Math.PI * 2;
}

/**
 * Presentation-only mesh variation for canonical vegetation records. Logical
 * positions and exclusion remain in vegetation.ts / forest-cover.ts; this
 * layer only changes silhouette using the stable per-feature variant.
 */
export function buildVegetationGeometry(tile: Tile, natureWind = false): {
  geometry: Geometry;
  telemetry: VegetationTelemetry & { grassTufts: number; shrubs: number };
} {
  const { features, telemetry } = vegetationForTile(tile),
    builder = new Builder(natureWind && tile.size<=HERO_GROUND_COVER_LIMITS.tileSize),
    originX = tile.minX + tile.size / 2,
    originZ = tile.minZ + tile.size / 2,
    timber: RGB = [78, 59, 42],
    rock: RGB = [126, 132, 116];

  let localClimate:ReturnType<typeof climateSampleAt>|undefined;
  const colorsAt=()=>localClimate??=climateSampleAt(sourceToLonLat(originX,originZ));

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

    const colors=treeCrownTints(colorsAt(),feature.variant),h=(7.2+(feature.variant%5))*size,r=2.6*size;
    builder.box(x,y-.05,z,.6*size,h*.5,.6*size,timber);
    builder.bendLeaves(feature.variant,h*.35,h*.6,.075);
    builder.cone(x,y+h*.35,z,r,h*.55,colors[0],8,angle);
    builder.cone(x+r*.4,y+h*.5,z,r*.7,h*.45,colors[1],7,angle+.3);
  }

  const cover = forestCoverForTile(tile);
  for (const patch of cover.patches) {
    builder.placeAt(patch.x-originX,elevationToRenderY(patch.y),patch.z-originZ,patch.z);
    const colors = treeCrownTints(colorsAt(),patch.variant), r = patch.radiusM, h = patch.heightM, angle = variantAngle(patch.variant);
    builder.box(0,-.05,0,.48,h*.55,.48,timber);
    builder.bendLeaves(patch.variant,h*.18,h*.82,.08);
    if (patch.family === "conifer-boreal") {
      builder.cone(0,h*.18,0,r,h*.7,colors[0],6,angle);
      builder.cone(0,h*.46,0,r*.74,h*.54,colors[1],6,angle+.25);
    } else {
      builder.cone(0,h*.4,0,r,h*.5,colors[0],7,angle,r*.12,0);
      builder.cone(r*.4,h*.48,r*.15,r*.7,h*.45,colors[1],6,angle+.4);
      builder.cone(-r*.32,h*.45,-r*.22,r*.68,h*.42,colors[0],6,angle-.3);
    }
  }
  const clearings = tile.size <= HERO_GROUND_COVER_LIMITS.tileSize
    ? nearbyWilderness(originX,originZ,tile.size+8,24).filter(site =>
      !["forest","lake","waterfall","hill"].includes(site.kind) &&
      !(site.kind==="cliff" && site.code.includes("/COUNTRYSIDE/")))
    : [];
  const ground = heroGroundCoverForTile(tile,undefined,(x,z,radiusM)=>{
    if (!clearings.length) return false;
    const metric = sourceUnitsPerMetreAt(z);
    return clearings.some(site=>Math.hypot(wrapSourceX(site.x-x)/metric.x,(site.z-z)/metric.z)<site.radiusM+radiusM);
  });
  let grassTufts = 0, shrubs = 0;
  for (const plant of ground.plants) {
    const cost = plant.kind === "grass" ? 36 : 123;
    if (builder.triangles + cost > 8192) break;
    builder.placeAt(plant.x-originX,elevationToRenderY(plant.y),plant.z-originZ,plant.z);
    const { radiusM:r, heightM:h } = plant, angle=variantAngle(plant.variant);
    if (plant.kind === "grass") {
      builder.bendLeaves(plant.variant,.022,h-.022,.044);
      builder.grass(r,h,angle,vegetationTint("grass",colorsAt(),plant.variant));
      grassTufts++;
    } else {
      shrubs++;
      builder.bendLeaves(plant.variant,.035,h-.035,.050);
      const tint=vegetationTint("shrub",colorsAt(),plant.variant);
      for(let i=0;i<3;i++){
        const a=angle+i*Math.PI*2/3;
        builder.shrubLobe(Math.cos(a)*r*(.28+i*.026),Math.sin(a)*r*(.28+i*.03),r*(.58+i*.02),h*(1-i*.16),a,tint);
      }
    }
  }
  const geometry = builder.finish(),
    triangles = geometry.indices.length / 3,
    estimatedVertices = geometry.positions.length / 3,
    estimatedBytes =
      estimatedVertices * (3 * 4 + 3 * 4 + 4) + triangles * 3 * 4 + (geometry.wind?.byteLength ?? 0);
  return {
    geometry,
    telemetry: {
      ...telemetry,
      triangles,
      estimatedBytes,
      trees: features.filter(f=>f.kind==="tree"&&!f.family).length + cover.patches.length,
      candidateCount:telemetry.candidateCount + ground.candidateCount,
      visibleInstances: features.filter(f=>!f.family).length + cover.patches.length + grassTufts + shrubs,
      grassTufts, shrubs,
      maxInstances: Math.max(telemetry.maxInstances, 320),
      maxTriangles: Math.max(telemetry.maxTriangles, 8192),
      drawCalls: triangles ? 1 : 0, materialCount: triangles ? 1 : 0,
    },
  };
}
