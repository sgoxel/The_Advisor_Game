import {planForestFungalBiome,FUNGAL_BUDGET,FUNGAL_MODEL_DIMENSIONS,selectFungalLights,type FungalProp,type FungalLight} from "./fungal-biome.ts";
import {fungalArtForSpecies} from "./fungal-prop-art.ts";
import {forestCoverForTile} from "./forest-cover.ts";
import {forestTextureAt} from "./forest-texture.ts";
import {nativeForestDressingHalo} from "./forest-dressing-halo.ts";
import {type ForestDressingNativeSource} from "./forest-dressing-native.ts";
import type {ForestDressingReceipt} from "./forest-themed-dressing.ts";
import {vegetationForTile} from "./vegetation.ts";
import {billboardGuardRadius} from "./ground-billboard-data.ts";
import {makeBillboardPlacementGuard} from "./billboard-placement-guard.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import {prepareNativeSwampPigment,nativeSwampSampleAt} from "./swamp-biome.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import type {FpsTrunkReceipt} from "./fps-forest-scene.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";
type Stamp=Readonly<{key:string;serial:number}>;
type Sample=Readonly<{x:number;z:number;groundY:number}>;
type Candidate=Readonly<{prop:FungalProp;x:number;z:number;samples:readonly Sample[]}>;
export type ForestFungalCandidate=Readonly<{seed:string;owner:string;owners:readonly Stamp[];props:readonly Candidate[];lights:readonly FungalLight[]}>;
export type ForestFungalWorldLight=FungalLight&Readonly<{propId:string}>;
export type ForestFungalWorld=Readonly<{props:readonly ThemedWorldProp[];lights:readonly ForestFungalWorldLight[]}>;
const EMPTY:ForestFungalWorld={props:[],lights:[]};
/** One worker-only native forest request. Preserve every prior stock prop,
 * including marsh alternate footprint. No separate shrub/crown generation. */
export function prepareForestFungal(tile:Tile,source:ForestDressingNativeSource,stock:readonly ForestDressingReceipt[]):ForestFungalCandidate|undefined{
 const halo=nativeForestDressingHalo(tile);if(!halo)return;
 const owners:Stamp[]=[],crowns=[],vegetation=[],blockers=[];
 const inHalo=(p:{x:number;z:number})=>{const x=tile.minX+wrapSourceX(p.x-tile.minX);return x>=halo.bounds.x0&&x<halo.bounds.x1&&p.z>=halo.bounds.z0&&p.z<halo.bounds.z1;};
 for(const t of halo.tiles){
  const serial=source.currentSerial(t);if(serial===undefined||!Number.isSafeInteger(serial)||serial<=0)return;
  const row=source.billboards(t,serial);if(!row||row.seed!==WORLD_SEED||row.serial!==serial||row.tileKey!==t.key||row.roots.length>720)return;
  owners.push({key:t.key,serial});crowns.push(...forestCoverForTile(t).patches.filter(inHalo));vegetation.push(...vegetationForTile(t).features.filter(inHalo));
  for(const p of row.roots.filter(p=>p.kind==="shrub"&&inHalo(p))){const d=billboardGuardRadius(p)*2;blockers.push({x:p.x,z:p.z,widthM:d,depthM:d});}
 }
 const guard=makeBillboardPlacementGuard(tile),wet=prepareNativeSwampPigment(tile),
 wetWoodland=!!wet&&wet.wetProbeCount>=5&&wet.meanWetness>=.25&&crowns.filter(p=>tileForPosition(p.x,p.z).key===tile.key).length>=4;
 const cache=new Map<string,ReturnType<typeof read>>();
 function read(x:number,z:number){
  const s=finalSurfaceAt(x,z);if(s.deckHeight!==null||guard.blocked(x,z,.65))return;
  return {...s,standDensity:forestTextureAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z),swampWetness:wetWoodland?nativeSwampSampleAt(x,z)?.wetness:undefined};
 }
 const sample=(x:number,z:number)=>{const k=x+"/"+z;if(!cache.has(k))cache.set(k,read(x,z));return cache.get(k);};
 const occupied=stock.map(o=>{const [w,d]=MEDIEVAL_WORLD_PROP_RECIPES[o.model].footprintM,diam=Math.hypot(w,d)+.16;return {x:o.x,z:o.z,widthM:diam,depthM:diam};});
 const plan=planForestFungalBiome({seed:WORLD_SEED,tile,crowns,vegetation,blockers,occupied,fineCover:true,halosComplete:true,wetWoodland,readSurface:sample});
 if(!plan.props.length)return;
 const props:Candidate[]=[];
 for(const p of plan.props){
  const m=sourceUnitsPerMetreAt(p.z),dim=p.kind==="climbing-vine"?FUNGAL_MODEL_DIMENSIONS.vine:FUNGAL_MODEL_DIMENSIONS.cluster,
   offset=p.attachment?dim[2]*p.scale*.5-.01:0,x=wrapSourceX(p.x+(p.attachment?.nx??0)*offset*m.x),z=p.z+(p.attachment?.nz??0)*offset*m.z;
  const points:Sample[]=[],c=Math.cos(p.yaw),s=Math.sin(p.yaw),w=dim[0]*p.scale,d=dim[2]*p.scale;
  if(p.kind==="mushroom-cluster"){
   for(const a of [-w/2,0,w/2])for(const b of [-d/2,0,d/2]){
    const X=wrapSourceX(x+(a*c+b*s)*m.x),Z=z+(-a*s+b*c)*m.z,g=sample(X,Z);
    if(g&&g.walkable&&g.water.kind==="none"&&g.traversal==="open"&&g.reservedUse===null&&g.slope<=.30&&tileForPosition(X,Z).key===tile.key)points.push({x:X,z:Z,groundY:g.groundHeight});
   }
   if(points.length!==9||Math.max(...points.map(p=>p.groundY))-Math.min(...points.map(p=>p.groundY))>.06)continue;
  }else{
   const trunk=crowns.find(c=>c.code===p.attachment?.supportId);if(!trunk||tileForPosition(trunk.x,trunk.z).key!==tile.key)continue;
   points.push({x:trunk.x,z:trunk.z,groundY:trunk.y});
  }
  props.push({prop:p,x,z,samples:points});
 }
 if(!props.length||halo.tiles.some((t,i)=>source.currentSerial(t)!==owners[i].serial))return;
 return {seed:WORLD_SEED,owner:tile.key,owners,props,lights:plan.lights.filter(l=>props.some(p=>p.prop.emissive>0&&p.prop.x===l.x&&p.prop.z===l.z))};
}
export function matchesFungalFootprint(q:Candidate){
 const p=q.prop,m=sourceUnitsPerMetreAt(p.z),size=p.kind==="climbing-vine"?FUNGAL_MODEL_DIMENSIONS.vine:FUNGAL_MODEL_DIMENSIONS.cluster;
 if(p.kind==="climbing-vine"){
  const a=p.attachment;if(!a||Math.abs(a.nx)+Math.abs(a.nz)!==1||![a.nx,a.nz].every(Number.isInteger)||p.id!==a.supportId+"/fungal-vine-v1")return false;
  const shift=size[2]*p.scale*.5-.01,s=q.samples[0];
  return q.x===wrapSourceX(p.x+a.nx*shift*m.x)&&q.z===p.z+a.nz*shift*m.z&&
   Math.abs(wrapSourceX(p.x-s.x)/m.x-a.nx*.25)<.003&&Math.abs((p.z-s.z)/m.z-a.nz*.25)<.003&&Math.abs(p.y-s.groundY-.05)<1e-6;
 }
 if(p.attachment||!p.id.endsWith("/fungal-cluster-v1")||q.x!==wrapSourceX(p.x)||q.z!==p.z)return false;
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw),w=size[0]*p.scale,d=size[2]*p.scale;let i=0;
 for(const a of [-w/2,0,w/2])for(const b of [-d/2,0,d/2]){
  const sample=q.samples[i++],x=wrapSourceX(q.x+(a*c+b*s)*m.x),z=q.z+(-a*s+b*c)*m.z;
  if(sample.x!==x||sample.z!==z||Math.abs(sample.groundY-p.y)>.14)return false;
 }
 return true;
}
export function matchesForestFungal(c:ForestFungalCandidate,tile:Tile,owners:readonly Stamp[]){
 return !!c&&c.seed===WORLD_SEED&&c.owner===tile.key&&Array.isArray(c.owners)&&c.owners.length===9&&owners.length===9&&
  c.owners.every((o,i)=>o.key===owners[i].key&&o.serial===owners[i].serial)&&Array.isArray(c.props)&&c.props.length<=6&&c.props.length>0&&
  c.props.filter(p=>p.prop.kind==="mushroom-cluster").length<=4&&c.props.filter(p=>p.prop.kind==="climbing-vine").length<=2&&
  new Set(c.props.map(p=>p.prop.id)).size===c.props.length&&c.props.every(q=>q.prop.owner===tile.key&&q.prop.domain==="forest"&&
   [q.x,q.z,q.prop.x,q.prop.y,q.prop.z,q.prop.yaw,q.prop.scale,q.prop.heightScale].every(Number.isFinite)&&
   q.prop.scale>=.86&&q.prop.scale<=1.24&&q.prop.heightScale>=1&&q.prop.heightScale<=1.6&&
   tileForPosition(q.x,q.z).key===tile.key&&!!fungalArtForSpecies(q.prop.kind,q.prop.species)&&
   Array.isArray(q.samples)&&q.samples.length===(q.prop.kind==="climbing-vine"?1:9)&&q.samples.every((s:Sample)=>[s.x,s.z,s.groundY].every(Number.isFinite)&&tileForPosition(s.x,s.z).key===tile.key)&&matchesFungalFootprint(q))&&
  Array.isArray(c.lights)&&c.lights.length<=1&&c.lights.every(l=>l.owner===tile.key&&l.domain==="forest"&&l.id===tile.key+"/fungal-light-v1"&&l.castShadows===false&&l.rangeM===FUNGAL_BUDGET.lightRangeM&&l.intensity===FUNGAL_BUDGET.lightIntensity&&c.props.some(p=>p.prop.kind==="mushroom-cluster"&&p.prop.emissive>0&&p.prop.x===l.x&&p.prop.z===l.z));
}
type Ground=Readonly<{heightM:number;slope:number;walkable:boolean}>;
/** One current indexed terrain and one currently submitted true close trunk
 * receipt. A crossed mid/proxy trunk is never a vine attachment. */
export function certifyForestFungal(c:ForestFungalCandidate,tile:Tile,owners:readonly Stamp[],ground:(x:number,z:number)=>Ground|undefined,
 trunk:(id:string)=>FpsTrunkReceipt|undefined):ForestFungalWorld{
 if(!matchesForestFungal(c,tile,owners))return EMPTY;
 const props:ThemedWorldProp[]=[],lights:ForestFungalWorldLight[]=[];
 for(const q of c.props){
  const p=q.prop,art=fungalArtForSpecies(p.kind,p.species);if(!art)continue;
  const samples=q.samples.map(s=>ground(s.x,s.z));
  if(samples.some((g,i)=>!g||!g.walkable||!Number.isFinite(g.heightM)||!Number.isFinite(g.slope)||g.slope>.30||Math.abs(g.heightM-q.samples[i].groundY)>.05))continue;
  const dim=p.kind==="climbing-vine"?FUNGAL_MODEL_DIMENSIONS.vine:FUNGAL_MODEL_DIMENSIONS.cluster,
   height=dim[1]*p.scale*p.heightScale;let base=Math.min(...samples.map(g=>g!.heightM));
  if(p.kind==="climbing-vine"){
   const a=p.attachment,t=a&&trunk(a.supportId);if(!a||!t||t.halfWidthM!==.24||Math.abs(t.x-q.samples[0].x)>1e-6||Math.abs(t.z-q.samples[0].z)>1e-6||
      Math.abs(t.y-q.samples[0].groundY)>.01||height+.05>t.topM)continue;
   const m=sourceUnitsPerMetreAt(t.z),dx=wrapSourceX(q.x-t.x)/m.x,dz=(q.z-t.z)/m.z,normalDistance=dx*a.nx+dz*a.nz;
   if(Math.abs(normalDistance-(t.halfWidthM+dim[2]*p.scale*.5))>.003||Math.abs(dx*a.nz-dz*a.nx)>.003||
     dim[0]*p.scale>t.halfWidthM*2)continue;
   base=t.y+.05;
  }else if(Math.max(...samples.map(g=>g!.heightM))-base>.06)continue;
  props.push({id:p.id,art,x:q.x,z:q.z,y:base+height*.5,yaw:p.yaw,scale:p.scale,heightScale:p.heightScale});
  const l=c.lights.find(l=>l.owner===p.owner&&l.x===p.x&&l.z===p.z&&p.emissive>0&&p.kind==="mushroom-cluster");
  if(l&&l.domain==="forest")lights.push({...l,x:q.x,z:q.z,y:base+.55,propId:p.id});
 }
 return {props,lights};
}
export function activeForestFungalLights(lights:readonly ForestFungalWorldLight[],active:ReadonlySet<string>,distanceM:(p:ForestFungalWorldLight)=>number){
 return selectFungalLights(lights.filter(l=>active.has(l.propId)),"forest",FUNGAL_BUDGET.activeLights,l=>distanceM(l as ForestFungalWorldLight)) as readonly ForestFungalWorldLight[];
}
