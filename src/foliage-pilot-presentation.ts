import { forestCoverForTile, type ForestCover } from "./forest-cover.ts";
import { convertTileGeometryToEnu, elevationToRenderY } from "./render-frame.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_WIDTH, sourceToLonLat, wrapSourceX } from "./planet.ts";
import { coordinateValue, tileForPosition, WORLD_SEED, type Tile } from "./world.ts";
import type { Geometry } from "./geometry-core.ts";
import { FOLIAGE_CARD_ANGLES, FOLIAGE_SOLID_UV, FOLIAGE_PILOT_MAX_TILE, foliageCardUV, foliagePilotTree } from "./foliage-cards.ts";

const signatureTolerance=elevationToRenderY(.02);
const crownCount=(tree:ForestCover)=>tree.family==="conifer-boreal"?12:19;

/** Derive only the tile that can contain the exact requested candidate. Its
 * existence, bounds, dry clearance, archetype and props remain authoritative
 * in forestCoverForTile. Never generate or scan an additional tile. */
export function foliagePilotTarget(code:string): Tile | undefined {
  if(foliagePilotTree(code,WORLD_SEED)!==code)return;
  const [row,address]=code.split("/").slice(-2).map(Number);
  const latitude=sourceToLonLat(0,(row+.5)*.5).lat;
  const columns=Math.max(1,Math.floor(SOURCE_PRESENTATION_WIDTH*Math.max(.15,Math.cos(latitude))/.5));
  if(address>=columns)return;
  const jitter=(salt:number)=>(coordinateValue(address,row,salt)/2**32-.5)*.8;
  const x=wrapSourceX((address+.5+jitter(932))*SOURCE_PRESENTATION_WIDTH/columns), z=(row+.5+jitter(933))*.5;
  if(Math.abs(z)>=SOURCE_PRESENTATION_WIDTH/4)return;
  return tileForPosition(x,z);
}

/** Replace the selected native crown after worker receipt. No change to the
 * canonical worker, its evidence hashes, collisions, or the underlying SEED.
 * Refuse anything but the verified contiguous original crown slice. */
export function applyFoliagePilot(tile:Tile,stock:Geometry,code:string): {geometry:Geometry;tree:ForestCover} | undefined {
  if(tile.size>FOLIAGE_PILOT_MAX_TILE || stock.uvs || stock.positions.length!==stock.indices.length*3)return;
  const cover = forestCoverForTile(tile).patches,
    selected = cover.findIndex(tree=>tree.code===code&&tree.family==="warm-dry-woodland");
  if(selected<0)return;
  const tree=cover[selected], h=tree.heightM, r=tree.radiusM, metric=sourceUnitsPerMetreAt(tree.z);
  // The unchanged nature builder appends each forest patch's 10-triangle
  // trunk, followed by its contiguous crown. All vertices are unshared.
  const end=stock.indices.length - cover.slice(selected+1).reduce((n,p)=>n+(10+crownCount(p))*3,0);
  const start=end-crownCount(tree)*3;
  if(start<30||end>stock.indices.length)return;
  const ox=tree.x-(tile.minX+tile.size/2), oz=tree.z-(tile.minZ+tile.size/2), y=elevationToRenderY(tree.y);
  const az=(((tree.variant>>>8)%4096)/4096)*Math.PI*2;
  const positions:number[]=[], colors:number[]=[], uvs:number[]=[];
  for(const [i,offset] of FOLIAGE_CARD_ANGLES.entries()){
    const angle=az+offset, dx=Math.cos(angle)*r*metric.x, dz=Math.sin(angle)*r*metric.z,
      bottom=y+elevationToRenderY(h*.4), top=y+elevationToRenderY(h*.93);
    const a=[ox-dx,bottom,oz-dz], b=[ox+dx,bottom,oz+dz], c=[ox+dx,top,oz+dz], d=[ox-dx,top,oz-dz];
    positions.push(...a,...b,...c,...a,...c,...d);
    const L=i%2?1:0,R=1-L;
    uvs.push(...foliageCardUV(L,0),...foliageCardUV(R,0),...foliageCardUV(R,1),
      ...foliageCardUV(L,0),...foliageCardUV(R,1),...foliageCardUV(L,1));
    const dark=[104,117,69], light=[124,132,76];
    for(let j=0;j<6;j++)colors.push(...(i%2 || [2,4,5].includes(j)?light:dark),255);
  }
  // Compare the observed stock crown with its precise source recipe
  // endpoints. Check winding/triangle layout, y extent and canonical trunk
  // anchors without reconstructing or mutating the stock mesh.
  const stockSignatures: Geometry = {
    positions:new Float32Array([
      ox, y + elevationToRenderY(h*.55-.05), oz,
      ox + Math.cos(az+Math.PI*2/7)*r*metric.x, y + elevationToRenderY(h*.4), oz + Math.sin(az+Math.PI*2/7)*r*metric.z,
      ox + .12*r*metric.x, y + elevationToRenderY(h*.90), oz,
    ]),normals:new Float32Array(9),colors:new Uint8Array(12),indices:new Uint32Array(),
  };
  convertTileGeometryToEnu(tile,{nature:stockSignatures} as Parameters<typeof convertTileGeometryToEnu>[1]);
  const sp=stockSignatures.positions,p=stock.positions;
  const matches=(i:number,j:number,omitHorizontal=false)=>Math.abs(p[i*3+1]-sp[j*3+1])<signatureTolerance &&
    (omitHorizontal||Math.hypot(p[i*3]-sp[j*3],p[i*3+2]-sp[j*3+2])<signatureTolerance);
  if(!matches(start-1,0,true)||!matches(start,1)||!matches(start+1,2))return;
  for(let i=0;i<stock.indices.length;i++)if(stock.indices[i]!==i)return;
  const patch: Geometry={
    positions:new Float32Array(positions), normals:new Float32Array(positions.length), colors:new Uint8Array(colors),
    indices:Uint32Array.from({length:24},(_,i)=>i), uvs:new Float32Array(uvs)
  };
  convertTileGeometryToEnu(tile,{nature:patch} as Parameters<typeof convertTileGeometryToEnu>[1]);
  const splice = <A extends Float32Array|Uint8Array>(s:A,m:A,stride:number): A => {
    const C=s.constructor as {new(length:number):A}, out=new C(s.length-(end-start)*stride+m.length);
    out.set(s.subarray(0,start*stride));out.set(m,start*stride);out.set(s.subarray(end*stride),start*stride+m.length);
    return out;
  };
  const count=stock.indices.length-(end-start)+patch.indices.length,index=Uint32Array.from({length:count},(_,i)=>i),
    atlasUVs=new Float32Array(count*2);
  for(let i=0;i<count;i++)atlasUVs.set(FOLIAGE_SOLID_UV,i*2);
  atlasUVs.set(patch.uvs!,start*2);
  return {tree, geometry: { positions:splice(stock.positions,patch.positions,3), normals:splice(stock.normals,patch.normals,3),
      colors:splice(stock.colors,patch.colors,4),indices:index,uvs:atlasUVs }};
}
