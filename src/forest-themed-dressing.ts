import type {FinalSurface} from "./final-surface.ts";
import type {ForestCover} from "./forest-cover.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES, type MedievalWorldPropKind} from "./medieval-world-prop-recipes.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {SOURCE_PRESENTATION_POLE_DISTANCE, SOURCE_PRESENTATION_WIDTH, wrapSourceX} from "./planet.ts";
import type {VegetationFeature} from "./vegetation.ts";
import {planWorldPropOwner, type WorldPropAnchor, type WorldPropKind, type WorldPropRecipe} from "./world-prop-placement.ts";
import type {Tile} from "./world-core.ts";

type CanonicalForestTile=Pick<Tile,"key"|"level"|"minX"|"minZ"|"size">;
type Crown=Pick<ForestCover,"code"|"x"|"z"|"family">;
type VegetationOccupant=Pick<VegetationFeature,"code"|"x"|"z"|"kind"|"scale"|"family">;
type Sample=Pick<FinalSurface,
  "groundHeight"|"groundMaterial"|"material"|"water"|"walkable"|"traversal"|"reservedUse"|"vegetationDensityScale"
>&Readonly<{
  /** From finalSurfaceLocalSlopeAt, rise per horizontal metre. */
  slope:number;
  /** From forestTextureAt or the equivalent forestTextureFor tree stand. */
  standDensity:number;
}>;
type ExtraBlocker=Readonly<{x:number;z:number;widthM:number;depthM:number}>;

export const FOREST_DRESSING_BASELINE_TILE_LIMIT=3;
export const FOREST_DRESSING_TILE_LIMIT=6;
export const FOREST_DRESSING_ANCHOR_LIMIT=12;
export const FOREST_DRESSING_MIN_INPUT_HALO_M=3;
const STAND_PROBE_CORNERS=[[.25,.25],[.25,.75],[.75,.25],[.75,.75]] as const;
// Four stand samples, up to one eligibility check per extra crown, and the
// original bounded set of three pose attempts × five ground contacts.
export const FOREST_DRESSING_SURFACE_CHECK_LIMIT=STAND_PROBE_CORNERS.length+FOREST_DRESSING_ANCHOR_LIMIT*(1+3*5);

/** Supply the native fine cover and native vegetation snapshots; never infer a
 * forest from a name or synthesize another plant/rock scatter. A halo includes
 * occupants in the adjacent native cells; it is an exclusion source, never a
 * spawn owner. If no complete local occupant halos are available, omit this
 * dressing for that tile. Extra blockers are for owned objects not in these
 * snapshots (including cliffs, structures and authored path lanes). */
export type ForestDressingInput=Readonly<{
  seed:string;tile:CanonicalForestTile;fineCover:boolean;halosComplete:boolean;
  crowns:readonly Crown[];vegetation:readonly VegetationOccupant[];
  blockers?:readonly ExtraBlocker[];
  readSurface(x:number,z:number):Sample|undefined;
  /** Stand scaling requires the same authoritative surface used for pose tests. */
  density?:"native-stand"|"baseline";
  /** Signed metres from an existing trail's outer edge: negative means in
   * the walking lane. Undefined means no verified nearby authored trail. */
  trailEdgeDistanceM?(x:number,z:number):number|undefined;
}>;

const MODELS={
  "fallen-branch":"fallen-branch",
  "fallen-log":"rotting-stump",
  "ground-fern":"forest-fern",
  "moss-rock":"forest-cairn",
  "trail-marker":"trail-marker",
} as const satisfies Partial<Record<WorldPropKind,MedievalWorldPropKind>>;
type Kind=keyof typeof MODELS;
type Model=typeof MODELS[Kind];
type Rect=Readonly<{x0:number;z0:number;x1:number;z1:number}>;
export type ForestDressingVerge=Readonly<{
  model:"forest-cairn"|"trail-marker";variant:number;
  /** Tentative pending the renderer's current ground road representation. */
  routeTiles:readonly Readonly<{key:string;serial:number}>[];
}>;
export type ForestDressingReceipt=Readonly<{
  id:string;anchorKey:string;owner:string;theme:"forest";model:Model;variant:number;
  /** Canonical source x/z, terrain foot y in metres, and yaw in radians. */
  x:number;y:number;z:number;yaw:number;verge?:ForestDressingVerge;
  marsh?:import("./marsh-driftwood-placement.ts").MarshDriftwoodCandidate;
}>;
const NOT_FOREST_GROUND=new Set(["Road","Bridge","Settlement","Ocean","Lake","River","Riverbank","Sandy beach"]);
const EPS=1e-6, WEST=-SOURCE_PRESENTATION_WIDTH/2;
const PATH_M=.46; // Maximum per-recipe path gap, including the rare trail markers.
const NATURAL=["fallen-branch","fallen-log","ground-fern"] as const satisfies readonly Kind[];
const VERGE=["moss-rock","trail-marker"] as const satisfies readonly Kind[];
const recipes=Object.fromEntries(Object.entries(MODELS).map(([k,m])=>{
  const p=MEDIEVAL_WORLD_PROP_RECIPES[m], [width,depth]=p.footprintM;
  return [k,{width,depth,slopeMax:Math.tan(p.maxSlopeDeg*Math.PI/180),variants:p.variants} satisfies WorldPropRecipe];
})) as Readonly<Record<Kind,WorldPropRecipe>>;
const unit=(n:number)=>(n+.5)/4294967296;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;

function random(seed:string,key:string,purpose:string){
  const s=JSON.stringify([seed,key,purpose]);let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  h=Math.imul(h^h>>>16,0x7feb352d);h=Math.imul(h^h>>>15,0x846ca68b);return (h^h>>>16)>>>0;
}
const baseAdmission=(rank:number)=>rank%5<2;
const vergeAdmission=(rank:number)=>rank%7===0;
export function forestBaselineVergeAnchor(seed:string,anchorKey:string) {
  const ending="/ground-fringe-v1",crown=anchorKey.slice(0,-ending.length);
  if(!anchorKey.endsWith(ending)||!crown.startsWith(seed+"/FOREST/TREE/"))return false;
  const rank=random(seed,crown,"admission");
  return baseAdmission(rank)&&vergeAdmission(rank);
}
function pickKind(pool:readonly Kind[],ticket:number):Kind{
  const total=pool.reduce((n,k)=>n+MEDIEVAL_WORLD_PROP_RECIPES[MODELS[k]].weight,0);
  let rank=ticket%total;
  for(const k of pool){
    rank-=MEDIEVAL_WORLD_PROP_RECIPES[MODELS[k]].weight;
    if(rank<0)return k;
  }
  return pool[0];
}
function coverDistinct<T extends {code:string;x:number;z:number}>(values:readonly T[],equivalent:(a:T,b:T)=>boolean){
  const seen=new Map<string,T>();
  for(const v of values){
    if(!v.code||![v.x,v.z].every(Number.isFinite))return undefined;
    const old=seen.get(v.code);
    if(old&&(Math.abs(wrapSourceX(v.x-old.x))>1e-9||v.z!==old.z||!equivalent(old,v)))return undefined;
    if(!old)seen.set(v.code,v);
  }
  return [...seen.values()];
}
function permitsForest(p:Sample|undefined):p is Sample {
  return !!p&&p.walkable&&p.traversal==="open"&&p.reservedUse===null&&p.water.kind==="none"&&
    !NOT_FOREST_GROUND.has(p.material)&&!NOT_FOREST_GROUND.has(p.groundMaterial)&&
    Number.isFinite(p.standDensity)&&p.standDensity>=.35&&p.standDensity<=1&&
    Number.isFinite(p.vegetationDensityScale)&&p.vegetationDensityScale>=.60;
}
function woodlandQuota(stand:readonly number[]){
  const mean=stand.reduce((sum,s)=>sum+s,0)/STAND_PROBE_CORNERS.length;
  // Missing, wet, steep or protected probes count as zero. A single dark
  // pocket in a clearing cannot expand the surrounding tile's decoration.
  if(stand.filter(s=>s>=.35).length<3||mean<.48)return {limit:2,bonusMin:undefined};
  if(mean<.56)return {limit:FOREST_DRESSING_BASELINE_TILE_LIMIT,bonusMin:undefined};
  if(mean<.72)return {limit:4,bonusMin:.55};
  return {limit:FOREST_DRESSING_TILE_LIMIT,bonusMin:.64};
}

/** Pure owner adapter, called once per canonical 2-source-unit packet, not on
 * a render frame. Produce only static art receipts; terrain, route, vegetation
 * and existing geometry owners remain unchanged. */
export function planForestThemedDressing(input:ForestDressingInput):readonly ForestDressingReceipt[]{
  const {tile,seed}=input;
  if(!seed||!tile.key||!input.fineCover||!input.halosComplete||input.crowns.length>512||
     input.vegetation.length>512||(input.blockers?.length??0)>128||
     tile.level!==17||tile.size!==2||
     ![tile.minX,tile.minZ].every(Number.isFinite)||tile.minX<WEST||
     tile.minX+tile.size> -WEST||
     tile.minZ< -SOURCE_PRESENTATION_POLE_DISTANCE||tile.minZ+tile.size>SOURCE_PRESENTATION_POLE_DISTANCE)return [];
  const crowns=coverDistinct(input.crowns,(a,b)=>a.family===b.family);
  const vegetation=coverDistinct(input.vegetation,(a,b)=>a.kind===b.kind&&a.scale===b.scale&&a.family===b.family);
  if(!crowns||!vegetation||!crowns.length)return [];
  const scale=sourceUnitsPerMetreAt(tile.minZ+tile.size*.5);
  const width=tile.size/scale.x,depth=tile.size/scale.z;
  const toLocal=(x:number,z:number)=>[wrapSourceX(x-tile.minX)/scale.x,(z-tile.minZ)/scale.z] as const;
  const toCanonical=(x:number,z:number)=>[wrapSourceX(tile.minX+x*scale.x),tile.minZ+z*scale.z] as const;
  const ownerBounds={x0:0,z0:0,x1:width-EPS,z1:depth-EPS};
  if(width<=2||depth<=2)return [];

  const exclusions:Rect[]=[];
  function exclusion(x:number,z:number,w:number,d:number){
    if(![x,z,w,d].every(Number.isFinite)||w<=0||d<=0)return false;
    const [a,b]=toLocal(x,z),hx=w*.5,hz=d*.5;
    if(a+hx>0&&a-hx<width&&b+hz>0&&b-hz<depth)
      exclusions.push({x0:a-hx,z0:b-hz,x1:a+hx,z1:b+hz});
    return true;
  }
  // Trunks rather than canopy radii at foot level. Vegetation rocks use their
  // current base radius (1.25 × scale) plus a deliberately conservative toe.
  for(const crown of crowns)if(!exclusion(crown.x,crown.z,.92,.92))return [];
  for(const o of vegetation){
    // Forest-family trees are already represented by the actual canopy owner.
    if(o.kind==="tree"&&o.family)continue;
    const radius=o.kind==="rock"?1.25*o.scale+.22:.42*o.scale+.17;
    if(!Number.isFinite(o.scale)||o.scale<=0||!exclusion(o.x,o.z,radius*2,radius*2))return [];
  }
  for(const b of input.blockers??[]){
    if(b.widthM<=0||b.depthM<=0||!exclusion(b.x,b.z,b.widthM+2*PATH_M,b.depthM+2*PATH_M))return [];
  }
  if(exclusions.length>512)return [];

  const anchors:WorldPropAnchor[]=[];
  const owned=crowns
    .filter(c=>c.code.startsWith(seed+"/FOREST/TREE/"))
    .map(c=>({c,rank:random(seed,c.code,"admission")}))
    .filter(({c})=>{const [x,z]=toLocal(c.x,c.z);return x>=0&&x<width&&z>=0&&z<depth;})
    .sort((a,b)=>a.rank-b.rank||cmp(a.c.code,b.c.code));
  const base=owned.filter(({rank})=>baseAdmission(rank)).slice(0,FOREST_DRESSING_ANCHOR_LIMIT);
  const check=(x:number,z:number)=>input.readSurface(...toCanonical(x,z));
  const quota=input.density==="native-stand"&&owned.length>=4?woodlandQuota(STAND_PROBE_CORNERS.map(([a,b])=>{
    const p=check(a*width,b*depth);
    return permitsForest(p)&&Number.isFinite(p.slope)&&p.slope>=0&&p.slope<=.4?p.standDensity:0;
  })):{limit:FOREST_DRESSING_BASELINE_TILE_LIMIT,bonusMin:undefined};
  const edgeAt=(x:number,z:number)=>input.trailEdgeDistanceM?.(...toCanonical(x,z));
  function candidate({c,rank}:typeof owned[number],extra=false){
    const [cx,cz]=toLocal(c.x,c.z), angle=unit(random(seed,c.code,"bearing"))*2*Math.PI,
      offset=1.55+unit(random(seed,c.code,"offset"))*1.35;
    const x=cx+Math.cos(angle)*offset,z=cz+Math.sin(angle)*offset;
    if(x<0||x>=width||z<0||z>=depth)return;
    const edge=edgeAt(x,z);
    if(edge!==undefined&&(!Number.isFinite(edge)||edge<PATH_M))return;
    const localVerge=!extra&&edge!==undefined&&edge>=.80&&edge<=2.75&&vergeAdmission(rank);
    const natural=c.family==="warm-dry-woodland"?NATURAL.filter(k=>k!=="ground-fern"):NATURAL;
    const pick=pickKind(localVerge?VERGE:natural,random(seed,c.code,"model"));
    if(extra){
      // Additional native roots are lower priority and must occupy genuinely
      // dense terrain apart from the already authored crown slots.
      if(anchors.some(a=>Math.hypot(a.x-x,a.z-z)<1.8))return;
      const p=check(x,z);
      if(!permitsForest(p)||p.standDensity<quota.bonusMin!||!Number.isFinite(p.slope)||
         p.slope<0||p.slope>recipes[pick].slopeMax)return;
    }
    anchors.push({
      key:c.code+"/ground-fringe-v1",theme:"forest",use:"ground",x,z,heading:angle,priority:(extra?0:1)-rank/4294967296,
      allowed:[pick],alternatives:localVerge?[[0,0]]:[[0,0],[.23,0],[0,.29]],
    });
  }
  base.forEach(a=>candidate(a));
  if(quota.bonusMin!==undefined){
    // Retain the same total anchor budget; at most twelve extra root checks.
    for(const a of owned.filter(({rank})=>!baseAdmission(rank)).slice(0,FOREST_DRESSING_ANCHOR_LIMIT)){
      if(anchors.length===FOREST_DRESSING_ANCHOR_LIMIT)break;
      candidate(a,true);
    }
  }

  return planWorldPropOwner({seed,owner:tile.key,ownerBounds,anchors,exclusions,recipes,limit:quota.limit,
    ground(x,z){
      const p=check(x,z),edge=edgeAt(x,z);
      if(!permitsForest(p)||(edge!==undefined&&(!Number.isFinite(edge)||edge<PATH_M)))return undefined;
      return {y:p.groundHeight,slope:p.slope,wet:false};
    },
  }).map(p=>{
    const [x,z]=toCanonical(p.x,p.z);
    return {id:p.id,anchorKey:p.anchorKey,owner:tile.key,theme:"forest",model:MODELS[p.kind as Kind],
      variant:p.variant,x,y:p.y,z,yaw:p.yaw};
  });
}
