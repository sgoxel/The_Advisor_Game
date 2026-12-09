import type { CampaignRecord } from "./campaign.ts";
import { WORLD_SEED,WORLD_FOUNDATION_VERSION } from "./config.ts";
import { currentDogForOwnedFrontage } from "./dog-initial-ownership.ts";
import { resolveOwnedDogPresentationLane,type DogPresentationLane } from "./dog-owned-lane.ts";
import { requiredDogSceneTiles } from "./dog-scene-occupancy.ts";
import { dogSurveyHalo,DOG_SURVEY_MAX_HOMES,type DogTileSurvey } from "./dog-stream-survey.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX } from "./planet.ts";
import { nearestPlace } from "./geography.ts";
import { featuresFor,tileForPosition,type Tile } from "./world.ts";
import { seededDogHousehold } from "./world-domestic-dog.ts";
import type { DogPoint } from "./domestic-dog.ts";
import {surveyWarmDogTile,type DogWarmTile} from "./dog-warm-survey.ts";

const maxResidentRoutes=16,maxSurveyBytes=1024*1024,maxCandidates=16,focusM=78;
type Candidate={placeId:string;index:number;home:DogPoint;keys:Set<string>};
type Plan=Candidate&{cacheKey:string};

export const DOG_GAME_DETAIL_HEIGHT_M=35;
export function createDogGameFeed(campaignFor:()=>CampaignRecord|undefined) {
  let scope="",epoch="",bytes=0,asked=0,accepted=0,warmReads=0,warmRecovered=0,nextReadAt=0;
  const warmAttempt=new Map<string,string>();
  let facts:ReturnType<typeof featuresFor>=[],candidates:Candidate[]=[],plans:Plan[]=[];
  let visible:readonly DogPresentationLane[]=[];
  const surveys=new Map<string,DogTileSurvey>(),resolved=new Map<string,DogPresentationLane|null>();
  const deleteTile=(id:string)=>{const old=surveys.get(id);if(old){bytes-=old.bytes;surveys.delete(id);}};
  const need=(id:string)=>plans.some(p=>!resolved.has(p.cacheKey)&&p.keys.has(id));
  const prune=()=>{
    for(const k of surveys.keys())if(!need(k))deleteTile(k);
    for(const k of warmAttempt.keys())if(!need(k))warmAttempt.delete(k);
  };
  const homesFor=(id:string)=>plans.filter(p=>!resolved.has(p.cacheKey)&&p.keys.has(id)).map(p=>p.home);
  function accept(s:DogTileSurvey|undefined){
    if(!s||!need(s.tile.key)||!Number.isSafeInteger(s.bytes)||s.bytes<0||s.bytes>maxSurveyBytes)return false;
    const old=surveys.get(s.tile.key);
    if(old&&old.homes.every(h=>!plans.some(p=>p.home.x===h.x&&p.home.z===h.z&&p.keys.has(s.tile.key))
      ||s.homes.some(p=>p.x===h.x&&p.z===h.z))===false)return false;
    if(bytes-(old?.bytes??0)+s.bytes>maxSurveyBytes)return false;
    deleteTile(s.tile.key);surveys.set(s.tile.key,s);bytes+=s.bytes;accepted++;
    return true;
  }
  function focus(x:number,z:number,halfHeightM:number,tick:number) {
    const campaign=campaignFor();
    if(!campaign||campaign.seed!==WORLD_SEED||!(halfHeightM>0&&halfHeightM<DOG_GAME_DETAIL_HEIGHT_M)
      ||![x,z].every(Number.isFinite)||!Number.isSafeInteger(tick)||tick<0){
      if(scope){scope="";epoch="";candidates=[];plans=[];visible=[];prune();}
      return;
    }
    const cellKey=`${campaign.id}/${Math.floor(x/2)}/${Math.floor(z/2)}`;
    if(scope!==cellKey){
      scope=cellKey;epoch="";candidates=[];facts=[];
      const tile=tileForPosition(x,z),cx=tile.minX+tile.size/2,cz=tile.minZ+tile.size/2,place=nearestPlace(cx,cz);
      if(place&&Math.hypot(wrapSourceX(place.x-cx),place.z-cz)*SCALE<1500){
        facts=featuresFor(tileForPosition(cx,cz,13));
        const prefix=`${WORLD_SEED}/${WORLD_FOUNDATION_VERSION}/F/${place.id}/path/${place.code}/RESIDENCE/`;
        const nearby=facts.filter(f=>f.kind==="path"&&f.ownerId&&f.code.startsWith(prefix))
          .map(f=>({f,d:Math.hypot(wrapSourceX(f.x-cx),f.z-cz)*SCALE}))
          .filter(p=>p.d<focusM).sort((a,b)=>a.d-b.d||(a.f.code<b.f.code?-1:a.f.code>b.f.code?1:0)).slice(0,maxCandidates);
        for(const {f} of nearby){
          const suffix=f.code.slice(prefix.length);
          if(!/^\d+$/.test(suffix))continue;
          const index=Number(suffix),home=seededDogHousehold(place,index);
          if(!home||home.ownerId!==f.ownerId)continue;
          const keys=new Set(requiredDogSceneTiles(home.home).map(t=>t.key));
          if(keys.size===9)candidates.push({placeId:place.id,index,home:home.home,keys});
        }
      }
    }
    // Revalidate a campaign/registration once per real second of normal clock,
    // not per draw. Identity and absolute movement do not depend on selection.
    const nextEpoch=String(Math.floor(tick/24));
    if(nextEpoch!==epoch){
      epoch=nextEpoch;
      plans=[];
      for(const c of candidates){
        const record=currentDogForOwnedFrontage(campaign,c,tick,facts);
        if(!record)continue;
        plans.push({...c,cacheKey:`${campaign.id}/${record.homeId}/${record.id}`});
        if(plans.length>=DOG_SURVEY_MAX_HOMES)break;
      }
      prune();
      visible=plans.flatMap(p=>resolved.get(p.cacheKey)??[]);
    }
    // Do not process multiple lane certificates in one frame.
    for(const plan of plans){
      if(resolved.has(plan.cacheKey)||![...plan.keys].every(k=>surveys.has(k)))continue;
      const halo=dogSurveyHalo(plan.home,surveys);
      if(!halo)continue;
      if(resolved.size>=maxResidentRoutes){
        const stale=[...resolved.keys()].find(k=>!plans.some(p=>p.cacheKey===k));
        if(stale===undefined)break;
        resolved.delete(stale);
      }
      resolved.set(plan.cacheKey,resolveOwnedDogPresentationLane(campaign,plan.placeId,plan.index,tick,facts,halo));
      prune();visible=plans.flatMap(p=>resolved.get(p.cacheKey)??[]);
      break;
    }
  }
  return {
    focus,
    homes(tile:Tile) {
      if(!scope||tile.size!==2)return [];
      const result=homesFor(tile.key);
      if(result.length)asked++;
      return result;
    },
    accept,
    /** Existing display cache only. One extraction at most every 120 ms,
     * once per native tile serial + needed centres. Keep failures dark. */
    recoverWarm(now:number,lookup:(key:string)=>DogWarmTile|undefined,hasHeadroom:()=>boolean) {
      if(!scope||!Number.isFinite(now)||now<nextReadAt)return;
      for(const p of plans){
        if(resolved.has(p.cacheKey))continue;
        for(const key of p.keys){
          const cached=lookup(key);
          if(!cached||cached.tile.key!==key||cached.kind!=="detail"||cached.tile.size!==2)continue;
          const wanted=homesFor(key),previous=surveys.get(key);
          if(previous&&wanted.every(h=>previous.homes.some(q=>h.x===q.x&&h.z===q.z)))continue;
          const signature=`${cached.serial}/${wanted.map(h=>h.x+":"+h.z).sort().join("/")}`;
          if(warmAttempt.get(key)===signature)continue;
          nextReadAt=now+120;
          if(!hasHeadroom())return;
          warmAttempt.set(key,signature);warmReads++;
          try{const restored=surveyWarmDogTile(cached,wanted);if(restored&&accept(restored))warmRecovered++;}
          catch{/* Lost or incomplete engine buffer; never synthesize evidence. */}
          return;
        }
      }
    },
    get bytes(){return bytes;},
    get routes(){return visible;},
    evidence:()=>({candidates:candidates.length,planned:plans.length,certified:visible.length,tiles:surveys.size,bytes,asked,accepted,warmReads,warmRecovered}),
  };
}
