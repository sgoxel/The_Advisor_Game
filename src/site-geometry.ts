import type { Geometry, TileGeometry } from "./geometry.ts";
import { elevationToRenderY } from "./render-frame.ts";
import { nearbyCriticalSites,siteAccessRoads,type CriticalSite } from "./sites.ts";
import { WORLD_SEED } from "./config.ts";
import { finalSurfaceAt,finalSurfaceLocalSlopeAt } from "./world-core.ts";
import { planNativePoiDressing,type PoiDressingStreamReceipt } from "./poi-dressing-native-adapter.ts";
import { wrapSourceX } from "./planet.ts";
import { metresToSource, sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { heightAt, type Tile } from "./world.ts";

type Point = readonly [number, number, number];
type Tint = readonly [number, number, number];

export const SITE_GEOMETRY_MAX_TILE_SIZE = 128;

export class SiteBuilder {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  private readonly i: number[] = [];
  get indexCount(){return this.i.length;}

  private triangle(a: Point, b: Point, c: Point, tint: Tint) {
    const start = this.p.length / 3;
    const u = b.map((value, index) => value - a[index]), v = c.map((value, index) => value - a[index]),
      normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]],
      length = Math.hypot(...normal) || 1;
    for (const point of [a, b, c]) {
      this.p.push(...point);
      this.n.push(...normal.map(value => value / length));
      this.c.push(tint[0], tint[1], tint[2], 255);
    }
    this.i.push(start, start + 1, start + 2);
  }

  quad(a: Point, b: Point, c: Point, d: Point, tint: Tint) {
    this.triangle(a, b, c, tint);
    this.triangle(a, c, d, tint);
  }

  // Author objects in physical metres around an immutable SEED site.
  // Render vertices must use source units: raw metre sizes inflated ruins
  // over 15 times north–south and hid the real visitor behind giant walls.
  private originX = 0;
  private originY = 0;
  private originZ = 0;
  private scaleX = metresToSource(1);
  private scaleZ = metresToSource(1);

  at(x: number, y: number, z: number, sourceZ: number) {
    const scale = sourceUnitsPerMetreAt(sourceZ);
    this.originX = x;
    this.originY = y;
    this.originZ = z;
    this.scaleX = scale.x;
    this.scaleZ = scale.z;
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, tint: Tint) {
    const ax = this.originX + (x - w / 2) * this.scaleX,
      bx = this.originX + (x + w / 2) * this.scaleX,
      az = this.originZ + (z - d / 2) * this.scaleZ,
      bz = this.originZ + (z + d / 2) * this.scaleZ,
      bottom = this.originY + metresToSource(y),
      top = bottom + metresToSource(h);
    this.quad([ax, bottom, az], [ax, top, az], [bx, top, az], [bx, bottom, az], tint);
    this.quad([bx, bottom, bz], [bx, top, bz], [ax, top, bz], [ax, bottom, bz], tint);
    this.quad([ax, bottom, bz], [ax, top, bz], [ax, top, az], [ax, bottom, az], tint);
    this.quad([bx, bottom, az], [bx, top, az], [bx, top, bz], [bx, bottom, bz], tint);
    this.quad([ax, top, az], [ax, top, bz], [bx, top, bz], [bx, top, az], tint);
  }

  finish(): Geometry {
    return {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      colors: new Uint8Array(this.c),
      indices: new Uint32Array(this.i),
    };
  }
}

export function mergeGeometry(a: Geometry, b: Geometry): Geometry {
  if (!b.indices.length) return a;
  const positions = new Float32Array(a.positions.length + b.positions.length),
    normals = new Float32Array(a.normals.length + b.normals.length),
    colors = new Uint8Array(a.colors.length + b.colors.length),
    indices = new Uint32Array(a.indices.length + b.indices.length),
    offset = a.positions.length / 3;
  positions.set(a.positions);
  positions.set(b.positions, a.positions.length);
  normals.set(a.normals);
  normals.set(b.normals, a.normals.length);
  colors.set(a.colors);
  colors.set(b.colors, a.colors.length);
  indices.set(a.indices);
  for (let index = 0; index < b.indices.length; index++)
    indices[a.indices.length + index] = b.indices[index] + offset;
  return { positions, normals, colors, indices };
}

function ownedByTile(tile: Tile, x: number, z: number) {
  const centreX = tile.minX + tile.size / 2,
    unwrappedX = centreX + wrapSourceX(x - centreX);
  return (
    unwrappedX >= tile.minX &&
    unwrappedX < tile.minX + tile.size &&
    z >= tile.minZ &&
    z < tile.minZ + tile.size
  );
}

/**
 * Append only close-LOD landmark geometry. World-wide identity, access and pads
 * exist independently; these low-poly meshes are disposable presentation data.
 */
export function appendCriticalSiteGeometry(tile: Tile, data: TileGeometry) {
  if (tile.size > SITE_GEOMETRY_MAX_TILE_SIZE)
    return Object.freeze({ meshes: 0, details: 0, codes: [] as string[] });

  const originX = tile.minX + tile.size / 2,
    originZ = tile.minZ + tile.size / 2,
    radius = Math.hypot(tile.size, tile.size) * 0.75 + 32,
    structures = new SiteBuilder(),
    detail = new SiteBuilder(),
    codes: string[] = [];
  let details = 0;
  const owners:{site:CriticalSite;start:number;count:number;detailStart:number;detailCount:number;offeringSurfaceStart?:number}[]=[];

  for (const site of nearbyCriticalSites(originX, originZ, radius, 12)) {
    if (!ownedByTile(tile, site.x, site.z)) continue;
    const localX = wrapSourceX(site.x - originX),
      localZ = site.z - originZ,
      y = elevationToRenderY(heightAt(site.x, site.z)),
      variant = site.variant,
      // Cool, high-value stone contrasts against the warm earth/road material
      // at close zoom; colour never selects the SEED-owned site archetype.
      stone: Tint = [171 + (variant % 12), 184 + (variant % 10), 181 + (variant % 9)],
      darkStone: Tint = [77, 87, 87],
      accent: Tint = [221, 191, 115];
    const start=structures.indexCount,detailStart=detail.indexCount;
    let offeringSurfaceStart:number|undefined;
    codes.push(site.code);
    structures.at(localX, y, localZ, site.z);
    detail.at(localX, y, localZ, site.z);

    if (site.kind === "ruin") {
      const towerHeight = 7.2 + (variant % 4) * 0.7;
      // A ruin must not have a solid overhead roof across the lawful site
      // arrival. Its tall silhouette remains, but broken masonry walls leave
      // the 3D world and original SEED resident visible at Hero distance.
      // All positions are presentation-only; site/road/Simulation stay fixed.
      const towerX = -3.4, towerZ = -2.8;
      structures.box(towerX - 2, -.2, towerZ, .4, towerHeight, 4.2, stone);
      structures.box(towerX + 2, -.2, towerZ, .4, towerHeight * .72, 4.2, stone);
      structures.box(towerX, -.2, towerZ - 1.9, 4.4, towerHeight * .8, .4, stone);
      structures.box(towerX - 1.3, -.2, towerZ + 1.9, 1.8, towerHeight * .65, .4, darkStone);
      // The legal arrival is site-centred. Keep the north approach from the
      // default Hero camera visibly open instead of walling the character
      // behind an opaque masonry slab. Shift only disposable ruin fragments;
      // neither SEED site nor the real route/door location changes.
      structures.box(6.5, -0.15, 3.2, 8.6, 2.4 + (variant % 2), 1.15, stone);
      structures.box(5.7, -0.15, -0.6, 1.15, 3.2, 6.8, darkStone);
      structures.box(-6.5, -0.1, 5.4, 5.2, 1.55, 1.0, darkStone);
    } else {
      const stones = 5 + (variant % 2);
      for (let index = 0; index < stones; index++) {
        const angle = (index / stones) * Math.PI * 2 + ((variant % 17) / 17) * 0.35,
          radius = 5.2 + (index % 2) * 0.7;
        structures.box(
          Math.cos(angle) * radius, -0.15,
          Math.sin(angle) * radius,
          1.4,
          5.2 + ((variant >>> (index % 12)) & 1) * 1.3,
          1.4,
          stone,
        );
        structures.box(
          Math.cos(angle) * radius, 5.05 + ((variant >>> (index % 12)) & 1) * 1.3,
          Math.sin(angle) * radius,
          1.7, 0.65, 1.7, accent,
        );
      }
      offeringSurfaceStart=structures.indexCount;
      structures.box(0, -0.08, 0, 3.1, 1.1, 2.6, accent);
      structures.box(0, 1.0, 0, 1.3, 2.6, 1.3, darkStone);
      structures.box(0, 3.6, 0, 1.5, 0.55, 1.5, accent);
    }

    if (tile.size <= 32) {
      const rubble = 4 + (variant % 4);
      for (let index = 0; index < rubble; index++) {
        const angle = (index / rubble) * Math.PI * 2 + (variant % 31) * 0.07,
          radius = 3.5 + ((variant >>> (index % 16)) % 4);
        detail.box(
          Math.cos(angle) * radius, -0.05,
          Math.sin(angle) * radius,
          0.65 + (index % 2) * 0.35,
          0.45 + (index % 3) * 0.25,
          0.7 + ((index + 1) % 2) * 0.4,
          index % 2 ? stone : darkStone,
        );
      }
      details += rubble;
    }
    if(tile.size===2)owners.push({site,start,count:structures.indexCount-start,detailStart,
      detailCount:detail.indexCount-detailStart,offeringSurfaceStart});
  }

  const structureGeometry = structures.finish(),
    detailGeometry = detail.finish();
  if(owners.length){
    const dressing:PoiDressingStreamReceipt[]=[];
    for(const {site,start,count,detailStart,detailCount,offeringSurfaceStart} of owners){
      const accessRoad=siteAccessRoads.find(road=>road.code===site.access.branchCode);
      if(!accessRoad)continue;
      dressing.push(...planNativePoiDressing({seed:WORLD_SEED,site,accessRoad,tile,offeringSurfaceStart,
        structures:{mesh:structureGeometry,start,count},detail:{mesh:detailGeometry,start:detailStart,count:detailCount},
        readSurface:(x,z)=>({...finalSurfaceAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)})}));
    }
    if(dressing.length)data.poiDressing=dressing;
  }
  data.structures = mergeGeometry(data.structures, structureGeometry);
  data.detail = mergeGeometry(data.detail, detailGeometry);
  return Object.freeze({ meshes: codes.length, details, codes: Object.freeze(codes) });
}
