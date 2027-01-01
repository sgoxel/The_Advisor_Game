import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "./config.ts";
import {canonicalCell,greatCircleDistance,type LonLat} from "./planet.ts";
import {RABBIT_TERRITORY_LEVEL,type RabbitWarren,type Rabbit} from "./rabbit-warren.ts";
import type {RabbitForageCertificate} from "./rabbit-forage-state.ts";
import type {RabbitAuthorityJob,RabbitAuthorityResult} from "./rabbit-native-authority-job.ts";
import {validRabbitCertificate,freezeRabbitCertificate} from "./rabbit-certificate-validation.ts";
import type {NativeCertificateStore} from "./living-native-certificate-store.ts";
import type {createNativeEvidenceCache} from "./wolf-native-evidence-cache.ts";

type SharedCache=Pick<ReturnType<typeof createNativeEvidenceCache>,"request"|"release"|"read"|"status">;
type Candidate={warren:RabbitWarren;locator:LonLat;owner?:string;key?:string;issued?:number;phase:"hydrate"|"nominate"|"geometry"|"certify"};
const CACHE_LIMIT=48,REQUEST_RADIUS=90+7.5;
const anchorEqual=(a:Rabbit["position"],b:Rabbit["position"])=>greatCircleDistance(a,b)<=1e-7&&Math.abs(a.elevation-b.elevation)<=1e-7;

/** Bounded point-in-time certificate queue; called only by the campaign's
 * already-existing single native worker scheduler. No independent timer. */
export function createLocalRabbitCertificateQueue(cache:SharedCache,store?:NativeCertificateStore<RabbitForageCertificate,RabbitWarren>){
 const completed=new Map<string,RabbitForageCertificate|null>();
 let current:Candidate|undefined,focus:LonLat|null=null,version=0;
 const stats={requests:0,nomination:0,certification:0,reused:0,rejected:0,durableMisses:0,durableSaved:0,durableWriteFailed:0};
 function remember(id:string,cert:RabbitForageCertificate|null){
   completed.delete(id);completed.set(id,cert);
   while(completed.size>CACHE_LIMIT)completed.delete(completed.keys().next().value!);
 }
 function finish(cert:RabbitForageCertificate|null){if(!current)return;remember(current.warren.territory,cert);if(!cert)stats.rejected++;current=undefined;version++;}
 function lookup(rabbit:Rabbit){
   const delimiter="/WILD/rabbits/HERD/0/",i=rabbit.code.lastIndexOf(delimiter);if(i<0)return null;
   const value=completed.get(rabbit.code.slice(0,i));return value&&value.code===rabbit.code&&anchorEqual(value.route.knots[0],rabbit.position)?value.route:null;
 }
 function update(point:LonLat|null,warrens:readonly RabbitWarren[]){
   focus=point;
   if(current&&current.issued===undefined&&!relevant()){
     if(current.key)cache.release(current.key,"rabbit/"+current.warren.territory);
     current=undefined;version++;
   }
   if(!point||current)return;
   for(const warren of warrens){
     if(!warren.rabbits.some(r=>greatCircleDistance(r.position,point)<=REQUEST_RADIUS))continue;
     if(completed.has(warren.territory))continue;
     const locator=warren.rabbits[0]?.position;if(!locator)continue;
     if(canonicalCell(locator.lon,locator.lat,RABBIT_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id!==warren.territory)continue;
     const candidate:Candidate={warren,locator,phase:store?"hydrate":"nominate"};
     current=candidate;stats.requests++;
     if(store)void hydrate(candidate,store);
     break;
   }
 }
 async function hydrate(candidate:Candidate,durable:NativeCertificateStore<RabbitForageCertificate,RabbitWarren>){
   let timer:ReturnType<typeof setTimeout>|undefined;
   let cert:RabbitForageCertificate|undefined;
   try{const timeout=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),250);});
     cert=await Promise.race([durable.load(candidate.warren),timeout]);
   }catch{/* unavailable storage remains a miss */}
   finally{if(timer!==undefined)clearTimeout(timer);}
   if(current!==candidate)return;
   if(!relevant()){current=undefined;version++;return;}
   if(validRabbitCertificate(cert,candidate.warren)){stats.reused++;finish(freezeRabbitCertificate(cert));return;}
   stats.durableMisses++;candidate.phase="nominate";version++;
 }
 function hydrating(rabbit:Rabbit){return current?.phase==="hydrate"&&current.warren.rabbits.some(r=>r.code===rabbit.code);}
 function relevant(){return !!(current&&focus&&current.warren.rabbits.some(r=>greatCircleDistance(r.position,focus!)<=REQUEST_RADIUS));}
 function pending(){if(!current||current.issued!==undefined)return false;
   if(!relevant()){
     if(current.key)cache.release(current.key,"rabbit/"+current.warren.territory);
     current=undefined;version++;return false;
   }
   if(current.phase==="nominate")return true;
   if(current.phase==="geometry"&&current.key){const state=cache.status(current.key);if(state==="failed"){finish(null);return false;}if(state==="missing"){current=undefined;version++;return false;}return state==="ready";}
   return false;
 }
 function take(ticket:number):RabbitAuthorityJob|null{
   if(!pending()||!current)return null;
   if(current.phase==="nominate"){
     current.issued=ticket;stats.nomination++;return {kind:"wolf-authority",ticket,phase:"rabbit-nominate",locator:current.locator,territory:current.warren.territory};
   }
   const done=current.key?cache.read(current.key):null;
   if(done?.state!=="ready"||!current.owner)return null;
   current.phase="certify";current.issued=ticket;stats.certification++;
   return {kind:"wolf-authority",ticket,phase:"rabbit-certify",locator:current.locator,territory:current.warren.territory,ownerCode:current.owner,tiles:done.tiles};
 }
 function accept(ticket:number,result:RabbitAuthorityResult|null,seed:string|undefined){
   if(!current||current.issued!==ticket)return false;
   current.issued=undefined;
   if(seed!==WORLD_SEED||!result||result.territory!==current.warren.territory){finish(null);return false;}
   if(result.phase==="rabbit-nominate"&&current.phase==="nominate"){
     if(!relevant()){current=undefined;version++;return false;}
     if(result.status!=="candidate"||!result.required?.length||!current.warren.rabbits.some(r=>r.code===result.ownerCode)){finish(null);return false;}
     const accepted=cache.request(result.required,"rabbit/"+current.warren.territory);
     if(accepted.state==="busy"){current=undefined;version++;return false;}
     if(!("key" in accepted)||accepted.state==="failed"){finish(null);return false;}
     current.owner=result.ownerCode;current.key=accepted.key;current.phase="geometry";return true;
   }
   if(result.phase==="rabbit-certify"&&current.phase==="certify"){
     const cert=result.certificate,owner=current.warren.rabbits.find(r=>r.code===current!.owner);
     if(result.status!=="registered"||!owner||!validRabbitCertificate(cert,current.warren)||cert.code!==owner.code){finish(null);return false;}
     const sealed=freezeRabbitCertificate(cert),warren=current.warren;
     finish(sealed);
     // Only actual native success becomes a durable record; never save a
     // transport, budget, timeout or unproven negative as a valid route.
     if(store)void store.save(warren,sealed).then(ok=>{if(ok)stats.durableSaved++;else stats.durableWriteFailed++;},()=>{stats.durableWriteFailed++;});
     return true;
   }
   finish(null);return false;
 }
 return {update,pending,take,accept,lookup,hydrating,get version(){return version;},stats:()=>({...stats,cache:completed.size,active:current?.phase??null})};
}
