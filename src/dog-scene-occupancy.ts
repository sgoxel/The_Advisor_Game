import type { DogGround, DogHousehold, DogPoint } from "./domestic-dog.ts";
import type { Geometry } from "./geometry-core.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE } from "./planet.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import { tileAt, tileForPosition, type Tile } from "./world.ts";

type Point = { x: number; y: number; z: number };
type ElevatedDogPoint = DogPoint & Readonly<{elevation:number}>;
type Bounds = { loX: number; hiX: number; loZ: number; hiZ: number };
type Face = Bounds & { points: readonly Point[]; high: number; structure: boolean };
export type DogCollisionLayer=Pick<Geometry,"positions"|"indices">;
export type DogCollisionGeometry={
  [K in "terrain"|"structures"|"detail"|"nature"]:DogCollisionLayer;
}&{[K in "closeDetail"|"streetTrees"]?:DogCollisionLayer};
export type DogSceneTile = Readonly<{ tile: Tile; geometry: DogCollisionGeometry; surveyHome?: DogPoint }>;
export const DOG_SUPPORT_RADIUS_M=12;
const MAX_PADS_M=DOG_SUPPORT_RADIUS_M, MAX_TILES=9, MAX_TRIANGLES=750_000, WALKABLE_STEP_M=.09;
const layers = ["structures","detail","closeDetail","nature","streetTrees"] as const;
const finite = (v: Point) => [v.x,v.y,v.z].every(Number.isFinite);

export function requiredDogSceneTiles(home: DogPoint): readonly Tile[] {
  if (![home.x,home.z].every(Number.isFinite)) return [];
  try {
    const p=tileForPosition(home.x,home.z);
    const result: Tile[]=[];
    // A full one-tile halo is required because a prop may be emitted by an
    // adjoining tile while its mesh overlaps the path. Keep scope near home.
    for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++)result.push(tileAt(p.level,p.x+x,p.z+z));
    return new Set(result.map(t=>t.key)).size===MAX_TILES?result:[];
  } catch { return []; }
}

function clip(points: readonly Point[], distance: (p:Point)=>number) {
  const result:Point[]=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],d=distance(a),e=distance(b);
    if(d>=0)result.push(a);
    if((d<0&&e>0)||(d>0&&e<0)){
      const t=d/(d-e);
      result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
    }
  }
  return result;
}

const intersects = (a:Bounds,b:Bounds) => a.loX<=b.hiX&&a.hiX>=b.loX&&a.loZ<=b.hiZ&&a.hiZ>=b.loZ;
const cut = (points:readonly Point[],b:Bounds) =>
  clip(clip(clip(clip(points,p=>p.x-b.loX),p=>b.hiX-p.x),p=>p.z-b.loZ),p=>b.hiZ-p.z);
/** Hull of circumscribed endpoint disks contains the full physical sweep.
 * This is not a reduced body radius or an allowed gap in floor coverage. */
function sweptPad(a:Point,b:Point,pad:number) {
  const n=16,r=pad/Math.cos(Math.PI/n),points:Point[]=[];
  for(const p of [a,b])for(let i=0;i<n;i++){
    const angle=2*Math.PI*i/n;
    points.push({x:p.x+r*Math.cos(angle),y:0,z:p.z+r*Math.sin(angle)});
  }
  points.sort((p,q)=>p.x-q.x||p.z-q.z);
  const cross=(a:Point,b:Point,p:Point)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
  const chain=(seq:Point[])=>{
    const result:Point[]=[];
    for(const p of seq){
      while(result.length>=2&&cross(result.at(-2)!,result.at(-1)!,p)<=0)result.pop();
      result.push(p);
    }
    return result.slice(0,-1);
  };
  return [...chain(points),...chain(points.slice().reverse())];
}
const projectedArea = (points:readonly Point[]) => {
  if(points.length<3)return 0;
  const a=points[0];let area=0;
  for(let i=1;i+1<points.length;i++){
    const b=points[i],c=points[i+1];
    area+=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  }
  return Math.abs(area)*.5;
};
const capturedBounds:Bounds={loX:-MAX_PADS_M,hiX:MAX_PADS_M,loZ:-MAX_PADS_M,hiZ:MAX_PADS_M};

/** An additional negative-only guard over the actual close-detail meshes.
 * It does not prove dry/legal ground, grade, registration, moving
 * obstructions, or where the dog should go. Use the independent route
 * certificate as well. Ground skirts have zero projected area; walls do not
 * need nonzero projected area to block the dog. */
export function dogEmittedSceneGuard(home: Pick<DogHousehold,"home">, supplied: readonly DogSceneTile[]) {
  const required=requiredDogSceneTiles(home.home);
  if(required.length!==MAX_TILES||supplied.length!==required.length)return null;
  const byKey=new Map(supplied.map(x=>[x.tile.key,x]));
  if(byKey.size!==supplied.length)return null;
  const frame=new LocalRenderFrame(home.home.x,home.home.z);
  const floors:Face[]=[], solids:Face[]=[];
  let faceCount=0;
  for(const tile of required){
    const pack=byKey.get(tile.key);
    if(!pack||pack.tile.level!==tile.level||pack.tile.size!==tile.size||pack.tile.minX!==tile.minX||pack.tile.minZ!==tile.minZ||!pack.geometry)return null;
    const verifiedCentre=pack.surveyHome?.x===home.home.x&&pack.surveyHome?.z===home.home.z;
    if(pack.surveyHome&&!verifiedCentre)return null;
    const base=frame.patchTransform(tile), yaw=base.yawDegrees*Math.PI/180, c=Math.cos(yaw),s=Math.sin(yaw);
    const convert=(p:Float32Array,i:number):Point=>({
      x:(base.x+c*p[i]+s*p[i+2])*SCALE,y:p[i+1]*SCALE,z:(base.z-s*p[i]+c*p[i+2])*SCALE,
    });
    function ingest(g:DogCollisionLayer|undefined,terrain:boolean,structure=false) {
      if(!g)return !terrain;
      const {indices,positions}=g;
      if(!(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||positions.length%3||indices.length%3)return false;
      faceCount+=indices.length/3;
      if(faceCount>MAX_TRIANGLES||terrain&&indices.length===0&&!verifiedCentre)return false;
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i]*3,b=indices[i+1]*3,d=indices[i+2]*3;
        if(Math.max(a,b,d)+2>=positions.length)return false;
        const p=convert(positions,a),q=convert(positions,b),r=convert(positions,d);
        if(![p,q,r].every(finite))return false;
        const bounds={loX:Math.min(p.x,q.x,r.x),hiX:Math.max(p.x,q.x,r.x),loZ:Math.min(p.z,q.z,r.z),hiZ:Math.max(p.z,q.z,r.z)};
        if(!intersects(bounds,capturedBounds))continue;
        if(terrain&&Math.abs((q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x))<=1e-8)continue;
        (terrain?floors:solids).push({...bounds,points:[p,q,r],high:Math.max(p.y,q.y,r.y),structure});
      }
      return true;
    }
    if(!ingest(pack.geometry.terrain,true)||!pack.geometry.structures||!pack.geometry.detail||!pack.geometry.nature||
      !layers.every(key=>ingest(pack.geometry[key],false,key==="structures")))return null;
  }
  if(!floors.length)return null;
  function areaFor(a:DogPoint,b:DogPoint,radius:number) {
    if(!(radius>0&&radius<=.6)||![a.x,a.z,b.x,b.z].every(Number.isFinite))return null;
    const p=frame.sourceToRender(a.x,a.z),q=frame.sourceToRender(b.x,b.z);
    if(Math.hypot((p.x-q.x)*SCALE,(p.z-q.z)*SCALE)>.52)return null;
    const pad=radius+.005, area={
      loX:Math.min(p.x,q.x)*SCALE-pad,hiX:Math.max(p.x,q.x)*SCALE+pad,
      loZ:Math.min(p.z,q.z)*SCALE-pad,hiZ:Math.max(p.z,q.z)*SCALE+pad,
    };
    return area.loX < -MAX_PADS_M || area.hiX > MAX_PADS_M || area.loZ < -MAX_PADS_M || area.hiZ > MAX_PADS_M
      ? null : area;
  }
  function baseFor(area:Bounds,outline?:Point[]) {
    let low=Infinity,high=-Infinity,covered=0;
    for(const f of floors)if(intersects(f,area)){
      const inside=outline?intersectProjected(f.points,outline):cut(f.points,area);
      covered+=projectedArea(inside);
      for(const v of inside){low=Math.min(low,v.y);high=Math.max(high,v.y);}
    }
    const expected=outline?projectedArea(outline):(area.hiX-area.loX)*(area.hiZ-area.loZ);
    // Missing top faces or excessive overlap are not evidence of a floor.
    return Number.isFinite(low)&&Math.abs(covered-expected)<=.004?{low,high,expected}:null;
  }
  const certifies:DogGround["certifies"]=(a,b,radius)=>{
    const area=areaFor(a,b,radius),base=area&&baseFor(area);
    if(!area||!base)return false;
    const limit=base.low+WALKABLE_STEP_M;
    return !solids.some(f=>f.high>limit&&intersects(f,area)&&cut(f.points,area).some(v=>v.y>limit));
  };
  /** Only call for an independently certified owned frontage. A single, low,
   * almost level structural top must continuously cover the complete pad.
   * Unknown/mixed support is not a ground estimate. This runs at lane build. */
  function supportOver(a:ElevatedDogPoint,b:ElevatedDogPoint,area:Bounds,outline?:Point[]) {
    const base=baseFor(area,outline);
    if(!base||base.high-base.low>.002
      ||![a.elevation,b.elevation].every(y=>Number.isFinite(y)&&y>=base.low-.002&&y<=base.high+.002))return null;
    const raised:{points:Point[];size:number;low:number;high:number;structure:boolean}[]=[];
    let upper=-Infinity;
    for(const f of solids){
      if(f.high<=base.low+.003||!intersects(f,area))continue;
      const points=outline?intersectProjected(f.points,outline):cut(f.points,area), size=projectedArea(points);
      if(points.some(v=>v.y>base.low+WALKABLE_STEP_M))return null;
      if(size<=1e-10||points.every(v=>v.y<=base.low+.003))continue;
      if(raised.length>=24)return null;
      const heights=points.map(p=>p.y),low=Math.min(...heights),high=Math.max(...heights);
      upper=Math.max(upper,high);
      raised.push({points,size,low,high,structure:f.structure});
    }
    if(!raised.length)return 0;
    // Ignore a lower slab only when a distinct, uninterrupted upper layer
    // covers the whole pad. Do not sum coverage from different elevations.
    const top=raised.filter(p=>p.high>=upper-.002);
    let low=Infinity, high=-Infinity, areaSum=0;
    for(let i=0;i<top.length;i++){
      const part=top[i];
      if(!part.structure||part.low<Math.max(base.high+.003,upper-.002))return null;
      for(let j=0;j<i;j++)if(projectedArea(intersectProjected(part.points,top[j].points))>1e-10)return null;
      areaSum+=part.size;low=Math.min(low,part.low);high=Math.max(high,part.high);
    }
    if(Math.abs(areaSum-base.expected)>1e-7||high-low>.002)return null;
    return (low+high-base.low-base.high)/2;
  }
  function flatSupportM(a:ElevatedDogPoint,b:ElevatedDogPoint,radius:number){
    const rectangle=areaFor(a,b,radius);
    if(!rectangle)return null;
    const whole=supportOver(a,b,rectangle);
    if(whole!==null)return whole;
    const p=frame.sourceToRender(a.x,a.z),q=frame.sourceToRender(b.x,b.z);
    const outline=sweptPad({x:p.x*SCALE,y:0,z:p.z*SCALE},{x:q.x*SCALE,y:0,z:q.z*SCALE},radius+.005);
    const area={loX:Math.min(...outline.map(v=>v.x)),hiX:Math.max(...outline.map(v=>v.x)),
      loZ:Math.min(...outline.map(v=>v.z)),hiZ:Math.max(...outline.map(v=>v.z))};
    if(area.loX<-MAX_PADS_M||area.hiX>MAX_PADS_M||area.loZ<-MAX_PADS_M||area.hiZ>MAX_PADS_M)return null;
    return supportOver(a,b,area,outline);
  }
  return {certifies,flatSupportM};
}

function intersectProjected(subject:readonly Point[], boundary:readonly Point[]) {
  let result=[...subject], winding=0;
  for(let i=0;i<boundary.length;i++){
    const p=boundary[i],q=boundary[(i+1)%boundary.length];winding+=p.x*q.z-p.z*q.x;
  }
  for(let i=0;i<boundary.length&&result.length;i++){
    const p=boundary[i],q=boundary[(i+1)%boundary.length];
    result=clip(result,v=>Math.sign(winding)*((q.x-p.x)*(v.z-p.z)-(q.z-p.z)*(v.x-p.x)));
  }
  return result;
}

export function dogEmittedObstacleGuard(home:DogHousehold,supplied:readonly DogSceneTile[]) {
  return dogEmittedSceneGuard(home,supplied)?.certifies??null;
}
