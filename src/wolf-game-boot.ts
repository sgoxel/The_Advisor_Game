import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {SOURCE_PRESENTATION_WIDTH} from "./planet.ts";
import type {WolfAuthorityJob,WolfAuthorityReply,WolfAuthorityProof} from "./wolf-authority-job.ts";
import {bindWolfRuntimeController} from "./wolf-runtime-controller.ts";
import {createNativeCertificateStore} from "./living-native-certificate-store.ts";
import {validRabbitCertificate} from "./rabbit-certificate-validation.ts";
import type {RabbitForageCertificate} from "./rabbit-forage-state.ts";
import type {RabbitWarren} from "./rabbit-warren.ts";
import {createLocalRabbitCertificateQueue} from "./local-rabbit-certificate-queue.ts";
import type {RabbitAuthorityJob,RabbitAuthorityResult} from "./rabbit-native-authority-job.ts";
import {createNativeEvidenceCache} from "./wolf-native-evidence-cache.ts";
import {createWolfGameCore,wolfNativeRevision,type WolfBootInput} from "./wolf-game-core.ts";

declare const __LIVING_RABBIT_NATIVE_REVISION__:string|undefined;

/** One immutable home-region decision. Existing worker admission dispatches
 * both heavy authority tasks; camera only projects current pack state. */
export function startCampaignWolves(input:WolfBootInput){
  const revision=wolfNativeRevision(input.campaign),size=256,
    provenance=(r:typeof revision)=>({...r,seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION});
  const cache=createNativeEvidenceCache(provenance(revision));
  const durableRevision=typeof __LIVING_RABBIT_NATIVE_REVISION__==="string"?__LIVING_RABBIT_NATIVE_REVISION__:undefined;
  const durable=durableRevision&&/^[a-f0-9]{64}$/.test(durableRevision)?createNativeCertificateStore<RabbitForageCertificate,RabbitWarren>(WORLD_SEED,"living-native-route/rabbit",WORLD_FOUNDATION_VERSION+"/v1/"+durableRevision,w=>w.territory,validRabbitCertificate):undefined;
  const rabbits=createLocalRabbitCertificateQueue(cache,durable);
  const ingress=(request:Parameters<typeof bindWolfRuntimeController>[1]["request"])=>({
    request,leaseNext:cache.leaseNext,acknowledge:cache.acknowledge,expiredLease:cache.expiredLease,
    retire:cache.retire,read:cache.read,replaceRevision:(r:typeof revision)=>cache.replaceRevision(provenance(r)),stats:cache.stats,
  });
  const emptyController=()=>bindWolfRuntimeController(revision,ingress(()=>({state:"not-elected"})));
  let game=createWolfGameCore(input,emptyController(),"pending-region-authority","production");
  let owner:Readonly<{region:string;landmark:string;cell:readonly [number,number]}>|null=null;
  const authority={nominateWorkerMs:0,certifyWorkerMs:0,maxReducerMs:0,dispatched:0,
    seed:WORLD_SEED,state:"awaiting-spare-worker"};
  let nextTicket=1,waiting:WolfAuthorityJob|null={kind:"wolf-authority",ticket:nextTicket,
    phase:"nominate",cell:[Math.floor(input.origin.x/size),Math.floor(input.origin.z/size)]},
    active:WolfAuthorityJob|RabbitAuthorityJob|null=null,completeProof:((p:WolfAuthorityProof)=>void)|undefined;
  function fail(){
    authority.state="authority-invalid";
    completeProof?.({phase:"certify",status:"authority-invalid"});completeProof=undefined;
  }
  function accept(reply:WolfAuthorityReply|Omit<WolfAuthorityReply,"result">&{result:RabbitAuthorityResult|null},workerSeed:string|undefined){
    const started=performance.now();
    try{
      if(!active)return;
      if(reply.ticket!==active.ticket){
        const rejected=active;active=null;
        if(rejected.phase==="rabbit-nominate"||rejected.phase==="rabbit-certify")rabbits.accept(rejected.ticket,null,undefined);
        else fail();
        return;
      }
      const task=active;active=null;
      if(task.phase==="rabbit-nominate"||task.phase==="rabbit-certify"){
        const result=reply.result;
        const valid=workerSeed===WORLD_SEED&&reply.seed===WORLD_SEED&&!reply.error&&Number.isFinite(reply.workerMs)&&reply.workerMs>=0&&result?.phase===task.phase;
        rabbits.accept(task.ticket,valid?result as RabbitAuthorityResult:null,valid?workerSeed:undefined);
        return;
      }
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
        game=createWolfGameCore(input,emptyController(),status,"production");
        return;
      }
      owner={region,landmark,cell};
      const columns=SOURCE_PRESENTATION_WIDTH/8,
        canon=(x:number)=>((x%columns)+columns)%columns;
      const controller=bindWolfRuntimeController(revision,ingress((x,z)=>
        x===canon(cell[0])&&z===cell[1]?cache.request(required):{state:"not-elected"}),(address,tiles)=>new Promise(resolve=>{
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
    rabbits,
    evidence:()=>({...game.evidence(),owner,authority:{...authority},rabbitAuthority:rabbits.stats()}),
    authorityPending:()=>!active&&(waiting!==null||rabbits.pending()),
    takeAuthority(){
      if(active)return null;
      if(waiting){active=waiting;waiting=null;authority.dispatched++;return active;}
      const rabbit=rabbits.take(++nextTicket);if(!rabbit)return null;active=rabbit;authority.dispatched++;return active;
    },
    acceptAuthority:accept,
  };
}
