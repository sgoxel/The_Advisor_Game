import type {WolfAuthorityProof} from "./wolf-authority-job.ts";
import {createWolfFocusPatrol,wolfFocusArea,type WolfFocusCamera} from "./wild-wolf-focus.ts";
import {wildWolfPackAt} from "./wild-wolf-pack.ts";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "./config.ts";
import {greatCircleDistance,type LonLat} from "./planet.ts";
import {registerNativeWolfResidency} from "./world-wolf-residency.ts";
import {createWolfWorldEvidence} from "./world-wolf-evidence.ts";
import {wolfOwnerElection} from "./wolf-owner-election.ts";

type Revision=Parameters<typeof createWolfWorldEvidence>[0];
type Ingress=ReturnType<typeof createWolfWorldEvidence>;
type Resident=Extract<ReturnType<typeof registerNativeWolfResidency>,{status:"registered"}>;
type Entry={address:readonly [number,number];key:string;resident?:Pick<Resident,"territory"|"pack"|"at">;verifying?:boolean};
type Verify=(address:Entry["address"],tiles:Parameters<typeof registerNativeWolfResidency>[2])=>Promise<WolfAuthorityProof>;
const WORLD_LIMIT=3;
const DETAIL_HALF_HEIGHT_M=38, DRAW_RADIUS_M=54;
const fingerprint=(r:Revision)=>JSON.stringify([r.meshRecipe,r.assetRevision,r.worldEpoch]);

/**
 * World-side bounded prototype and read-only presentation projection.
 * Transport injection is only for protocol tests/explicit staged fixtures.
 * Normal wiring should construct createWolfRuntimeController so ownership
 * comes exclusively from production's canonical world election.
 */
export function bindWolfRuntimeController(initial:Revision,ingress:Ingress,verify?:Verify){
  let revisionKey=fingerprint(initial),issued:ReturnType<Ingress["leaseNext"]>=null;
  const registry=new Map<string,Entry>();
  const rejects=new Map<string,string>();
  const carried=new Map<string,{pack:Resident["pack"];patrol:ReturnType<typeof createWolfFocusPatrol>}>();
  let focusTick=-1,previousCamera:WolfFocusCamera|undefined;
  function stepFocus(tick:number,camera?:WolfFocusCamera){
    if(!Number.isSafeInteger(tick)||tick<0)return;
    if(tick<focusTick){carried.clear();previousCamera=undefined;}
    for(const [id,record] of carried){
      record.patrol.step(tick,wolfFocusArea(record.pack,previousCamera));
      if(!wolfFocusArea(record.pack,camera)&&record.patrol.matchesNative())carried.delete(id);
    }
    if(camera)for(const [id,entry] of registry){
      const pack=entry.resident?.pack;
      if(pack&&!carried.has(id)&&wolfFocusArea(pack,camera))
        carried.set(id,{pack,patrol:createWolfFocusPatrol(pack,tick)});
    }
    previousCamera=camera;focusTick=tick;
  }
  const addressKey=(x:number,z:number)=>`${x}/${z}`;
  function rememberRejection(id:string,reason:string){
    if(rejects.size>=WORLD_LIMIT){
      const first=rejects.keys().next();
      if(!first.done)rejects.delete(first.value);
    }
    rejects.set(id,reason);
  }
  function settle(key:string){
    const pending=[...registry].filter(([,entry])=>entry.key===key&&!entry.resident&&!entry.verifying);
    if(!pending.length)return;
    const received=ingress.read(key);
    if(!received)return;
    for(const [id,entry] of pending){
      if(received.state==="failed"){
        registry.delete(id);rememberRejection(id,received.reason);continue;
      }
      if(verify){
        entry.verifying=true;
        Promise.resolve(verify(entry.address,received.tiles)).then(reply=>{
          if(registry.get(id)!==entry)return;
          const {pack,territory}=reply;
          const canonical=wolfOwnerElection(...entry.address)?.cell;
          const habitatId=canonical&&`${WORLD_SEED}/${WORLD_FOUNDATION_VERSION}/WOLF-HABITAT/${canonical.x}/${canonical.z}`;
          if(reply.status!=="registered"||reply.seed!==WORLD_SEED||reply.foundation!==WORLD_FOUNDATION_VERSION||
             !pack||!territory||pack.territoryId!==territory.id||territory.habitatId!==habitatId){
            registry.delete(id);rememberRejection(id,reply.status);return;
          }
          entry.resident={pack,territory,at:tick=>wildWolfPackAt(pack,tick)};
        }).catch(()=>{if(registry.get(id)===entry){registry.delete(id);rememberRejection(id,"worker-certificate-error")}});
        continue;
      }
      const pack=registerNativeWolfResidency(...entry.address,received.tiles);
      if(pack.status!=="registered"){
        registry.delete(id);rememberRejection(id,pack.status);continue;
      }
      entry.resident=pack;
    }
  }
  /** Only World/Simulation is allowed to call this ingress; renderer uses view(). */
  function requestWorldAddress(x:number,z:number){
    const probe=wolfOwnerElection(x,z);
    if(!probe)return {state:"invalid-address" as const};
    const {x:column,z:row}=probe.cell,id=addressKey(column,row);
    // Canonical aliases of a pending/registered address must not request
    // another proof or generate another pack.
    const found=registry.get(id);
    if(found)return {state:found.resident?"registered" as const:"pending" as const,id};
    if(registry.size>=WORLD_LIMIT)return {state:"busy" as const};
    const got=ingress.request(column,row);
    const key=("key" in got&&typeof got.key==="string")?got.key:undefined;
    if((got.state!=="ready"&&got.state!=="pending")||!key)return got;
    registry.set(id,{address:[column,row],key});
    rejects.delete(id);
    if(got.state==="ready")settle(key);
    return {state:registry.get(id)?.resident?"registered" as const:registry.has(id)?"pending" as const:"rejected" as const,id};
  }
  function factsAt(tick:number){
    if(!Number.isSafeInteger(tick)||tick<0)return [];
    // Stable world order, independent of arrival, request and viewport order.
    return [...registry].sort(([a],[b])=>a<b?-1:a>b?1:0).flatMap(([id,e])=>
      e.resident?[{territory:e.resident.territory.id,pack:e.resident.pack.code,animals:(tick===focusTick?carried.get(id)?.patrol.read():undefined)??e.resident.at(tick)}]:[]);
  }
  function view(tick:number,camera:Readonly<{focus:LonLat;halfHeightM:number;enabled:boolean}>){
    if(!camera.enabled||camera.halfHeightM<=0||camera.halfHeightM>=DETAIL_HALF_HEIGHT_M||
      ![camera.focus.lon,camera.focus.lat,camera.halfHeightM].every(Number.isFinite)||Math.abs(camera.focus.lat)>Math.PI/2)
      return {tier:"close" as const,animals:[]};
    const animals=factsAt(tick).flatMap(pack=>pack.animals).filter(p=>greatCircleDistance(p.position,camera.focus)<=DRAW_RADIUS_M);
    return {tier:camera.halfHeightM<20?"hero" as const:"close" as const,animals};
  }
  return {
    requestWorldAddress,
    takeNativeLease(nowMs:number){
      const lease=ingress.leaseNext(nowMs);
      if(lease)issued=lease;
      return lease;
    },
    acceptNative:(...args:Parameters<Ingress["acknowledge"]>)=>{
      const answer=ingress.acknowledge(...args);
      if(issued?.ticket===args[0]&&ingress.stats().active!==args[0]){
        if(answer!=="stale")settle(issued.key);
        issued=null;
      }
      return answer;
    },
    expiredLease:ingress.expiredLease,
    confirmNativeRetire(ticket:number){
      const retired=ingress.retire(ticket);
      if(retired&&issued?.ticket===ticket){settle(issued.key);issued=null}
      return retired;
    },
    changeWorldRevision(next:Revision){
      const ok=ingress.replaceRevision(next);
      if(ok&&fingerprint(next)!==revisionKey){
        revisionKey=fingerprint(next);registry.clear();rejects.clear();carried.clear();previousCamera=undefined;focusTick=-1;
        // The transport retains the old physical lease until acknowledged.
      }
      return ok;
    },
    factsAt,view,stepFocus,
    diagnostic:()=>({worldAddresses:registry.size,registered:[...registry.values()].filter(e=>e.resident).length,
      recentRejections:[...rejects.entries()],transport:ingress.stats()}),
  };
}

export function createWolfRuntimeController(initial:Revision){
  return bindWolfRuntimeController(initial,createWolfWorldEvidence(initial));
}
