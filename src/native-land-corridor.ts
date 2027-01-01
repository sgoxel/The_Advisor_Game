import {provenRenderBorderStart} from "./wolf-native-border-provenance.ts";
import type { TileGeometry } from "./geometry-core.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE } from "./planet.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import { tileAt,tileForPosition,type Tile } from "./world.ts";

export type CorridorPoint = { x:number;z:number };
type Point = CorridorPoint;
type Vec = Point & { y:number };
type Box = { loX:number;hiX:number;loZ:number;hiZ:number };
type Layer = "terrain"|"structures"|"detail"|"closeDetail"|"nature"|"streetTrees";
type Face = { v:Vec[]; box:Box; layer:Layer };
export type NativeCorridorTile = Readonly<{tile:Tile; geometry:TileGeometry; nativeAdaptive?:boolean}>;
const layers:readonly Layer[]=["terrain","structures","detail","closeDetail","nature","streetTrees"];
const PAD=.001, SLIVER=1e-10, COVERAGE_TOLERANCE=1e-5, MAX_TRIANGLES=1_000_000;
const finite=(p:Vec)=>[p.x,p.y,p.z].every(Number.isFinite);
export type CorridorProfile=Readonly<{radiusM:number;bodyRadiusM:number;bodyHeightM:number;maxGrade:number;maxSpacingM:number}>;
function validProfile(p:CorridorProfile){
 return [p.radiusM,p.bodyRadiusM,p.bodyHeightM,p.maxGrade,p.maxSpacingM].every(x=>Number.isFinite(x)&&x>0)&&p.bodyRadiusM<=p.radiusM;
}
const overlaps=(a:Box,b:Box)=>a.loX<=b.hiX&&a.hiX>=b.loX&&a.loZ<=b.hiZ&&a.hiZ>=b.loZ;
function bounded(points:readonly Point[],pad=0):Box{
  return {loX:Math.min(...points.map(p=>p.x))-pad,hiX:Math.max(...points.map(p=>p.x))+pad,
    loZ:Math.min(...points.map(p=>p.z))-pad,hiZ:Math.max(...points.map(p=>p.z))+pad};
}
function clip(poly:readonly Vec[],d:(p:Vec)=>number){
  const out:Vec[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],da=d(a),db=d(b);
    if(da>=0)out.push(a);
    if(da<0&&db>0||da>0&&db<0){
      const f=da/(da-db);
      out.push({x:a.x+f*(b.x-a.x),y:a.y+f*(b.y-a.y),z:a.z+f*(b.z-a.z)});
    }
  }
  return out;
}
const crop=(p:Vec[],b:Box)=>clip(clip(clip(clip(p,v=>v.x-b.loX),v=>b.hiX-v.x),v=>v.z-b.loZ),v=>b.hiZ-v.z);
function signedArea(p:Vec[]){
  return p.reduce((a,b,i)=>{const c=p[(i+1)%p.length];return a+b.x*c.z-c.x*b.z},0)/2;
}
const area=(p:Vec[])=>Math.abs(signedArea(p));
const floorOverlap=(a:Vec[],b:Vec[])=>area(b.reduce((a,p,i)=>{
  const q=b[(i+1)%b.length],sign=Math.sign(signedArea(b));
  return clip(a,v=>sign*((q.x-p.x)*(v.z-p.z)-(q.z-p.z)*(v.x-p.x)));
},a));
function floorGrade([a,b,c]:Vec[]){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,u=c.x-a.x,v=c.y-a.y,w=c.z-a.z;
  return Math.hypot(y*w-z*v,x*v-y*u)/Math.abs(z*u-x*w);
}
const sameTile=(a:Tile,b:Tile)=>a.key===b.key&&a.level===b.level&&a.size===b.size&&a.minX===b.minX&&a.minZ===b.minZ;

export function requiredNativeLandTiles(lanes:readonly (readonly Point[])[]):readonly Tile[]|null{
  const need=new Map<string,Tile>();
  try {
    for(const lane of lanes)for(const p of lane){
      const base=tileForPosition(p.x,p.z);
      if(base.size!==2)return null;
      // Conservative one-tile halo: adjacent prop triangles can extend outside their owning patch.
      for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){
        const tile=tileAt(base.level,base.x+x,base.z+z);need.set(tile.key,tile);
      }
    }
  } catch {return null}
  return need.size>0&&need.size<=24?[...need.values()]:null;
}

/** Complete authoritative emitted detail triangles only. No viewport,
 * visual LOD, claimed Boolean clearance or terrain-only proxy can grant occupancy. */
export function nativeLandCorridor(origin:Point,lanes:readonly (readonly Point[])[],supplied:readonly NativeCorridorTile[],profile:CorridorProfile){
  const required=requiredNativeLandTiles(lanes);
  if(!required||supplied.length!==required.length||!validProfile(profile))return null;
  const byKey=new Map(supplied.map(s=>[s.tile.key,s]));
  if(byKey.size!==required.length)return null;
  const frame=new LocalRenderFrame(origin.x,origin.z), local=(p:Point)=>{
    const m=frame.sourceToRender(p.x,p.z);return {x:m.x*SCALE,z:m.z*SCALE};
  };
  const bounds=bounded(lanes.flatMap(lane=>lane.map(local)),profile.radiusM+PAD*2);
  if(bounds.hiX-bounds.loX>52||bounds.hiZ-bounds.loZ>52)return null;
  const floors:Face[]=[],solids:Face[]=[];
  let triangles=0, renderOnlySkirtTriangles=0;
  for(const tile of required){
    const actual=byKey.get(tile.key);
    if(!actual||!sameTile(actual.tile,tile))return null;
    const f=frame.patchTransform(tile),a=f.yawDegrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    for(const layer of layers){
      const mesh=actual.geometry[layer];
      if(!mesh&&(layer==="closeDetail"||layer==="streetTrees"))continue;
      if(!(mesh?.positions instanceof Float32Array)||!(mesh.indices instanceof Uint32Array)
        ||mesh.positions.length%3!==0||mesh.indices.length%3!==0||layer==="terrain"&&!mesh.indices.length)return null;
      triangles+=mesh.indices.length/3;
      if(triangles>MAX_TRIANGLES)return null;
      const point=(j:number):Vec=>{
        const i=3*j,x=mesh.positions[i],z=mesh.positions[i+2];
        return {x:(f.x+c*x+s*z)*SCALE,y:mesh.positions[i+1]*SCALE,z:(f.z-s*x+c*z)*SCALE};
      };
      const border=layer==="terrain"?provenRenderBorderStart(tile,mesh,actual.nativeAdaptive):null;
      if(border!==null)renderOnlySkirtTriangles+=(mesh.indices.length-border)/3;
      for(let i=0;i<(border??mesh.indices.length);i+=3){
        const v=[point(mesh.indices[i]),point(mesh.indices[i+1]),point(mesh.indices[i+2])];
        if(!v.every(finite))return null;
        const box=bounded(v);
        if(!overlaps(bounds,box))continue;
        // Top triangles plus collision layers. Vertical landscape faces are solid.
        (layer==="terrain"&&area(v)>SLIVER?floors:solids).push({v,box,layer});
      }
    }
  }
  if(!floors.length)return null;
  const checked={covered:0,blocked:0,maxSlope:0,maxGapM2:0};
  let vegetationOnlyBlock=false;
  const certifies=(a:Point,b:Point,r:number)=>{
    vegetationOnlyBlock=false;
    const p=local(a),q=local(b), box=bounded([p,q],r+PAD);
    if(r!==profile.radiusM||![p.x,p.z,q.x,q.z].every(Number.isFinite)||Math.hypot(p.x-q.x,p.z-q.z)>profile.maxSpacingM||
       box.loX<bounds.loX||box.hiX>bounds.hiX||box.loZ<bounds.loZ||box.hiZ>bounds.hiZ)return false;
    const bits=floors.filter(f=>overlaps(f.box,box)).map(f=>({f,v:crop(f.v,box)})).filter(b=>area(b.v)>SLIVER);
    const expected=(box.hiX-box.loX)*(box.hiZ-box.loZ), covered=bits.reduce((n,f)=>n+area(f.v),0);
    const overlapArea=bits.reduce((n,f,i)=>n+bits.slice(i+1).reduce((m,g)=>m+floorOverlap(f.v,g.v),0),0);
    const error=Math.max(Math.abs(expected-covered),overlapArea);
    if(!bits.length||error>COVERAGE_TOLERANCE)return false;
    const slope=Math.max(...bits.map(b=>floorGrade(b.f.v)));
    checked.maxSlope=Math.max(checked.maxSlope,slope);checked.maxGapM2=Math.max(checked.maxGapM2,error);
    if(slope>profile.maxGrade)return false;
    const heights=bits.flatMap(x=>x.v.map(p=>p.y));
    const bottom=Math.min(...heights)+PAD, top=Math.max(...heights)+profile.bodyHeightM+PAD*2;
    for(const f of solids){
      if(!overlaps(f.box,box)||!clip(clip(crop(f.v,box),p=>p.y-bottom),p=>top-p.y).length)continue;
      if(f.layer!=="nature"){vegetationOnlyBlock=false;checked.blocked++;return false;}
      vegetationOnlyBlock=true;
    }
    if(vegetationOnlyBlock){checked.blocked++;return false;}
    checked.covered++;
    return true;
  };
  // Exact emitted terrain datum; no first-hit choice when faces overlap.
  function floorDelta(point:Point&{elevation:number}){
    const {x,z}=local(point);if(![x,z,point.elevation].every(Number.isFinite))return Infinity;
    let delta=0,found=false;
    for(const f of floors){
      if(!overlaps({loX:x-1e-7,hiX:x+1e-7,loZ:z-1e-7,hiZ:z+1e-7},f.box))continue;
      const [a,b,c]=f.v,den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);
      if(Math.abs(den)<1e-10)continue;
      const u=((b.z-c.z)*(x-c.x)+(c.x-b.x)*(z-c.z))/den,v=((c.z-a.z)*(x-c.x)+(a.x-c.x)*(z-c.z))/den,w=1-u-v;
      if(Math.min(u,v,w)>=-1e-7){found=true;delta=Math.max(delta,Math.abs(u*a.y+v*b.y+w*c.y-point.elevation));}
    }
    return found?delta:Infinity;
  }
  return {certifies,floorDelta,checked,triangles,renderOnlySkirtTriangles,tileCount:required.length,
    get vegetationOnlyBlock(){return vegetationOnlyBlock;}};
}
