import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "./config.ts";
import {greatCircleDistance,lonLatToSource,type LonLat} from "./planet.ts";
import {seededRabbitWarrenAt,rabbitSiteAt} from "./world-rabbit-warrens.ts";
import {deriveRabbitForageCandidate} from "./rabbit-forage-pilot-route.ts";
import {wildlifeLegOutsideIntercityRoad} from "./world-core.ts";
import {nativeLandCorridor,requiredNativeLandTiles,type NativeCorridorTile} from "./native-land-corridor.ts";
import {parseGlb} from "./asset-meshes.ts";
import {RABBIT_HERO_VISUAL_POSES,rabbitVisualMesh} from "./rabbit-idle-visual.ts";
import {RABBIT_POSES} from "./rabbit-pose.ts";
import {rabbitStateOnCertifiedRoute} from "./rabbit-forage-state.ts";

const RADIUS=.65,HEIGHT=.819,MAX_GRADE=Math.tan(22*Math.PI/180),MAX_SPACING=.5201;
let envelope:Promise<{r:number;h:number;minY:number}>|undefined;
function bodyEnvelope(){
 return envelope??=Promise.all([
   fetch(new URL("./models/rabbit_hero.glb",import.meta.url)),
   fetch(new URL("./models/rabbit_close.glb",import.meta.url))
 ]).then(async responses=>{
   const meshes=await Promise.all(responses.map(async response=>{
     if(!response.ok)throw new Error("Rabbit body asset unavailable");
     return parseGlb(await response.arrayBuffer());
   }));
   let r=0,h=0,minY=Infinity;
   for(const [i,mesh] of meshes.entries())for(const pose of i===0?RABBIT_HERO_VISUAL_POSES:RABBIT_POSES){
     const p=rabbitVisualMesh(mesh,pose).positions;
     for(let j=0;j<p.length;j+=3){r=Math.max(r,Math.hypot(p[j],p[j+2]));h=Math.max(h,p[j+1]);minY=Math.min(minY,p[j+1]);}
   }
   return {r,h,minY};
 }).catch(error=>{envelope=undefined;throw error});
}

/** One seeded proposal per local warren, in canonical roster order. Not a live route. */
export function planRabbitResidency(locator:LonLat){
 if(![locator.lon,locator.lat].every(Number.isFinite)||Math.abs(locator.lat)>Math.PI/2)return null;
 const warren=seededRabbitWarrenAt(locator);if(!warren)return null;
 for(const rabbit of warren.rabbits){
   const route=deriveRabbitForageCandidate(rabbit,warren.territory,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,RADIUS));
   if(!route)continue;
   const siblings=warren.rabbits.filter(r=>r.code!==rabbit.code);
   const siblingGap=Math.min(...route.knots.flatMap(p=>siblings.map(r=>greatCircleDistance(p,r.position))))-.1251;
   if(siblingGap<2*RADIUS)continue;
   const lane=route.knots.map(p=>({...lonLatToSource(p.lon,p.lat),elevation:p.elevation}));
   const required=requiredNativeLandTiles([lane]);if(!required)continue;
   return {seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,warren,rabbit,route,lane,required};
 }
 return null;
}

/** Re-resolve the owner from SEED; neither caller nor proposed route can grant authority.
 * This proof consumes real emitted tiles and loaded body assets, not viewport/LOD claims.
 * Run under existing local native worker lease; never call from a render callback. */
export async function registerNativeRabbitResidency(locator:LonLat,ownerCode:string,tiles:readonly NativeCorridorTile[]){
 const plan=planRabbitResidency(locator);
 if(!plan||plan.rabbit.code!==ownerCode)return {status:"invalid-site" as const};
 const body=await bodyEnvelope();
 if(!Number.isFinite(body.r)||!Number.isFinite(body.h)||!Number.isFinite(body.minY)||body.r>RADIUS||body.h>HEIGHT||body.minY<-.001)return {status:"invalid-body" as const};
 const profile={radiusM:RADIUS,bodyRadiusM:body.r,bodyHeightM:HEIGHT,maxGrade:MAX_GRADE,maxSpacingM:MAX_SPACING};
 const survey=nativeLandCorridor(plan.lane[0],[plan.lane],tiles,profile);
 if(!survey)return {status:"incomplete-native" as const};
 const probes=plan.lane.flatMap((p,i)=>i===0?[p]:[{x:(p.x+plan.lane[i-1].x)/2,z:(p.z+plan.lane[i-1].z)/2,elevation:(p.elevation+plan.lane[i-1].elevation)/2},p]);
 const maxFloorDelta=Math.max(...probes.map(p=>survey.floorDelta(p)));
 if(maxFloorDelta>.01)return {status:"floor-mismatch" as const,maxFloorDelta};
 for(let i=1;i<plan.lane.length;i++){
   const from=plan.lane[i-1],to=plan.lane[i];
   if(!survey.certifies(from,to,RADIUS)||!survey.certifies(to,from,RADIUS))return {status:"blocked" as const};
 }
 const certificate=Object.freeze({seed:plan.seed,foundation:plan.foundation,code:plan.rabbit.code,route:plan.route});
 return {status:"registered" as const,certificate,rabbit:plan.rabbit,territory:plan.warren.territory,
   at:(tick:number)=>rabbitStateOnCertifiedRoute(plan.rabbit,tick,plan.route),
   evidence:{...survey.checked,maxFloorDelta,centerHeightProbes:probes.length,tileCount:survey.tileCount,renderOnlySkirtTriangles:survey.renderOnlySkirtTriangles,body}};
}
