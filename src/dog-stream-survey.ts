import type { DogPoint } from "./domestic-dog.ts";
import { DOG_SUPPORT_RADIUS_M, requiredDogSceneTiles,
  type DogCollisionGeometry, type DogCollisionLayer, type DogSceneTile } from "./dog-scene-occupancy.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE } from "./planet.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import type { Tile } from "./world.ts";

const layers=["terrain","structures","detail","closeDetail","nature","streetTrees"] as const;
export type SolidPrefix = Readonly<{vertices:number;indices:number}>;
export function validSolidPrefix(prefix:SolidPrefix,vertices:number,indices:number):boolean {
  const {vertices:v,indices:i}=prefix;
  return Number.isSafeInteger(v)&&Number.isSafeInteger(i)&&v>=0&&i>=0&&
    v<=vertices&&i<=indices&&i%3===0&&(v===0)===(i===0);
}
export const DOG_SURVEY_MAX_HOMES=4;
export const DOG_SURVEY_MAX_BYTES=256*1024;
const maxInputFaces=750_000;
const samePoint=(a:DogPoint,b:DogPoint)=>a.x===b.x&&a.z===b.z;
const sameTile=(a:Tile,b:Tile)=>a.key===b.key&&a.level===b.level&&a.minX===b.minX&&a.minZ===b.minZ&&a.size===b.size;
export type DogTileSurvey=DogSceneTile&Readonly<{homes:readonly DogPoint[];bytes:number}>;

/** Selects the exact native triangles the home-centred route guard may inspect.
 * AABB only: retain the entire intersecting triangle, including planar walls.
 * Not an ownership decision, placement check or additional terrain job. */
export function packDogTileSurvey(tile:Tile,geometry:DogCollisionGeometry,wanted:readonly DogPoint[]):DogTileSurvey|null {
  if(!Array.isArray(wanted)||!wanted.length||wanted.length>DOG_SURVEY_MAX_HOMES)return null;
  const homes:DogPoint[]=[];
  for(const p of wanted){
    if(!p||![p.x,p.z].every(Number.isFinite))return null;
    if(homes.some(q=>samePoint(p,q)))return null;
    if(requiredDogSceneTiles(p).some(t=>sameTile(t,tile)))homes.push({x:p.x,z:p.z});
  }
  if(!homes.length)return null;
  const transforms=homes.map(({x,z})=>{
    const transform=new LocalRenderFrame(x,z).patchTransform(tile), radians=transform.yawDegrees*Math.PI/180;
    return {x:transform.x,z:transform.z,c:Math.cos(radians),s:Math.sin(radians)};
  });
  const limit=DOG_SUPPORT_RADIUS_M+1e-5;
  let bytes=0,inputFaces=0;
  const output:Partial<DogCollisionGeometry>={};
  function packLayer(geometry:DogCollisionLayer):DogCollisionLayer|null {
    let {positions,indices}=geometry;
    const {solidPrefix}=geometry as DogCollisionLayer & {solidPrefix?:SolidPrefix};
    if(!(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||positions.length%3||indices.length%3)return null;
    if(solidPrefix!==undefined){
      if(!validSolidPrefix(solidPrefix,positions.length/3,indices.length))return null;
      positions=positions.subarray(0,solidPrefix.vertices*3);
      indices=indices.subarray(0,solidPrefix.indices);
    }
    inputFaces+=indices.length/3;if(inputFaces>maxInputFaces)return null;
    const selected:number[]=[],vertices:number[]=[],remap=new Map<number,number>();
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,d=indices[i+2]*3;
      if(Math.max(a,b,d)+2>=positions.length)return null;
      const ax=positions[a],az=positions[a+2],bx=positions[b],bz=positions[b+2],dx=positions[d],dz=positions[d+2];
      if(![ax,az,bx,bz,dx,dz,positions[a+1],positions[b+1],positions[d+1]].every(Number.isFinite))return null;
      let overlaps=false;
      for(const {x,z,c,s} of transforms){
        const x1=(x+c*ax+s*az)*SCALE,x2=(x+c*bx+s*bz)*SCALE,x3=(x+c*dx+s*dz)*SCALE;
        if(Math.min(x1,x2,x3)>limit||Math.max(x1,x2,x3)<-limit)continue;
        const z1=(z-s*ax+c*az)*SCALE,z2=(z-s*bx+c*bz)*SCALE,z3=(z-s*dx+c*dz)*SCALE;
        if(Math.min(z1,z2,z3)<=limit&&Math.max(z1,z2,z3)>=-limit){overlaps=true;break;}
      }
      if(!overlaps)continue;
      for(const j of [a,b,d]){
        let next=remap.get(j);
        if(next===undefined){
          next=vertices.length/3;remap.set(j,next);
          vertices.push(positions[j],positions[j+1],positions[j+2]);bytes+=12;
        }
        selected.push(next);bytes+=4;
      }
      if(bytes>DOG_SURVEY_MAX_BYTES)return null;
    }
    return {positions:new Float32Array(vertices),indices:new Uint32Array(selected)};
  }
  for(const key of layers){
    const raw=geometry[key];
    if(!raw){if(key==="closeDetail"||key==="streetTrees")continue;return null;}
    const packed=packLayer(raw);
    if(!packed)return null;
    // Corner halo tiles may be entirely outside the 12 m survey pad; retain
    // explicit empty valid layers rather than withholding that tile's receipt.
    output[key]=packed;
  }
  return {tile,geometry:output as DogCollisionGeometry,homes,bytes};
}

export function dogSurveyTransfer(survey:DogTileSurvey) {
  return Object.values(survey.geometry).flatMap(g=>[g.positions.buffer,g.indices.buffer]) as Transferable[];
}

/** Completeness and exact capture centre matter. Two near homes which happen
 * to share tile IDs are NOT interchangeable. Call only with current job data. */
export function dogSurveyHalo(home:DogPoint,supplied:ReadonlyMap<string,DogTileSurvey>):readonly DogSceneTile[]|null {
  const required=requiredDogSceneTiles(home);
  if(required.length!==9)return null;
  const halo:DogSceneTile[]=[];
  for(const tile of required){
    const packed=supplied.get(tile.key);
    if(!packed?.tile||!sameTile(packed.tile,tile)||!Array.isArray(packed.homes)
      ||packed.homes.length>DOG_SURVEY_MAX_HOMES||!packed.homes.some(p=>p&&samePoint(home,p))
      ||!packed.geometry)return null;
    let bytes=0;
    for(const key of layers){
      const g=packed.geometry[key];
      if(!g&&(key==="closeDetail"||key==="streetTrees"))continue;
      if(!(g?.positions instanceof Float32Array)||!(g.indices instanceof Uint32Array))return null;
      bytes+=g.positions.byteLength+g.indices.byteLength;
    }
    if(bytes!==packed.bytes||bytes>DOG_SURVEY_MAX_BYTES)return null;
    halo.push({tile,geometry:packed.geometry,surveyHome:{x:home.x,z:home.z}});
  }
  return halo;
}
