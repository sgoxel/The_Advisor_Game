import {WORLD_SEED} from "./config.ts";
import {planRabbitResidency,registerNativeRabbitResidency} from "./world-rabbit-residency.ts";
import type {RabbitAuthorityJob,RabbitAuthorityResult} from "./rabbit-native-authority-job.ts";
export async function runRabbitAuthority(job:RabbitAuthorityJob){
 const began=performance.now();let result:RabbitAuthorityResult;
 if(job.phase==="rabbit-nominate"){
   const p=planRabbitResidency(job.locator);
   result=p&&p.warren.territory===job.territory?{phase:job.phase,status:"candidate",territory:job.territory,ownerCode:p.rabbit.code,required:p.required}:
     {phase:job.phase,status:"invalid-site",territory:job.territory};
 }else{
   const p=planRabbitResidency(job.locator);
   if(!p||p.warren.territory!==job.territory||p.rabbit.code!==job.ownerCode)result={phase:job.phase,status:"invalid-site",territory:job.territory};
   else{
     const proof=await registerNativeRabbitResidency(job.locator,job.ownerCode,job.tiles);
     result=proof.status==="registered"?{phase:job.phase,status:proof.status,territory:job.territory,certificate:proof.certificate}:
       {phase:job.phase,status:proof.status,territory:job.territory};
   }
 }
 return {kind:"wolf-authority" as const,ticket:job.ticket,seed:WORLD_SEED,workerMs:performance.now()-began,result};
}
