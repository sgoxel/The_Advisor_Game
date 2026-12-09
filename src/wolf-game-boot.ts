import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {SOURCE_PRESENTATION_WIDTH} from "./planet.ts";
import type {WolfAuthorityJob,WolfAuthorityReply,WolfAuthorityProof} from "./wolf-authority-job.ts";
import {bindWolfRuntimeController,createWolfRuntimeController} from "./wolf-runtime-controller.ts";
import {createNativeEvidenceCache} from "./wolf-native-evidence-cache.ts";
import {createWolfGameCore,wolfNativeRevision,type WolfBootInput} from "./wolf-game-core.ts";

/** One immutable home-region decision. Existing worker admission dispatches
 * both heavy authority tasks; camera only projects current pack state. */
export function startCampaignWolves(input:WolfBootInput){
  const revision=wolfNativeRevision(input.campaign),size=256,
    provenance=(r:typeof revision)=>({...r,seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION});
  let game=createWolfGameCore(input,createWolfRuntimeController(revision),"pending-region-authority","production");
  let owner:Readonly<{region:string;landmark:string;cell:readonly [number,number]}>|null=null;
  const authority={nominateWorkerMs:0,certifyWorkerMs:0,maxReducerMs:0,dispatched:0,
    seed:WORLD_SEED,state:"awaiting-spare-worker"};
  let nextTicket=1,waiting:WolfAuthorityJob|null={kind:"wolf-authority",ticket:nextTicket,
    phase:"nominate",cell:[Math.floor(input.origin.x/size),Math.floor(input.origin.z/size)]},
    active:WolfAuthorityJob|null=null,completeProof:((p:WolfAuthorityProof)=>void)|undefined;
  function fail(){
    authority.state="authority-invalid";
    completeProof?.({phase:"certify",status:"authority-invalid"});completeProof=undefined;
  }
  function accept(reply:WolfAuthorityReply,workerSeed:string|undefined){
    const started=performance.now();
    try{
      if(!active||reply.ticket!==active.ticket){
        active=null;fail();return;
      }
      const task=active;active=null;
      if(workerSeed!==WORLD_SEED||reply.seed!==WORLD_SEED||reply.error||!reply.result||reply.result.phase!==task.phase||
        !Number.isFinite(reply.workerMs)||reply.workerMs<0){fail();return}
      authority.state=reply.result.status;
      if(reply.result.phase==="certify"){
        authority.certifyWorkerMs=reply.workerMs;
        const done=completeProof;completeProof=undefined;
        done?.(reply.result);
        return;
      }
      authority.nominateWorkerMs=reply.workerMs;
      const {status,region,landmark,cell,required}=reply.result;
      if(status!=="candidate"||!region||!landmark||!cell||!required?.length){
        game=createWolfGameCore(input,createWolfRuntimeController(revision),status,"production");
        return;
      }
      owner={region,landmark,cell};
      const cache=createNativeEvidenceCache(provenance(revision)),columns=SOURCE_PRESENTATION_WIDTH/8,
        canon=(x:number)=>((x%columns)+columns)%columns;
      const controller=bindWolfRuntimeController(revision,{
        request(x,z){return x===canon(cell[0])&&z===cell[1]?cache.request(required):{state:"not-elected"};},
        leaseNext:cache.leaseNext,acknowledge:cache.acknowledge,expiredLease:cache.expiredLease,
        retire:cache.retire,read:cache.read,replaceRevision:r=>cache.replaceRevision(provenance(r)),stats:cache.stats,
      },(address,tiles)=>new Promise(resolve=>{
        if(waiting||active||completeProof){resolve({phase:"certify",status:"authority-busy"});return}
        waiting={kind:"wolf-authority",ticket:++nextTicket,phase:"certify",cell:address,tiles};
        completeProof=resolve;
      }));
      game=createWolfGameCore(input,controller,controller.requestWorldAddress(...cell).state,"production");
    }finally{authority.maxReducerMs=Math.max(authority.maxReducerMs,performance.now()-started)}
  }
  return {
    get controller(){return game.controller},
    get transport(){return game.transport},
    get copyLimit(){return game.copyLimit},
    readWarm:game.readWarm,
    receive:(...args:Parameters<typeof game.receive>)=>game.receive(...args),
    paint:(...args:Parameters<typeof game.paint>)=>game.paint(...args),
    evidence:()=>({...game.evidence(),owner,authority:{...authority}}),
    authorityPending:()=>waiting!==null&&!active,
    takeAuthority(){
      if(!waiting||active)return null;
      active=waiting;waiting=null;authority.dispatched++;
      return active;
    },
    acceptAuthority:accept,
  };
}
