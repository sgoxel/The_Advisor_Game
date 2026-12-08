import type {Place} from "./geography.ts";
import {caprineFlockForPasture,type CaprineFlock,type CaprineStock} from "./domestic-caprines.ts";
import {resolvedFarmPastureCandidatesFor} from "./world.ts";

type Pasture=ReturnType<typeof resolvedFarmPastureCandidatesFor>[number];
type Admit=(pasture:Pasture,stock:CaprineStock)=>CaprineFlock|null;
const MAX_CANDIDATES=8,MAX_FLOCKS=2,CACHE_LIMIT=24;
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
function digest(s:string){
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return h>>>0;
}
export type SeedCaprinePlacement=Readonly<{
  flock:CaprineFlock;
  centre:Readonly<{x:number;z:number}>;
}>;

/** Resolve initial SEED stock only from eligible farm–pasture candidates.
 * The keyed recipe is chosen once per farm, not rolled until a species fits.
 * Admission is responsible for legal terrain, lane capacity and real water.
 * This does not handle subsequent campaign ownership changes or restocking. */
export function resolveSeedCaprinePlacements(candidates:readonly Pasture[],
  admit:Admit=caprineFlockForPasture):readonly SeedCaprinePlacement[]{
  // A conflicting repeated pasture has no authority to grant stock. Even an
  // exact repeated record is rejected so ordering can't give it precedence.
  const byPasture=new Map<string,Pasture|null>();
  for(const p of candidates){
    if(!p.pastureId || !p.farmsteadId || !p.ownerId) continue;
    byPasture.set(p.pastureId,byPasture.has(p.pastureId)?null:p);
  }
  const byFarm=new Map<string,string|null>();
  for(const p of byPasture.values()){
    if(!p)continue;
    const owner=byFarm.get(p.farmsteadId);
    byFarm.set(p.farmsteadId,owner===undefined||owner===p.ownerId?p.ownerId:null);
  }
  const ordered=[...byPasture.values()].filter((p):p is Pasture=>p!==null)
    .sort((a,b)=>compare(a.farmsteadId,b.farmsteadId) ||
      digest(`${a.farmsteadId}/PASTURE/${a.pastureId}`)-digest(`${b.farmsteadId}/PASTURE/${b.pastureId}`) ||
      compare(a.pastureId,b.pastureId));
  const stocked=new Set<string>(),resolved:SeedCaprinePlacement[]=[];
  for(const p of ordered.slice(0,MAX_CANDIDATES)){
    if(stocked.has(p.farmsteadId)||byFarm.get(p.farmsteadId)!==p.ownerId) continue;
    const key=`${p.farmsteadId}/INITIAL-CAPRINE-STOCK`;
    const stock:CaprineStock={species:digest(key+"/SPECIES")%2?"goat":"sheep",count:3+digest(key+"/COUNT")%3,
      farmsteadId:p.farmsteadId,pastureId:p.pastureId,ownerId:p.ownerId};
    const flock=admit(p,stock);
    if(!flock)continue;
    resolved.push(Object.freeze({flock,centre:Object.freeze({...p.centre})}));
    stocked.add(p.farmsteadId);
    if(resolved.length===MAX_FLOCKS)break;
  }
  return Object.freeze(resolved);
}

const seededCache=new Map<string,readonly SeedCaprinePlacement[]>();

/** A read of initial foundation state. Null/empty is authoritative; a renderer
 * cannot provide water, stock, time or alternate terrain to this lookup. */
export function seededCaprinePlacementsFor(place:Place):readonly SeedCaprinePlacement[]{
  if(place.kind!=="village")return [];
  const value=seededCache.get(place.code)??resolveSeedCaprinePlacements(resolvedFarmPastureCandidatesFor(place));
  seededCache.delete(place.code);
  seededCache.set(place.code,value);
  while(seededCache.size>CACHE_LIMIT)seededCache.delete(seededCache.keys().next().value!);
  return value;
}
