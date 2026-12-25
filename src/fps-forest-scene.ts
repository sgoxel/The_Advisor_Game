import { emitWoodlandCrownCards, foliageBatchUvs, type FoliageUvSlice } from "./foliage-cards.ts";
import { forestCoverForTile, isFpsSparseForestIdentity, type ForestCover } from "./forest-cover.ts";
import { FPS_FOREST_PROMOTION_STEPS,forestPromotionBucket } from "./fps-forest-promotion.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import {convertTileGeometryToEnu,elevationToRenderY} from "./render-frame.ts";
import type { ForestFamily, RGB } from "./climate.ts";
import {
  buildVegetationGeometry,
} from "./vegetation-render.ts";
import {leafyWindSeed,leafyWindWeight} from "./fps-leafy-wind.ts";
import { vegetationForTile, type VegetationFeature } from "./vegetation.ts";
import {fpsTreeTrunkProfile,emitFpsTrunk,fpsLowTreeCanopy} from "./fps-tree-trunk.ts";
import { WORLD_SEED, type Tile } from "./world.ts";

type Point = [number, number, number];
export type FpsTrunkReceipt=Readonly<{id:string;x:number;z:number;y:number;topM:number;halfWidthM:number;endIndex:number}>;
export type VegetationGeometry = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint32Array;
  uvs?: Float32Array;
  /** [bend lever in render units, stable canonical phase] per vertex; used only by leafy FPS. */
  leafyWind?: Float32Array;
  /** Complete index-range prefixes: stable shared trees, then seeded surplus groups. */
  leafyDensityEnds?: Uint32Array;
  leafyTrunks?:readonly FpsTrunkReceipt[];
  /** Exact opt-in physical trunk index spans (canopy excluded). */
  trunkRanges?: Uint32Array;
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
  placeAt(x: number, y: number, z: number, sourceZ: number) {
    const metric = sourceUnitsPerMetreAt(sourceZ);
    this.origin = { x, y, z, sx: metric.x, sy: metric.z, sz: metric.z };
  }
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  get indexCount(){return this.indices.length;}
  private foliage: FoliageUvSlice[] = [];
  private trunkRanges:number[]=[];

  private wind: {phase:number; rigidM:number; tipM:number} | undefined;
  private windPairs?: number[];
  constructor(withWind=false){if(withWind)this.windPairs=[];}
  setLeafWind(treeCode:string,bottom:number,top:number) {
    this.wind={phase:leafyWindSeed(WORLD_SEED,treeCode),rigidM:bottom*.65,tipM:top};
  }
  woodlandCards(angle:number, radius:number, bottom:number, top:number, shades:readonly RGB[],offsetX=0,offsetZ=0) {
    const wind=this.wind;
    emitWoodlandCrownCards(angle,radius,bottom,top,([a,b,c,d],uv,side)=>{
      this.foliage.push({offset:this.indices.length,uv});
      const first=this.indices.length;
      const shifted=(p:readonly [number,number,number]):Point=>[p[0]+offsetX,p[1],p[2]+offsetZ];
      this.quad(shifted(a),shifted(b),shifted(c),shifted(d),shades[side%2]);
      if (this.windPairs && wind) {
        [a,b,c,a,c,d].forEach((point,i)=>{
          this.windPairs![(first+i)*2]=leafyWindWeight(point[1],wind.rigidM,wind.tipM)*wind.tipM*this.origin.sy;
          this.windPairs![(first+i)*2+1]=wind.phase;
        });
      }
    });
  }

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
    this.windPairs?.push(0,0,0,0,0,0);
  }

  private quad(a: Point, b: Point, c: Point, d: Point, tint: RGB) {
    this.triangle(a, b, c, tint);
    this.triangle(a, c, d, tint);
  }

  variedTrunk(tree:Parameters<typeof fpsTreeTrunkProfile>[0],profile:Parameters<typeof fpsTreeTrunkProfile>[1],tint:RGB){
    const start=this.indexCount;
    emitFpsTrunk(fpsTreeTrunkProfile(tree,profile),(a,b,c)=>this.triangle([...a],[...b],[...c],tint));
    this.trunkRanges.push(start,this.indexCount);
  }

  crossedTrunk(angle:number, bottom:number, top:number, halfWidth:number, tint:RGB) {
    for(const a of [angle,angle+Math.PI/2]){
      const x=halfWidth*Math.cos(a),z=halfWidth*Math.sin(a);
      this.quad([-x,bottom,-z],[x,bottom,z],[x,top,z],[-x,top,-z],tint);
    }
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
    underside = false,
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
      if (underside) this.triangle([x,y,z],
        [x + Math.cos(a) * radius,y,z + Math.sin(a) * radius],
        [x + Math.cos(b) * radius,y,z + Math.sin(b) * radius],tint);
    }
  }

  branchSilhouette(rootY:number,heading:number,length:number,rise:number,tint:RGB) {
    // A branch drawn as a tapered plane keeps the anchor and tip without the
    // close mesh's three-sided tube. It is only useful at intermediate range.
    this.triangle([0,rootY-.125,0],[0,rootY+.125,0],
      [Math.cos(heading)*length,rootY+rise,Math.sin(heading)*length],tint);
  }

  branch(rootY: number, heading: number, length: number, rise: number, tint: RGB) {
    const dx = Math.cos(heading), dz = Math.sin(heading);
    const ring = (along: number, y: number, width: number, i: number): Point => {
      const a = i * Math.PI * 2 / 3;
      return [dx * along - dz * width * Math.cos(a),
        y + width * Math.sin(a), dz * along + dx * width * Math.cos(a)];
    };
    for (let i = 0; i < 3; i++)
      this.quad(ring(0,rootY,.125,i),ring(length,rootY+rise,.025,i),
        ring(length,rootY+rise,.025,i+1),ring(0,rootY,.125,i+1),tint);
    this.triangle(ring(length,rootY+rise,.025,0),ring(length,rootY+rise,.025,2),
      ring(length,rootY+rise,.025,1),tint);
  }

  finish(): VegetationGeometry {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Uint8Array(this.colors),
      indices: new Uint32Array(this.indices),
      ...(this.windPairs ? {leafyWind:new Float32Array(this.windPairs)} : {}),
      ...(this.foliage.length ? {uvs: foliageBatchUvs(this.indices.length,this.foliage)} : {}),
      ...(this.trunkRanges.length?{trunkRanges:Uint32Array.from(this.trunkRanges)}:{}),
    };
  }
}

function variantAngle(variant: number) {
  return (((variant >>> 8) % 4096) / 4096) * Math.PI * 2;
}

const CROWN_PROFILES = [
  {name:"low", heightFactor:.89, firstFoliageM:2.15},
  {name:"medium", heightFactor:1.01, firstFoliageM:3.12},
  {name:"high", heightFactor:1.12, firstFoliageM:4.25},
] as const;

/** Geometry is addressed by the existing SEED-specific tree variant, never by camera or tile. */
type FpsLeafyTree = ForestCover & { isolated?: true; roadside?: true };
type RoadsideTree = Pick<ForestCover,"code"|"x"|"z"|"y"|"variant">;
export function roadsideTreeDimensions(variant:number) {
  return {height:6.2 + (variant % 5) * .65,radius:2 + ((variant >>> 3) % 6) * .18};
}
/** All FPS roadside distances use the same rooted crown and major limbs.
 * Reuse the feature owner and the exact existing tree dimensions. */
export function buildFpsLeafyRoadside(tile:Tile, features:readonly RoadsideTree[]) {
  return buildFpsLeafyForestPilot(tile,features.map(f=>{
    const {height,radius}=roadsideTreeDimensions(f.variant);
    return {...f,heightM:height*.82,radiusM:radius,family:"temperate-deciduous-mixed",roadside:true};
  }),"mid");
}
export function fpsIsolatedLeafyTree(feature:VegetationFeature):FpsLeafyTree | undefined {
  if (feature.kind!=="tree" || feature.family) return;
  return {code:feature.code,x:feature.x,z:feature.z,y:feature.y,
    radiusM:2.6*feature.scale,heightM:(7.2+feature.variant%5)*feature.scale,
    variant:feature.variant,family:"temperate-deciduous-mixed",isolated:true};
}
export function closeForestTreeProfile(patch: Pick<FpsLeafyTree,"variant"|"heightM"|"family"|"isolated"|"roadside">) {
  const v = patch.variant >>> 0, profile = CROWN_PROFILES[(v >>> 19) % CROWN_PROFILES.length];
  if(patch.roadside) return {name:profile.name,heightM:patch.heightM,firstFoliageM:patch.heightM*.37,branches:2+((v>>>14)%3)};
  if(patch.isolated) return {name:profile.name,heightM:patch.heightM*.95,firstFoliageM:patch.heightM*.35,branches:2+((v>>>14)%3)};
  const firstFoliageM = profile.firstFoliageM + ((v >>> 3) % 100) * .006
    + (patch.family === "conifer-boreal" ? 0 : .22);
  return {name:profile.name,heightM:patch.heightM * profile.heightFactor,
    firstFoliageM,branches:2 + ((v >>> 14) % 3)};
}

function drawFpsLeafyCrown(builder:Builder,patch:ForestCover,p:ReturnType<typeof closeForestTreeProfile>){
  builder.setLeafWind(patch.code,p.firstFoliageM,p.heightM);
  builder.woodlandCards(variantAngle(patch.variant),patch.radiusM,p.firstFoliageM,p.heightM,TREE_COLORS[patch.family]);
}

export function fpsLeafyBranchLandmarks(patch:Pick<ForestCover,"variant"|"radiusM">,p:ReturnType<typeof closeForestTreeProfile>){
  const angle=variantAngle(patch.variant),low=p.firstFoliageM;
  return Array.from({length:p.branches},(_,i)=>{
    const rootY=low*(.58+.11*i),length=patch.radiusM*(.39+.07*((patch.variant>>>(i*3))%4));
    return {rootY,heading:angle+i*2.399963,length,rise:Math.max(.4,low-rootY+.16+i*.075)};
  });
}

function drawCloseForestTree(builder: Builder, patch: FpsLeafyTree, timber: RGB, woodlandCards: boolean, allLeafy = false,variedTrunks=false) {
  const p = closeForestTreeProfile(patch), h = p.heightM, low = p.firstFoliageM;
  const r = patch.radiusM, angle = variantAngle(patch.variant), colors = TREE_COLORS[patch.family];
  if(variedTrunks&&!patch.roadside){
    builder.variedTrunk(patch,p,timber);
    const lowCrown=fpsLowTreeCanopy(patch,p);
    if(lowCrown){builder.setLeafWind(patch.code,lowCrown.bottom,lowCrown.top);
      builder.woodlandCards(angle+.41,lowCrown.radius,lowCrown.bottom,lowCrown.top,colors,lowCrown.x,lowCrown.z);}
  }
  else{
    builder.box(0,-.05,0,.48,low + (h-low)*.52 + .05,.48,timber);
    for (const b of fpsLeafyBranchLandmarks(patch,p))builder.branch(b.rootY,b.heading,b.length,b.rise,timber);
  }
  if (allLeafy || (woodlandCards && patch.family === "warm-dry-woodland")) {
    drawFpsLeafyCrown(builder,patch,p);
  } else if (patch.family === "conifer-boreal") {
    const upper = low + (h-low)*.44;
    builder.cone(0,low,0,r,(h-low)*.83,colors[0],6,angle,0,0,true);
    builder.cone(0,upper,0,r*.74,h-upper,colors[1],6,angle+.25,0,0,true);
  } else {
    builder.cone(0,low,0,r,(h-low)*.91,colors[0],7,angle,r*.12,0,true);
    const high = low + (h-low)*.13, mid = low + (h-low)*.08;
    builder.cone(r*.4,high,r*.15,r*.7,h-high,colors[1],6,angle+.4,0,0,true);
    builder.cone(-r*.32,mid,-r*.22,r*.68,(h-mid)*.91,colors[0],6,angle-.3,0,0,true);
  }
}


export function buildCloseForestTrees(tile: Tile, trees: readonly ForestCover[], woodlandCards = false) {
  const builder = new Builder(), timber: RGB = [78,59,42];
  for (const tree of trees) {
    builder.placeAt(tree.x-tile.minX-tile.size/2,elevationToRenderY(tree.y),
      tree.z-tile.minZ-tile.size/2,tree.z);
    drawCloseForestTree(builder,tree,timber,woodlandCards && tile.size === 2);
  }
  return builder.finish();
}

/** FPS levels share the four-plane cutout exactly. The proxy spends its
 * remaining four triangles on a rooted trunk. Use the two-sided leaf material. */
export function buildFpsLeafyForestPilot(tile:Tile,trees:readonly FpsLeafyTree[],detail:"leafy"|"mid"|"proxy",variedTrunks:boolean|((id:string)=>boolean)=false){
  const builder=new Builder(true),timber:RGB=[78,59,42],trunks:FpsTrunkReceipt[]=[];
  const add=(tree:FpsLeafyTree)=>{
    builder.placeAt(tree.x-tile.minX-tile.size/2,elevationToRenderY(tree.y),
      tree.z-tile.minZ-tile.size/2,tree.z);
    if(detail==="leafy"){
      const first=builder.indexCount,p=closeForestTreeProfile(tree);
      const varied=!tree.isolated&&!tree.roadside&&(typeof variedTrunks==="function"?variedTrunks(tree.code):variedTrunks);
      drawCloseForestTree(builder,tree,timber,true,true,varied);
      if(!varied&&!tree.isolated&&!tree.roadside)trunks.push({id:tree.code,x:tree.x,z:tree.z,y:tree.y,topM:p.firstFoliageM+(p.heightM-p.firstFoliageM)*.52,halfWidthM:.24,endIndex:first+30});
      return;
    }
    const p=closeForestTreeProfile(tree);
    builder.crossedTrunk(variantAngle(tree.variant),-.05,
      p.firstFoliageM+(p.heightM-p.firstFoliageM)*.52,tree.roadside ? .31 : .24,timber);
    if(detail==="mid")
      for(const b of fpsLeafyBranchLandmarks(tree,p))
        builder.branchSilhouette(b.rootY,b.heading,b.length,b.rise,timber);
    drawFpsLeafyCrown(builder,tree,p);
  };
  if(detail==="proxy"||trees.every(tree=>tree.roadside)){
    trees.forEach(add);
    return builder.finish();
  }
  const groups:Array<FpsLeafyTree[]>=Array.from({length:FPS_FOREST_PROMOTION_STEPS},()=>[]);
  for(const tree of trees){
    if(isFpsSparseForestIdentity(tree.code))add(tree);
    else groups[forestPromotionBucket(leafyWindSeed(WORLD_SEED,tree.code))].push(tree);
  }
  const ends=[builder.indexCount];
  for(const group of groups){group.forEach(add);ends.push(builder.indexCount);}
  return {...builder.finish(),leafyDensityEnds:Uint32Array.from(ends),...(trunks.length?{leafyTrunks:trunks}:{})};
}

/** Generate one tile only after the normal FPS camera enters its near halo.
 * Preserve the existing rock/isolated-tree prefix exactly: the standard
 * builder appends forest stands last (4x side + top box, then crown cones).
 * Do not change the native worker or any authoritative terrain input. */
export function buildFpsForestGeometry(tile: Tile, forest = forestCoverForTile(tile), woodlandCards = false, leafyPilot: false | "leafy" | "mid" | "proxy" = false, baseGeometry?:VegetationGeometry, convert=true, preparedVegetation?:ReturnType<typeof vegetationForTile>,variedTrunks:boolean|((id:string)=>boolean)=false) {
  const vegetation=leafyPilot?(preparedVegetation??vegetationForTile(tile)):undefined;
  const trees=vegetation?[...forest.patches,...vegetation.features.flatMap(feature=>{
    const tree=fpsIsolatedLeafyTree(feature);return tree?[tree]:[];
  })]:forest.patches;
  if (!trees.length) return;
  const base = (vegetation?buildVegetationGeometry(tile,{rocksOnly:true,features:vegetation}).geometry:baseGeometry) ?? buildVegetationGeometry(tile).geometry;
  const forestVertices=vegetation?0:forest.patches.reduce((n,tree)=>n+3*(tree.family==="conifer-boreal"?22:29),0);
  const prefix=base.indices.length-forestVertices;
  if (prefix<0||base.indices.length!==base.positions.length/3||base.indices[prefix-1]>=prefix) return;
  const close = leafyPilot?buildFpsLeafyForestPilot(tile,trees,leafyPilot,variedTrunks):buildCloseForestTrees(tile,forest.patches,woodlandCards);
  const positions = new Float32Array(prefix*3+close.positions.length),
    normals = new Float32Array(prefix*3+close.normals.length),
    colors = new Uint8Array(prefix*4+close.colors.length),
    indices = new Uint32Array(prefix+close.indices.length);
  positions.set(base.positions.subarray(0,prefix*3)); positions.set(close.positions,prefix*3);
  normals.set(base.normals.subarray(0,prefix*3)); normals.set(close.normals,prefix*3);
  colors.set(base.colors.subarray(0,prefix*4)); colors.set(close.colors,prefix*4);
  indices.set(base.indices.subarray(0,prefix));
  for (let i=0;i<close.indices.length;i++) indices[prefix+i]=close.indices[i]+prefix;
  const geometry:VegetationGeometry={positions,normals,colors,indices};
  if(close.leafyWind){geometry.leafyWind=new Float32Array(indices.length*2);geometry.leafyWind.set(close.leafyWind,prefix*2);}
  if(close.leafyDensityEnds)geometry.leafyDensityEnds=close.leafyDensityEnds.map(end=>end+prefix);
  if(close.leafyTrunks)geometry.leafyTrunks=close.leafyTrunks.map(t=>({...t,endIndex:t.endIndex+prefix}));
  if(close.trunkRanges)geometry.trunkRanges=close.trunkRanges.map(end=>end+prefix);
  if (close.uvs) {
    geometry.uvs = foliageBatchUvs(indices.length);
    geometry.uvs.set(close.uvs,prefix*2);
  }
  const empty={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
  if(convert) convertTileGeometryToEnu(tile,{terrain:empty,structures:empty,nature:geometry,detail:empty});
  return {geometry,treeCount:trees.length,nonForestVertices:prefix};
}
