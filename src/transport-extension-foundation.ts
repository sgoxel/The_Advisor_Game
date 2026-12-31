/** Only the existing immutable ExtensionBuild is cached. The final
 * network, bridge authority and live route legality are recomputed normally. */
import {createImmutableSeedFoundation} from "./immutable-seed-foundation.ts";
import type {ExtensionBuild} from "./transport-network.ts";
export type TransportExtensionFoundation={seed:string;fingerprint:string;extensions:ExtensionBuild};
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const point=(p:{x:number;z:number;position:{lon:number;lat:number}})=>!!p&&finite(p.x)&&finite(p.z)&&finite(p.position?.lon)&&finite(p.position?.lat);
const canonical=(p:{lon:number;lat:number;elevation:number})=>!!p&&finite(p.lon)&&finite(p.lat)&&finite(p.elevation);
const code=(v:unknown,seed:string)=>typeof v==="string"&&v.startsWith(seed+"/");
export function validateTransportExtensionFoundation(v:TransportExtensionFoundation,seed:string):boolean{
 if(!v||v.seed!==seed||typeof v.fingerprint!=="string"||!(/^[0-9a-f]{16}\|/.test(v.fingerprint))||!v.fingerprint.endsWith("/TRANSPORT")||!v.fingerprint.includes("|"+seed+"/")||!v.extensions)return false;
 const {roads,borderCrossings,harbors,harborNodes,ferries}=v.extensions;
 if(![roads,borderCrossings,harbors,harborNodes,ferries].every(a=>Array.isArray(a)&&a.length<=10_000))return false;
 const roadByCode=new Map<string,ExtensionBuild["roads"][number]>(),roadIds=new Set<string>();let points=0;
 for(const r of roads){
  if(!r||!code(r.code,seed)||!code(r.networkId,seed)||roadByCode.has(r.code)||roadIds.has(r.networkId)||
    typeof r.from!=="string"||typeof r.to!=="string"||r.from===r.to||
    !["trunk","link","detour"].includes(r.networkKind)||typeof r.coarseFallback!=="boolean"||r.walkSurface!=="good-road"||
    ![r.fromX,r.toX,r.fromZ,r.toZ,r.minX,r.maxX,r.minZ,r.maxZ,r.z,r.presentationLengthSourceUnits,r.surfaceLengthM,r.walkSpeedMps,r.fantasyWalkSeconds,r.realWalkSeconds].every(finite)||
    !canonical(r.fromPosition)||!canonical(r.toPosition)||r.minX>r.maxX||r.minZ>r.maxZ||r.surfaceLengthM<=0||r.walkSpeedMps<=0||r.fantasyWalkSeconds<0||r.realWalkSeconds<0||
    !Array.isArray(r.centerline)||r.centerline.length<2||(points+=r.centerline.length)>1_000_000||!r.centerline.every(point))return false;
  roadByCode.set(r.code,r);roadIds.add(r.networkId);
 }
 const unique=(rows:readonly {code:string}[])=>new Set(rows.map(row=>row?.code)).size===rows.length;
 if(![borderCrossings,harbors,harborNodes,ferries].every(unique))return false;
 for(const x of borderCrossings)if(!x||!code(x.code,seed)||!roadByCode.has(x.roadCode)||!point(x)||!Array.isArray(x.countries)||x.countries.length!==2||x.countries[0]===x.countries[1]||!x.countries.every(c=>code(c,seed)))return false;
 if(harbors.length!==harborNodes.length)return false;
 for(const n of harborNodes)if(!n||n.kind!=="harbor"||!code(n.code,seed)||!code(n.sourceId,seed)||!code(n.countryCode,seed)||!finite(n.continent)||!point(n)||!finite(n.position.elevation))return false;
 if(harbors.some(h=>!h)||new Set(harborNodes.map(n=>n.sourceId)).size!==harborNodes.length||new Set(harbors.map(h=>h.nodeCode)).size!==harbors.length)return false;
 const nodes=new Map(harborNodes.map(n=>[n.code,n])),byHarbor=new Map(harbors.map(h=>[h.code,h]));
 for(const h of harbors){
  const n=nodes.get(h?.nodeCode),r=roadByCode.get(h?.roadCode);
  if(!h||!code(h.code,seed)||!n||!r||h.sourceId!==n.sourceId||h.countryCode!==n.countryCode||
    h.continent!==n.continent||!point(h)||!finite(h.position.elevation)||h.x!==n.x||h.z!==n.z||
    h.position.lon!==n.position.lon||h.position.lat!==n.position.lat||h.position.elevation!==n.position.elevation||
    (r.from!==h.sourceId&&r.to!==h.sourceId))return false;
 }
 for(const e of ferries){const a=byHarbor.get(e?.fromHarborCode),b=byHarbor.get(e?.toHarborCode);
  if(!e||e.kind!=="ferry"||!code(e.code,seed)||!a||!b||a===b||e.from!==a.nodeCode||e.to!==b.nodeCode||!finite(e.distanceM)||e.distanceM<=0)return false;}
 return true;
}
const slot=createImmutableSeedFoundation("transport-extensions","transport-extension-foundation-v1",validateTransportExtensionFoundation);
export const transportExtensionFoundationKey=slot.key;
export const hydrateTransportExtensionFoundation=slot.hydrate;
export const persistTransportExtensionFoundation=slot.persist;
export function takeHydratedTransportExtensions(seed:string,fingerprint:string):ExtensionBuild|undefined{return slot.take(seed,fingerprint)?.extensions;}
export function queueTransportExtensionFoundationSave(seed:string,fingerprint:string,extensions:ExtensionBuild):void{slot.queue({seed,fingerprint,extensions});}
