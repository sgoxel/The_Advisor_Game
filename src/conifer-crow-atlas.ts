import {crowAtlasProof as proof} from "./conifer-crow-atlas.generated.ts";
import {WORLD_SEED, WORLD_FOUNDATION_VERSION} from "./config.ts";
import {lonLatToSource} from "./planet.ts";
import {forestCoverForTile} from "./forest-cover.ts";
import {climateSampleAt} from "./climate.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,wildlifeLegOutsideIntercityRoad,tileForPosition} from "./world-core.ts";
import type {CrowAirRoute} from "./conifer-crow-activity.ts";
declare const __CROW_NATIVE_INPUTS_AGREE__: boolean;

export function resolveConiferCrowAtlas(seed:string,inputs=(typeof __CROW_NATIVE_INPUTS_AGREE__!=="undefined"&&__CROW_NATIVE_INPUTS_AGREE__)) {
 if(!inputs||seed!==WORLD_SEED||seed!==proof.seed||WORLD_FOUNDATION_VERSION!==proof.foundation)return null;
 const routes:CrowAirRoute[]=[];
 for(const r of proof.rows){
  const t=lonLatToSource(r.tree.lon,r.tree.lat), key=tileForPosition(t.x,t.z),
    tree=forestCoverForTile(key).patches.find(x=>x.code===r.id);
  if(!tree||tree.family!=="conifer-boreal"||tree.heightM!==r.heightM||tree.radiusM!==r.radiusM||tree.y!==r.tree.elevation||
      Math.hypot(tree.x-t.x,tree.z-t.z)>0.000001)return null;
  const pads=[r.launch,r.landing];
  for(const p of pads){
   const q=lonLatToSource(p.lon,p.lat),s=finalSurfaceAt(q.x,q.z), owner=tileForPosition(q.x,q.z).key;
   if(!(r.ownerKeys as readonly string[]).includes(owner)||!Object.hasOwn(proof.receiptHash,owner)||
     !s.walkable||s.water.kind!=="none"||s.reservedUse!==null||
     Math.abs(s.groundHeight-p.elevation)>.001||
     Math.atan(finalSurfaceLocalSlopeAt(q.x,q.z))*180/Math.PI>35||
     climateSampleAt(p,s.groundHeight).terrainClass!=="conifer-forest")return null;
  }
  const [a,b]=pads.map(p=>lonLatToSource(p.lon,p.lat));
  if(!wildlifeLegOutsideIntercityRoad(a,b,1.0))return null;
  routes.push(Object.freeze({id:r.id,launch:Object.freeze({...r.launch}),landing:Object.freeze({...r.landing}),
    takeoffAir:Object.freeze({...r.takeoffAir}),landingAir:Object.freeze({...r.landingAir})}));
 }
 const center=lonLatToSource(proof.center.lon,proof.center.lat);
 return routes.length===4?Object.freeze({routes:Object.freeze(routes),center}):null;
}
