import type {Place} from "./geography.ts";
import {caprineFlockForPasture,type CaprineFlock,type CaprineStock} from "./domestic-caprines.ts";
import {livestockWaterDistance,type LivestockWaterAccess} from "./livestock-water-access.ts";
import type {CanonicalPosition} from "./planet.ts";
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

type SeedStockCandidate=Readonly<{pasture:Pasture;stock:CaprineStock}>;
type CaprineSupply=(species:CaprineStock["species"],origin:CanonicalPosition)=>LivestockWaterAccess|null;

function seedStockCandidates(candidates:readonly Pasture[]):readonly SeedStockCandidate[]{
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
  return Object.freeze(ordered.slice(0,MAX_CANDIDATES).flatMap(p=>{
    if(byFarm.get(p.farmsteadId)!==p.ownerId)return [];
    const key=`${p.farmsteadId}/INITIAL-CAPRINE-STOCK`;
    const stock:CaprineStock=Object.freeze({species:digest(key+"/SPECIES")%2?"goat":"sheep",count:3+digest(key+"/COUNT")%3,
      farmsteadId:p.farmsteadId,pastureId:p.pastureId,ownerId:p.ownerId});
    const pasture=Object.freeze({...p,centre:Object.freeze({...p.centre}),well:p.well?Object.freeze({...p.well}):null});
    return [Object.freeze({pasture,stock})];
  }));
}

function admitStock(candidates:readonly SeedStockCandidate[],admit:Admit):readonly SeedCaprinePlacement[]{
  const stocked=new Set<string>(),resolved:SeedCaprinePlacement[]=[];
  for(const {pasture,stock} of candidates){
    if(stocked.has(stock.farmsteadId))continue;
    const flock=admit(pasture,stock);
    if(!flock)continue;
    resolved.push(Object.freeze({flock,centre:pasture.centre}));
    stocked.add(stock.farmsteadId);
    if(resolved.length===MAX_FLOCKS)break;
  }
  return Object.freeze(resolved);
}

/** Initial stock is keyed by farm; the current policy decides admission. */
export function resolveSeedCaprinePlacements(candidates:readonly Pasture[],admit:Admit=caprineFlockForPasture){
  return admitStock(seedStockCandidates(candidates),admit);
}

const seededCache=new Map<string,readonly SeedStockCandidate[]>();
const NO_ADMISSIONS:readonly SeedCaprinePlacement[]=Object.freeze([]);

/** Call from Simulation with its current water service and route authority.
 * Only immutable SEED candidates are cached; never retain an accepted or
 * rejected admission after opening or closing a well. This is initial
 * eligibility, not a lifecycle or removal policy for existing campaign herds. */
export function seededCaprinePlacementsFor(place:Place,supply?:CaprineSupply):readonly SeedCaprinePlacement[]{
  if(place.kind!=="village"||!supply)return NO_ADMISSIONS;
  const candidates=seededCache.get(place.code)??seedStockCandidates(resolvedFarmPastureCandidatesFor(place));
  seededCache.delete(place.code);
  seededCache.set(place.code,candidates);
  while(seededCache.size>CACHE_LIMIT)seededCache.delete(seededCache.keys().next().value!);
  return admitStock(candidates,(pasture,stock)=>caprineFlockForPasture(pasture,stock,undefined,
    origin=>livestockWaterDistance(origin,supply(stock.species,origin))));
}
