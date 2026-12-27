import assert from "node:assert/strict";
import {createCampaign} from "../../src/campaign.ts";
import {applyEvidencePin,runEvidenceSafeSave} from "../../src/evidence-clock.ts";
import {commitTerminalWorldDelta,readWorldDelta,type DeltaCodec} from "../../src/world-entity-delta.ts";
import {readSavedPilotBreaks,saveAcceptedPilotBreak,writePilotFractures,type PilotSaveScope,type PilotFracture} from "../../src/residence-prop-save.ts";
import {MILLWELL_PILOT_ID} from "../../src/residence-lived-in-plan.ts";
import {seededItems} from "../../src/inventory.ts";
import {residenceInteriorSource} from "../../src/residence-interior-source.ts";
import {buildResidenceEntryPlan} from "../../src/residence-entry-plan.ts";
import {planResidenceShell} from "../../src/residence-shell.ts";
import {planMillwellLivedIn} from "../../src/residence-lived-in-plan.ts";
import {planMillwellPhysicsProps} from "../../src/prop-physics-pilot.ts";
const storage=()=>{
 const records=new Map<string,string>(); let writes=0;
 return {records,get writes(){return writes;},getItem:(k:string)=>records.get(k)??null,
  setItem(k:string,v:string){writes++;records.set(k,v);}};
};
export const alder="ADVISOR-0126-ALDERWICK",kerran="ADVISOR-0126-KERRAN";
type Identity={owner:string;entity:string;home?:string};
type NativePhysics=Pick<PilotSaveScope,"specs"|"halfWidthM"|"nearM"|"farM">;
type PhysicsIdentity=Identity&{home:string;physics:NativePhysics};
/** Exact observed generated native owner IDs from the fresh-world test,
 * with the existing measured Millwell entrance/room fixture (not a runtime
 * owner whitelist). Rebuild the actual stable prop IDs via its recipe.
 */
export function verifiedIdentityCases():[Identity,PhysicsIdentity]{
 const aOwner=alder+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/0";
 const kOwner=kerran+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/1";
 const measured={kind:"residence",code:MILLWELL_PILOT_ID,
  x:-30818.430299504722,z:14953.6824095376,y:22.172753280550335,
  yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3,storeys:1,roomCount:3},
  entranceX:-30818.717943948617,entranceZ:14953.562893101353};
 const source=residenceInteriorSource(measured,8);assert(source);
 const entry=buildResidenceEntryPlan(kerran,source);assert(entry);
 const shell=planResidenceShell(entry,1,3,{homeId:MILLWELL_PILOT_ID,roomCount:3});assert(shell?.roomPlan);
 const room=planMillwellLivedIn(kerran,source,entry,shell.roomPlan);assert(room);
 const specs=planMillwellPhysicsProps(kerran,MILLWELL_PILOT_ID,room);assert.equal(specs.length,4);
 const {halfWidthM,nearM,farM}=room;
 return [{owner:aOwner,entity:seededItems(aOwner)[0].code},
  {owner:kOwner,entity:seededItems(kOwner)[0].code,home:MILLWELL_PILOT_ID,physics:{specs,halfWidthM,nearM,farM}}];
}
export function verifyWorldDeltaCases(a:Identity,k:PhysicsIdentity){
 assert.equal(k.home,MILLWELL_PILOT_ID);
 // The marker is only a synthetic codec test against actual canonical IDs,
 // not a claim that the production item system has a terminal break action.
 const codec:DeltaCodec<{marker:"test"}>={kind:"test-only-terminal",decode(v){return v&&typeof v==="object"&&Object.keys(v).length===1&&(v as {marker?:unknown}).marker==="test"?{marker:"test"}:undefined;}};
 const stamp=1791362909000,s=storage(),value={marker:"test"};
 const scope=(seed:string,id:{owner:string;entity:string},created=stamp)=>({campaign:createCampaign(created,seed).id,seed,owner:id.owner,entity:id.entity});
 const a1=scope(alder,a),k1=scope(kerran,k),a2=scope(alder,a,stamp+1);
 for(const q of [a1,k1,a2])assert.deepEqual(readWorldDelta(s,q,codec),{state:"missing"});
 assert.equal(commitTerminalWorldDelta(s,a1,codec,value,false),"refused");
 assert.equal(commitTerminalWorldDelta(s,{...a1,entity:a1.owner+"/fake"},codec,{marker:"bad"},true),"refused");
 assert.equal(commitTerminalWorldDelta(s,{...a1,entity:k1.entity},codec,value,true),"refused");
 assert.equal(s.writes,0);
 assert.equal(commitTerminalWorldDelta(s,a1,codec,value,true),"saved");
 assert.equal(commitTerminalWorldDelta(s,a1,codec,value,true),"unchanged");
 assert.deepEqual(readWorldDelta(s,k1,codec),{state:"missing"});
 assert.deepEqual(readWorldDelta(s,a2,codec),{state:"missing"});
 assert.equal(commitTerminalWorldDelta(s,k1,codec,value,true),"saved");
 assert.equal(s.writes,2);
 // Evict/reconstruct the presentation cache, retaining only durable browser values.
 const cache=new Map([[a1.entity,{mesh:true}]]);cache.clear();
 const restarted=storage();for(const [key,raw] of s.records)restarted.records.set(key,raw);
 assert.deepEqual(readWorldDelta(restarted,a1,codec),{state:"present",value});
 assert.deepEqual(readWorldDelta(restarted,k1,codec),{state:"present",value});
 const [key]=[...restarted.records.keys()];restarted.records.set(key,restarted.records.get(key)!+" ");
 assert.equal(readWorldDelta(restarted,a1,codec).state,"invalid");
 assert.equal(commitTerminalWorldDelta(restarted,a1,codec,value,true),"refused");
 assert.equal(restarted.writes,0);
 const nativeScope:PilotSaveScope={campaign:k1.campaign,seed:kerran,interior:k.home,...k.physics};
 const vase=nativeScope.specs.find(p=>p.profile==="vase")!;
 assert(vase);
 const broken:PilotFracture={centreM:vase.centreM,pieces:3};
 assert.equal(readSavedPilotBreaks(s,nativeScope).size,0);
 assert.equal(saveAcceptedPilotBreak(s,nativeScope,vase.id,broken,false),"refused");
 assert.equal(saveAcceptedPilotBreak(s,nativeScope,vase.id+"-unknown",broken,true),"refused");
 assert.equal(saveAcceptedPilotBreak(s,nativeScope,vase.id,{...broken,centreM:[999,0,0]},true),"refused");
 assert.equal(s.writes,2);
 const blocked=runEvidenceSafeSave(applyEvidencePin({used:false},12),()=>saveAcceptedPilotBreak(s,nativeScope,vase.id,broken,true));
 assert.equal(blocked.result,"blocked");assert.equal(s.writes,2);
 const saved=runEvidenceSafeSave({used:false},()=>saveAcceptedPilotBreak(s,nativeScope,vase.id,broken,true));
 assert.equal(saved.result,"saved");assert.equal(saved.state.durableWrite,true);
 assert.equal(saveAcceptedPilotBreak(s,nativeScope,vase.id,broken,true),"unchanged");assert.equal(s.writes,3);
 const read=readSavedPilotBreaks(s,nativeScope);
 assert.deepEqual(read,new Map([[vase.id,broken]]));read.clear();
 assert.deepEqual(readSavedPilotBreaks(s,nativeScope),new Map([[vase.id,broken]]));
 assert.equal(readSavedPilotBreaks(s,{...nativeScope,campaign:createCampaign(stamp+1,kerran).id}).size,0);
 const legacy=storage();assert(writePilotFractures(legacy,nativeScope,new Map([[vase.id,broken]])));
 const legacyBytes=[...legacy.records];
 assert.deepEqual(readSavedPilotBreaks(legacy,nativeScope),new Map([[vase.id,broken]]));
 assert.equal(saveAcceptedPilotBreak(legacy,nativeScope,vase.id,broken,true),"unchanged");
 assert.deepEqual([...legacy.records],legacyBytes);assert.equal(legacy.writes,1);
 const changed={...broken,centreM:[vase.centreM[0]+.01,vase.centreM[1],vase.centreM[2]] as const};
 assert.equal(saveAcceptedPilotBreak(s,nativeScope,vase.id,changed,true),"refused");
 assert.equal(s.writes,3);
 const denied={getItem(){return null;},setItem(){throw Error("quota");}};
 assert.equal(saveAcceptedPilotBreak(denied,nativeScope,vase.id,broken,true),"refused");
}
