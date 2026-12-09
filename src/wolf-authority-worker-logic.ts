import {WORLD_SEED} from "./config.ts";
import type {WolfAuthorityJob,WolfAuthorityReply} from "./wolf-authority-job.ts";
import {planCanonicalWolfRegion} from "./wolf-region-owner.ts";
import {registerNativeWolfResidency} from "./world-wolf-residency.ts";
/** Heavy tasks only on an explicit world lease, never in the render callback. */
export function runWolfAuthority(job:WolfAuthorityJob):WolfAuthorityReply{
  const began=performance.now();
  let result:WolfAuthorityReply["result"];
  if(job.phase==="nominate"){
    const selection=planCanonicalWolfRegion(...job.cell);
    result=selection.state==="candidate"?{phase:"nominate",status:"candidate",region:selection.region.id,
      landmark:selection.winner.site.code,cell:selection.winner.cell,required:selection.winner.route.required}:
      {phase:"nominate",status:selection.state};
  }else{
    const cert=registerNativeWolfResidency(...job.cell,job.tiles);
    result=cert.status==="registered"?{phase:"certify",status:cert.status,pack:cert.pack,territory:cert.territory,
      seed:cert.seed,foundation:cert.foundation}:{phase:"certify",status:cert.status};
  }
  return {kind:"wolf-authority",ticket:job.ticket,seed:WORLD_SEED,workerMs:performance.now()-began,result};
}
