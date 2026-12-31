/** A generated macro road network is a disposable, immutable SEED foundation.
 * The shipped network remains the first choice. Cached alternate-seed data
 * must match the live fingerprint and generator version before use. */
import {createImmutableSeedFoundation} from "./immutable-seed-foundation.ts";
import type {createMacroRoadNetwork,RoadNode,MacroRoadEdge} from "./macro-road-network.ts";

export type MacroRoadFoundationNetwork=ReturnType<typeof createMacroRoadNetwork>;
export type MacroRoadFoundation={seed:string;fingerprint:string;network:MacroRoadFoundationNetwork};
const finite=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
const nodeValid=(n:RoadNode,seed:string)=>n&&typeof n.id==="string"&&typeof n.code==="string"&&n.code.startsWith(seed+"/")&&
  (n.kind==="city"||n.kind==="village"||n.kind==="junction")&&finite(n.x)&&finite(n.z)&&finite(n.continent)&&finite(n.country)&&
  finite(n.canonicalPosition?.lon)&&finite(n.canonicalPosition?.lat)&&finite(n.canonicalPosition?.elevation);
export function validateMacroRoadFoundation(value:MacroRoadFoundation,seed:string):boolean{
  if(!value||value.seed!==seed||!/^[0-9a-f]{16}$/.test(value.fingerprint)||!value.network)return false;
  const {edges,connections,junctions,telemetry}=value.network;
  if(!Array.isArray(edges)||!edges.length||edges.length>20_000||!Array.isArray(connections)||connections.length>20_000||
     !Array.isArray(junctions)||junctions.length>20_000||!telemetry||typeof telemetry.version!=="string"||
     telemetry.physicalEdges!==edges.length||telemetry.connections!==connections.length||telemetry.junctions!==junctions.length)return false;
  if(!junctions.every(n=>nodeValid(n,seed)&&n.kind==="junction")||new Set(junctions.map(n=>n.id)).size!==junctions.length)return false;
  const byId=new Map<string,MacroRoadEdge>();let points=0;
  for(const e of edges){
    if(!e||typeof e.id!=="string"||byId.has(e.id)||!nodeValid(e.from,seed)||!nodeValid(e.to,seed)||
      (e.kind!=="link"&&e.kind!=="trunk")||typeof e.fallback!=="boolean"||!Array.isArray(e.points)||e.points.length<2||
      (points+=e.points.length)>1_000_000||!e.points.every(p=>finite(p?.x)&&finite(p?.z)&&finite(p?.position?.lon)&&finite(p?.position?.lat)))return false;
    byId.set(e.id,e);
  }
  // Every connection is an ordered chain of the very same physical edges.
  for(const c of connections){
    if(!c||typeof c.from!=="string"||typeof c.to!=="string"||!Array.isArray(c.legs)||!c.legs.length)return false;
    let at=c.from;
    for(const leg of c.legs){const e=byId.get(leg?.edgeId);if(!e||typeof leg.reverse!=="boolean")return false;
      const start=leg.reverse?e.to.id:e.from.id,end=leg.reverse?e.from.id:e.to.id;if(start!==at)return false;at=end;}
    if(at!==c.to)return false;
  }
  return true;
}
const slot=createImmutableSeedFoundation("macro-road-network","macro-road-foundation-v1",validateMacroRoadFoundation);
export const macroRoadFoundationKey=slot.key;
export const hydrateMacroRoadFoundation=slot.hydrate;
export const persistMacroRoadFoundation=slot.persist;
export function takeHydratedMacroRoadFoundation(seed:string,fingerprint:string,generatorVersion:string):MacroRoadFoundationNetwork|undefined{
 const value=slot.take(seed,fingerprint);
 return value?.network.telemetry.version===generatorVersion?value.network:undefined;
}
export function queueMacroRoadFoundationSave(seed:string,fingerprint:string,network:MacroRoadFoundationNetwork):void{
 slot.queue({seed,fingerprint,network});
}
