/** Lazy realm-local cache for immutable, completed full renderer registries.
 * A replacement snapshot has a new identity and gets its own proof/index.
 * Refused builds are remembered too; never retry the global construction per
 * tile. The caller MUST use its exact legacy iterator on null (including an
 * unsupported query); an empty array is a valid indexed result.
 */
import {createRendererRoadFragmentIndex,type FragmentSource} from "./renderer-road-fragment-index.ts";

export function createRendererRoadFragmentLookup<T extends FragmentSource>() {
 const indexes=new WeakMap<readonly T[],ReturnType<typeof createRendererRoadFragmentIndex<T>>>();
 let builds=0,cacheHits=0,indexedQueries=0,fallbacks=0,candidates=0,referenceTests=0,nodesRead=0;
 const refusalReasons:Record<string,number>={};
 function refuse(reason:string){fallbacks++;refusalReasons[reason]=(refusalReasons[reason]??0)+1;return null;}
 function lookup(registry:readonly T[],x:number,z:number,size:number):readonly T[]|null {
  if(!Object.isFrozen(registry))return refuse("unsealed-registry");
  let index=indexes.get(registry);
  if(!index){builds++;index=createRendererRoadFragmentIndex(registry);indexes.set(registry,index);}
  else cacheHits++;
  if(!index.ok)return refuse(index.reason);
  const result=index.queryDetailed(x,z,size);
  if(!result.ok)return refuse(result.reason);
  indexedQueries++;candidates+=result.candidates;referenceTests+=result.referenceTests;nodesRead+=result.nodesRead;
  return result.fragments;
 }
 return {lookup,stats:()=>({builds,cacheHits,indexedQueries,fallbacks,candidates,referenceTests,nodesRead,refusalReasons:{...refusalReasons}})};
}
