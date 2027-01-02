import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mayCertifyCurrentHomeSleep,hasCurrentHomeSleepFact,independentHomeOwnerAdmission} from "../src/resident-home-current-policy.ts";
const home="owner/RESIDENCE/9",code="owner/RESIDENT/9";
const known={kind:"known-untouched"} as const;
const scope={kind:"protected",record:{code,profile:true,movement:"carried",closure:"none",acceptedJourney:false}} as const;
const sleep={kind:"sleep",anchor:"home",indoors:true};
const fact={activity:"sleep" as const,grounded:true,indoors:true,code,homeOwner:code,homeBuilding:home,homeEntrance:home+"/ENTRANCE",route:home+"/ENTRANCE",x:12,z:20,
 homeIndoorTiming:{dayStartTick:0,departureTick:100}};
test("only an affirmative untouched current sleep at own home may request a stationary bedroom proof",()=>{
 assert.equal(mayCertifyCurrentHomeSleep(known,sleep),true);
 assert.equal(mayCertifyCurrentHomeSleep(scope,sleep),false);
 assert.equal(mayCertifyCurrentHomeSleep({kind:"unknown",reason:"incomplete"},sleep),false);
 for(const kind of ["commute","wake","breakfast","work","rest","dinner"])assert.equal(mayCertifyCurrentHomeSleep(known,{...sleep,kind}),false,kind);
 assert.equal(mayCertifyCurrentHomeSleep(known,{...sleep,anchor:"inn"}),false);
 assert.equal(mayCertifyCurrentHomeSleep(known,{...sleep,indoors:false}),false);
});
test("current native home fact has no arrival or entry; away, ungrounded, foreign and expired facts rejected",()=>{
 assert.equal(hasCurrentHomeSleepFact(fact,50),true);
 for(const invalid of [{...fact,grounded:false},{...fact,indoors:false},{...fact,homeOwner:"someone"},{...fact,route:"BLOCKED"},
  {...fact,x:NaN},{...fact,activity:"guard" as const},{...fact,homeIndoorTiming:{dayStartTick:0,arrivedTick:20}},
  {...fact,homeIndoorTiming:{dayStartTick:0,entryActivity:"rest" as const}},{...fact,homeIndoorTiming:undefined},
  {...fact,homeIndoorTiming:{dayStartTick:51}},{...fact,homeIndoorTiming:{dayStartTick:0,departureTick:NaN}}])
  assert.equal(hasCurrentHomeSleepFact(invalid,50),false);
 assert.equal(hasCurrentHomeSleepFact(fact,100),false);
 assert.equal(hasCurrentHomeSleepFact(fact,0.5),false);
});
test("actual source current receipt uses current evaluator only, brand and room checks separate from walking, runtime only current sleep",()=>{
 const source=(name:string)=>readFileSync(new URL("../src/"+name+".ts",import.meta.url),"utf8");
 const sim=source("simulation"),native=source("resident-home-indoor"),main=source("main");
 const method=sim.slice(sim.indexOf("  homeIndoorCurrentOccupancyByCode("),sim.indexOf("  /** Runtime selection is based on the current authored activity"));
 assert.match(method,/this\.localResidentPolicy\(identity\.place,code,tick\)/);
 assert.match(method,/this\.focusedRoutineWalks\.has\(code\)\|\|this\.siteVisitJournal\?\.eventFor\(code\)/);
 assert.match(method,/evaluateVerifiedUntouchedResident\(identity\.place,identity\.index,tick,provenance,policy\.player\)/);
 assert.match(method,/cached\.tick===tick&&cached\.policy===policy/);
 assert.doesNotMatch(method,/residentAt\(|homeIndoorArrivalByCode\(|routinePath\(/);
 const current=native.slice(native.indexOf("export function nativeHomeCurrentSleepingPose"),native.indexOf("function nativeSleepingRoomPoint"));
 assert.match(current,/isHomeIndoorCurrentOccupancyReceipt\(receipt\)/);
 assert.match(current,/nativeSleepingRoomPoint\(context\.rooms,source,packet,tile,inventory,roomKey,"scheduled"\)/);
 assert.doesNotMatch(current,/nativeHomeIndoorPath\(|arrivedTick|residentHomeIndoorPose\(/);
 const physical=native.slice(native.indexOf("function nativeHomePhysicalContext"),native.indexOf("function nativeHomeContext"));
 assert.match(physical,/source\.ownerId!==resident\.code/);
 assert.match(physical,/inventory\.complete!==true/);
 assert.match(physical,/tile\.key!==packet\.tileKey/);
 const legacy=native.slice(native.indexOf("function nativeHomeContext"),native.indexOf("function nativeHomeCollision"));
 assert.match(legacy,/isHomeIndoorArrivalReceipt\(receipt\)/);
 assert.match(legacy,/timing\.arrivedTick===undefined/);
 const point=native.slice(native.indexOf("function nativeSleepingRoomPoint"),native.indexOf("/** Evaluate one existing home receipt"));
 assert.match(point,/r\.purpose==="sleeping"/);
 assert.match(point,/!support\(x,z\)\|\|world\.clear\(point\(q\),point\(q\),body\)!==true/);
 const selection=sim.slice(sim.indexOf("  homeIndoorPresentationByCode("),sim.indexOf("  /** Resolve only the requested resident's real completed home-entry time."));
 const sleepBranch=selection.slice(selection.indexOf('if(context.activity.kind==="sleep"'),selection.indexOf("const receipt=this.homeIndoorArrivalByCode"));
 assert.match(sleepBranch,/this\.homeIndoorCurrentOccupancyByCode\(code,tick\)/);
 assert.match(sleepBranch,/kind:"unavailable",reason:"current-sleep-authority",receipt:undefined/);
 assert.doesNotMatch(sleepBranch,/residentAt\(|homeIndoorArrivalByCode\(/);
 assert.match(main,/receipt:simulation\.homeIndoorPresentationByCode\(actorCode\)\.receipt/);
 assert.match(main,/pose\.phase==="arrived"\|\|result\.pose\.phase==="scheduled"\?0/);
 const presentation=source("resident-home-presentation");
 assert.match(presentation,/isHomeIndoorCurrentOccupancyReceipt\(scheduled\)/);
 assert.match(presentation,/scheduled&&\(!inBedroom\|\|!hasCurrentHomeSleepFact\(scheduled.resident,tick\)\)/);
 assert.match(presentation,/if\(scheduled\) sleepingPose=nativeHomeCurrentSleepingPose/);
 assert.match(presentation,/previousReceiptKind!==receiptKind/);
 assert.match(presentation,/!independentHomeOwnerAdmission\(actorCode,streetCodes\)/);
 assert.doesNotMatch(presentation,/streetCodes\.length|actorLimit/);
 assert.match(presentation,/receipt\.tick!==tick/);
});

test("one independent valid home owner may accompany a progressive outdoor crowd; a same-code clone never may",()=>{
 const street=Array.from({length:9},(_,i)=>`owner/RESIDENT/${20+i}`);
 assert.equal(independentHomeOwnerAdmission(code,street),true);
 assert.equal(independentHomeOwnerAdmission(code,[...street,code]),false);
 assert.equal(independentHomeOwnerAdmission(code,[code]),false);
 assert.equal(independentHomeOwnerAdmission(code,[]),true);
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 const home=main.slice(main.indexOf("const homeResidentPresentation=createHomeResidentPresentation()"),main.indexOf("const selectedResidentMarker"));
 assert.match(home,/let homeResidentActor:pc\.Entity\|undefined/);
 assert.match(home,/if\(!homeResidentActor\)\{homeResidentActor=characterVisuals\.create\(\)/);
 assert.doesNotMatch(home,/actorLimit|residentQueryLimitForView/);
 assert.match(home,/streetCodes:active\.map\(a=>actorResidents\.get\(a\)\?\.code/);
});
