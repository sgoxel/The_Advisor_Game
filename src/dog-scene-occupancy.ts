import type { DogGround, DogHousehold, DogPoint } from "./domestic-dog.ts";
import type { Geometry, TileGeometry } from "./geometry-core.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE } from "./planet.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import { tileAt, tileForPosition, type Tile } from "./world.ts";

type Point = { x: number; y: number; z: number };
type Bounds = { loX: number; hiX: number; loZ: number; hiZ: number };
type Face = Bounds & { points: readonly Point[]; high: number };
export type DogSceneTile = Readonly<{ tile: Tile; geometry: TileGeometry }>;
const MAX_PADS_M=12, MAX_TILES=9, MAX_TRIANGLES=750_000, WALKABLE_STEP_M=.09;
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
export function dogEmittedObstacleGuard(home: DogHousehold, supplied: readonly DogSceneTile[]): DogGround["certifies"] | null {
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
    const base=frame.patchTransform(tile), yaw=base.yawDegrees*Math.PI/180, c=Math.cos(yaw),s=Math.sin(yaw);
    const convert=(p:Float32Array,i:number):Point=>({
      x:(base.x+c*p[i]+s*p[i+2])*SCALE,y:p[i+1]*SCALE,z:(base.z-s*p[i]+c*p[i+2])*SCALE,
    });
    function ingest(g:Geometry|undefined,terrain:boolean) {
      if(!g)return !terrain;
      const {indices,positions}=g;
      if(!(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||positions.length%3||indices.length%3)return false;
      faceCount+=indices.length/3;
      if(faceCount>MAX_TRIANGLES||terrain&&indices.length===0)return false;
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i]*3,b=indices[i+1]*3,d=indices[i+2]*3;
        if(Math.max(a,b,d)+2>=positions.length)return false;
        const p=convert(positions,a),q=convert(positions,b),r=convert(positions,d);
        if(![p,q,r].every(finite))return false;
        const bounds={loX:Math.min(p.x,q.x,r.x),hiX:Math.max(p.x,q.x,r.x),loZ:Math.min(p.z,q.z,r.z),hiZ:Math.max(p.z,q.z,r.z)};
        if(!intersects(bounds,capturedBounds))continue;
        if(terrain&&Math.abs((q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x))<=1e-8)continue;
        (terrain?floors:solids).push({...bounds,points:[p,q,r],high:Math.max(p.y,q.y,r.y)});
      }
      return true;
    }
    if(!ingest(pack.geometry.terrain,true)||!pack.geometry.structures||!pack.geometry.detail||!pack.geometry.nature||
      !layers.every(key=>ingest(pack.geometry[key],false)))return null;
  }
  if(!floors.length)return null;
  return (a,b,radius)=>{
    if(!(radius>0&&radius<=.6)||![a.x,a.z,b.x,b.z].every(Number.isFinite))return false;
    const p=frame.sourceToRender(a.x,a.z),q=frame.sourceToRender(b.x,b.z);
    if(Math.hypot((p.x-q.x)*SCALE,(p.z-q.z)*SCALE)>.52)return false;
    const pad=radius+.005, area={
      loX:Math.min(p.x,q.x)*SCALE-pad,hiX:Math.max(p.x,q.x)*SCALE+pad,
      loZ:Math.min(p.z,q.z)*SCALE-pad,hiZ:Math.max(p.z,q.z)*SCALE+pad,
    };
    if(area.loX < -MAX_PADS_M || area.hiX > MAX_PADS_M || area.loZ < -MAX_PADS_M || area.hiZ > MAX_PADS_M)return false;
    let support=Infinity,covered=0;
    for(const f of floors)if(intersects(f,area)){
      const inside=cut(f.points,area);
      covered+=projectedArea(inside);
      for(const v of inside)support=Math.min(support,v.y);
    }
    const expected=(area.hiX-area.loX)*(area.hiZ-area.loZ);
    // Missing top faces or excessive overlap are not evidence of a floor.
    // An independent whole-cell terrain certificate remains mandatory.
    if(!Number.isFinite(support)||Math.abs(covered-expected)>.004)return false;
    const limit=support+WALKABLE_STEP_M;
    for(const f of solids)if(f.high>limit&&intersects(f,area)&&cut(f.points,area).some(v=>v.y>limit))return false;
    return true;
  };
}
