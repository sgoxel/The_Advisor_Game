import type { Geometry } from "./geometry-core.ts";
import type { Tile } from "./world-core.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX } from "./planet.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { planPoiThemedDressing, type PoiDressingInput, type PoiDressingKeepout,
  type PoiDressingReceipt, type PoiDressingSupport } from "./poi-themed-dressing.ts";

/** Retained only until the two existing SiteBuilder.finish() arrays are
 * available. Refer to the emitted raw patch-local mesh, NOT the merged tile
 * mesh or its later canonical ENU conversion. Start/count are index units. */
export type NativePoiBoxRange=Readonly<{mesh:Pick<Geometry,"positions"|"indices">;start:number;count:number}>;
type NativeTile=Pick<Tile,"key"|"level"|"minX"|"minZ"|"size">;
export type PoiDressingStreamReceipt=Pick<PoiDressingReceipt,
  "id"|"owner"|"theme"|"model"|"variant"|"x"|"y"|"z"|"yaw"
>;
export type NativePoiDressingInput=Omit<PoiDressingInput,"native">&Readonly<{
  tile:NativeTile;
  structures:NativePoiBoxRange; detail:NativePoiBoxRange;
  /** If present, tag the original offering-capable plinth box's FIRST index
   * from SiteBuilder.indexCount, before that actual stock box is emitted. */
  offeringSurfaceStart?:number;
  /** Optional additional, native site-local walking/fixture envelopes.
   * The canonical access branch and its arrival never need a duplicate. */
  extraKeepouts?:readonly PoiDressingKeepout[];
}>;

const PER_BOX=30,BOXES_MAX=64, DIM_EPS_M=.002;
// Five unindexed faces in SiteBuilder.box emission order. Bit 0 is maximum
// X, bit 1 maximum Y, bit 2 maximum Z; the unrendered underside is implicit.
const BOX_ATOMS=[0,2,3,0,3,1,5,7,6,5,6,4,4,6,2,4,2,0,1,3,7,1,7,5,2,6,7,2,7,3] as const;

function validRange({mesh,start,count}:NativePoiBoxRange){
  return mesh.positions instanceof Float32Array&&mesh.indices instanceof Uint32Array&&mesh.positions.length%3===0&&
    Number.isSafeInteger(start)&&Number.isSafeInteger(count)&&start>=0&&count>=0&&count%PER_BOX===0&&
    start+count<=mesh.indices.length&&(start+count)*3<=mesh.positions.length;
}

function decodeBoxes(range:NativePoiBoxRange,kind:"landmark"|"detail",
 tileToSiteX:number,tileToSiteZ:number,unitsX:number,unitsZ:number){
  const {mesh,start,count}=range,result:PoiDressingKeepout[]=[];
  for(let boxStart=start;boxStart<start+count;boxStart+=PER_BOX){
    const vertices=mesh.positions;
    let ax=Infinity,ay=Infinity,az=Infinity,bx=-Infinity,by=-Infinity,bz=-Infinity;
    for(let i=boxStart;i<boxStart+PER_BOX;i++){
      // Stock SiteBuilder stores one vertex per index. Refuse a changed,
      // truncated or merged range rather than dress incomplete geometry.
      if(mesh.indices[i]!==i)return undefined;
      const n=i*3,x=vertices[n],y=vertices[n+1],z=vertices[n+2];
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))return undefined;
      ax=Math.min(ax,x); ay=Math.min(ay,y); az=Math.min(az,z);
      bx=Math.max(bx,x); by=Math.max(by,y); bz=Math.max(bz,z);
    }
    if(!(ax<bx&&ay<by&&az<bz))return undefined;
    for(let i=0;i<PER_BOX;i++){
      const n=(boxStart+i)*3,bits=BOX_ATOMS[i];
      if(vertices[n]!==((bits&1)?bx:ax)||vertices[n+1]!==((bits&2)?by:ay)||
         vertices[n+2]!==((bits&4)?bz:az))return undefined;
    }
    const unit=CANONICAL_METRES_PER_SOURCE_UNIT;
    result.push({id:kind+"/"+(boxStart-start)/PER_BOX,kind,
      x0:(ax+tileToSiteX)/unitsX,x1:(bx+tileToSiteX)/unitsX,
      z0:(az+tileToSiteZ)/unitsZ,z1:(bz+tileToSiteZ)/unitsZ,y0:ay*unit,y1:by*unit});
  }
  return result;
}

function exposedPlinthSupports(q:PoiDressingKeepout,yaw:number):PoiDressingSupport[]{
  const w=q.x1-q.x0,d=q.z1-q.z0;
  // Only the explicitly tagged native top. Corner contacts avoid the raised
  // central plinth shaft, whose original occupied box still vetoes contact.
  if(Math.abs(w-3.1)>DIM_EPS_M||Math.abs(d-2.6)>DIM_EPS_M||Math.abs(q.y1-q.y0-1.1)>DIM_EPS_M)return [];
  const left=q.x0+w*.15,right=q.x1-w*.15,near=q.z0+d*.19,far=q.z1-d*.19;
  return [[left,near],[left,far],[right,near],[right,far]].map(([x,z],i)=>({
    id:q.id+"/exposed-top/"+i,obstacleId:q.id,kind:"existing-offering-surface",
    x,z,y:q.y1,yaw,contact:q,
  }));
}

/** Adapt authentic close-LOD CriticalSite geometry before it is consumed by
 * terrain streaming. No geometry is cloned/modified and no occupancy is
 * retained on a tile packet. Only bounded static art placements emerge.
 * A WildernessKind ruin has no canonical CriticalSite branch and cannot use
 * this narrow path. Mismatched native geometry omits dressing, not the site. */
export function planNativePoiDressing(input:NativePoiDressingInput):readonly PoiDressingStreamReceipt[]{
  const {site,tile,structures,detail,extraKeepouts,offeringSurfaceStart}=input;
  if(tile.level!==17||tile.size!==2||!tile.key||!Number.isFinite(tile.minX)||!Number.isFinite(tile.minZ)||
     !validRange(structures)||!validRange(detail)||structures.count===0||
     (structures.count+detail.count)/PER_BOX+(extraKeepouts?.length??0)>BOXES_MAX)return [];
  const centreX=tile.minX+tile.size/2,tileToSiteX=wrapSourceX(centreX-site.x),tileToSiteZ=tile.minZ+tile.size/2-site.z;
  if(!Number.isFinite(tileToSiteX)||!Number.isFinite(tileToSiteZ)||
     -tileToSiteX< -tile.size/2||-tileToSiteX>=tile.size/2|| -tileToSiteZ< -tile.size/2||-tileToSiteZ>=tile.size/2)return [];
  const metric=sourceUnitsPerMetreAt(site.z),
    primary=decodeBoxes(structures,"landmark",tileToSiteX,tileToSiteZ,metric.x,metric.z),
    debris=decodeBoxes(detail,"detail",tileToSiteX,tileToSiteZ,metric.x,metric.z);
  if(!primary||!debris)return [];
  let supports:readonly PoiDressingSupport[]=[];
  if(offeringSurfaceStart!==undefined&&site.kind==="critical-place"&&site.archetype==="way-shrine"){
    const ordinal=(offeringSurfaceStart-structures.start)/PER_BOX,host=primary[ordinal];
    if(Number.isSafeInteger(ordinal)&&host){
      const yaw=Math.atan2(wrapSourceX(site.access.x-site.x)/metric.x,(site.access.z-site.z)/metric.z);
      supports=exposedPlinthSupports(host,yaw);
    }
  }
  return planPoiThemedDressing({
    seed:input.seed,site,accessRoad:input.accessRoad,readSurface:input.readSurface,season:input.season,limit:input.limit,
    native:{siteCode:site.code,complete:true,keepouts:[...primary,...debris,...(extraKeepouts??[])],supports},
  }).map(({id,owner,theme,model,variant,x,y,z,yaw})=>({id,owner,theme,model,variant,x,y,z,yaw}));
}
