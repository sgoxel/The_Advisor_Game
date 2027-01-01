import test from 'node:test';import assert from 'node:assert/strict';
import {WORLD_SEED} from '../src/config.ts';
import {villages} from '../src/geography.ts';
import {settlementExteriorFor} from '../src/settlement-exterior.ts';
import {LazySimulation,residentAt,populationOf,offsetForSource,type ResidentRoutineLeg} from '../src/simulation.ts';
import {residentFocusRoute} from '../src/resident-focus-route.ts';
import {nativeStreetEdge,roadClosureOwnerStorageKey} from '../src/route-obstacle-delta.ts';
import {createRoadFocusTransaction,roadFocusJournalKey} from '../src/road-focus-transaction.ts';
import {focusCheckpointStore,residentFocusStorageKey} from '../src/resident-focus-storage.ts';
import {WORLD_FOUNDATION_VERSION} from '../src/config.ts';
import {nativeStreetClosureAllows} from '../src/native-street-route-dependencies.ts';
import {createCampaign} from '../src/campaign.ts';
import {tickAtLocalTime,localSecondOfDay,TIME_SCALE} from '../src/clock.ts';
import {CANONICAL_METRES_PER_SOURCE_UNIT as mpu} from '../src/planet.ts';
function fixture(){
 for(const place of villages.slice(0,2)){
  const plan={owner:place.code,streets:settlementExteriorFor(place).streets},project=(p:{x:number,z:number})=>offsetForSource(place,p.x,p.z);
  for(const hour of [6,7,8,12,16,17,18,19])for(let i=0;i<Math.min(12,populationOf(place));i++){
   const tick=tickAtLocalTime(2,hour*3600,place.canonicalPosition.lon);let leg:ResidentRoutineLeg|undefined;
   const resident=residentAt(place,i,tick,undefined,value=>{leg=value});if(!leg||resident.activity!=='commute'||!resident.grounded)continue;
   const walk=residentFocusRoute(place,leg),remaining=walk.remaining(walk.start);
   for(const street of plan.streets)for(let segment=0;segment+1<street.points.length;segment++){
    const selection={owner:place.code,streetId:street.id,segment},edge=nativeStreetEdge(WORLD_SEED,plan,selection);if(!edge)continue;
    const allows=nativeStreetClosureAllows(edge,project);
    if(remaining.length>1&&!remaining.slice(1).every((p,i)=>allows(remaining[i],p)))return {place,tick,resident,leg,selection,edge,allows,project};
   }
  }
 }
 throw Error('No real current walk crosses an actual native street edge in bounded two-owner fixture search');
}
test('actual current native walker is replanned or held at its own feet on one accepted local closure; new walk reuses sparse owner state',()=>{
 const f=fixture(),{place,tick,resident,selection,allows,project}=f,code=resident.code;
 const campaign=createCampaign(1791362909000,WORLD_SEED),rows=new Map<string,string>();let writes=0;
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem(k:string,v:string){writes++;rows.set(k,v)},removeItem(k:string){writes++;rows.delete(k)}};
 const camera={x:resident.x,z:resident.z,yaw:0,halfHeight:45/mpu,aspect:1.5,entryBufferM:18,exitBufferM:24};
 const sim=new LazySimulation();assert.equal(sim.configureResidentRoadClosures(campaign,storage),true);
 sim.stepResidentFocus(tick,camera,[code]);assert.equal(sim.residentFocusWalkCount,1);
 assert.equal(sim.residentRoadClosureEvidence.checks,1);const before=sim.projectedResidentByCode(code)!;
 const event=sim.setResidentRoadClosure(selection,true,true);assert.equal(event.status,'saved');assert.deepEqual(event.routes,[code]);assert.equal(writes,1);
 const after=sim.projectedResidentByCode(code)!;assert.ok(after.grounded);assert.equal(after.indoors,false);assert.deepEqual(after.position,before.position);
 const heldReceipt=sim.residentFocusCheckpoint(campaign);
 assert.ok(heldReceipt);assert.equal(heldReceipt.version,"resident-focus-checkpoint-v3");
 assert.equal(heldReceipt.walks.length,1);assert.ok(heldReceipt.walks[0].roadHistory?.some(e=>e.outcome==="hold"||e.outcome==="replan"));
 const restore=(receipt:unknown,resume:number)=>{
   const host=new LazySimulation();assert.equal(host.configureResidentRoadClosures(campaign,storage),true);
   assert.equal(host.restoreResidentFocusCheckpoint(campaign,JSON.parse(JSON.stringify(receipt)),resume),true);
   return host;
 };
 const heldRestored=restore(heldReceipt,tick);
 assert.deepEqual(heldRestored.projectedResidentByCode(code)?.position,after.position);
 assert.equal(heldRestored.projectedResidentByCode(code)?.activity,after.activity);
 const corrupt=JSON.parse(JSON.stringify(heldReceipt));corrupt.walks[0].roadHistory[0].edges=[f.edge.entity+".invalid"];
 const rejected=new LazySimulation();assert.ok(rejected.configureResidentRoadClosures(campaign,storage));
 assert.equal(rejected.restoreResidentFocusCheckpoint(campaign,corrupt,tick),false);
 assert.equal(rejected.residentFocusWalkCount,0);assert.equal(rejected.tick,0);assert.equal(writes,1);
 const count=sim.residentRoadClosureEvidence.checks;assert.equal(sim.setResidentRoadClosure(selection,true,true).status,'unchanged');assert.equal(sim.residentRoadClosureEvidence.checks,count);assert.equal(writes,1);
 // Repeated frames at the exact held admission tick must never rerun
 // expensive route geometry. A genuine accepted later edge change still can.
 sim.stepResidentFocus(tick,camera);sim.stepResidentFocus(tick,camera);
 assert.equal(sim.residentRoadClosureEvidence.checks,count);
 const start=project({x:after.x,z:after.z});sim.stepResidentFocus(tick+TIME_SCALE,camera);const advanced=sim.projectedResidentByCode(code)!;
 assert.equal(advanced.grounded,true);assert.equal(advanced.indoors,false);const end=project({x:advanced.x,z:advanced.z});
 if(Math.hypot(start.eastM-end.eastM,start.northM-end.northM)>1e-7)assert.ok(allows(start,end),'actual current feet never traverse closed edge');
 else if(advanced.activity!=='rest'){assert.equal(advanced.activity,'commute');assert.ok(sim.residentRoadClosureEvidence.replans>0,'same tick replacement can become legal at end of held tick, without fake movement');}
 assert.ok(sim.residentRoadClosureEvidence.replans>0||sim.residentRoadClosureEvidence.holds>0);
 sim.stepResidentFocus(tick+2*TIME_SCALE,camera);const activeClosed=sim.projectedResidentByCode(code)!;
 const closedPoint=project({x:activeClosed.x,z:activeClosed.z});assert.equal(activeClosed.indoors,false);assert.equal(activeClosed.grounded,true);
 if(Math.hypot(closedPoint.eastM-end.eastM,closedPoint.northM-end.northM)>1e-7)assert.ok(allows(end,closedPoint),'actual movement under the still-closed road must stay legal');
 else assert.equal(activeClosed.activity,'rest');
 const closedReceipt=sim.residentFocusCheckpoint(campaign);
 assert.ok(closedReceipt);assert.equal(closedReceipt.version,"resident-focus-checkpoint-v3");
 const restoredClosed=restore(closedReceipt,tick+2*TIME_SCALE);
 assert.deepEqual(restoredClosed.projectedResidentByCode(code)?.position,activeClosed.position);
 assert.equal(restoredClosed.projectedResidentByCode(code)?.activity,activeClosed.activity);
 assert.equal(writes,1);
 // A fresh campaign host already sees the sparse accepted road change; a
 // definitely remote actor is never evaluated until the relevant admission.
 const fresh=new LazySimulation();assert.equal(fresh.configureResidentRoadClosures(campaign,storage),true);
 fresh.stepResidentFocus(tick,{...camera,x:camera.x+10000/mpu},[code]);assert.equal(fresh.residentFocusWalkCount,0);assert.equal(fresh.residentRoadClosureEvidence.checks,0);
 fresh.stepResidentFocus(tick,camera,[code]);assert.equal(fresh.residentFocusWalkCount,1);assert.equal(fresh.residentRoadClosureEvidence.checks,1);assert.ok(fresh.residentRoadClosureEvidence.replans>0||fresh.residentRoadClosureEvidence.holds>0);
 const beforeReopen=sim.projectedResidentByCode(code)!;assert.equal(sim.setResidentRoadClosure(selection,false,true).status,'saved');assert.equal(rows.size,0);
 const reopened=sim.projectedResidentByCode(code)!;assert.deepEqual(reopened.position,beforeReopen.position);assert.equal(reopened.indoors,false);
 sim.stepResidentFocus(tick+3*TIME_SCALE,camera);const continued=sim.projectedResidentByCode(code)!;
 const openReceipt=sim.residentFocusCheckpoint(campaign);
 assert.ok(openReceipt);assert.equal(openReceipt.version,"resident-focus-checkpoint-v3");
 const restoredOpen=restore(openReceipt,tick+3*TIME_SCALE);
 assert.deepEqual(restoredOpen.projectedResidentByCode(code)?.position,continued.position);
 assert.equal(restoredOpen.projectedResidentByCode(code)?.activity,continued.activity);assert.equal(writes,2);
 const reopenedPoint=project({x:reopened.x,z:reopened.z}),continuedPoint=project({x:continued.x,z:continued.z});
 assert.ok(Math.hypot(reopenedPoint.eastM-continuedPoint.eastM,reopenedPoint.northM-continuedPoint.northM)>1e-7,'reopen releases the actual held feet or continues the lawful replacement');
 console.log(JSON.stringify({seed:WORLD_SEED,owner:place.code,code,edge:f.edge.entity,activity:after.activity,movement:Math.hypot(start.eastM-end.eastM,start.northM-end.northM),evidence:sim.residentRoadClosureEvidence,fresh:fresh.residentRoadClosureEvidence}));
});

test("actual affected actor carries a native routine boundary into its unified replay receipt",()=>{
 const f=fixture(),{place,tick,resident,selection}=f,code=resident.code;
 const campaign=createCampaign(1791362909000,WORLD_SEED),rows=new Map<string,string>();
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem(k:string,v:string){rows.set(k,v)},removeItem(k:string){rows.delete(k)}};
 const camera={x:resident.x,z:resident.z,yaw:0,halfHeight:45/mpu,aspect:1.5,entryBufferM:18,exitBufferM:24};
 const sim=new LazySimulation();assert.ok(sim.configureResidentRoadClosures(campaign,storage));
 sim.stepResidentFocus(tick,camera,[code]);assert.equal(sim.setResidentRoadClosure(selection,true,true).status,"saved");
 const local=localSecondOfDay(tick,place.canonicalPosition.lon),boundary=tick+resident.activityEnd-local;
 assert.ok(boundary>tick);
 sim.stepResidentFocus(boundary,camera);
 const actor=sim.projectedResidentByCode(code),receipt=sim.residentFocusCheckpoint(campaign);
 console.log(JSON.stringify({seed:WORLD_SEED,code,local,boundary,actor:actor&&{activity:actor.activity,grounded:actor.grounded,route:actor.route},
   receipt:receipt&&{version:receipt.version,history:receipt.walks.find(w=>w.code===code)?.roadHistory}}));
 assert.ok(actor?.grounded,"native affected actor must still be carried at this actual routine boundary");
 assert.ok(receipt);assert.equal(receipt.version,"resident-focus-checkpoint-v3");
 const history=receipt.walks.find(w=>w.code===code)?.roadHistory;
 assert.ok(history?.some(e=>e.operation==="routine"&&e.tick<=boundary),"actual routine boundary event retained");
 assert.equal(history!.filter(e=>e.operation==="check"&&e.tick===tick).length,1,"no duplicate expensive same-tick hold");
 const restored=new LazySimulation();assert.ok(restored.configureResidentRoadClosures(campaign,storage));
 assert.ok(restored.restoreResidentFocusCheckpoint(campaign,JSON.parse(JSON.stringify(receipt)),boundary));
 assert.deepEqual(restored.projectedResidentByCode(code),actor);
 assert.deepEqual(restored.residentFocusCheckpoint(campaign),receipt);
});

test("remote accepted owner change is persisted without an obstacle check until the actual actor returns to potential view",()=>{
 const f=fixture(),{place,tick,resident,selection}=f,code=resident.code;
 const campaign=createCampaign(1791362909000,WORLD_SEED),rows=new Map<string,string>();let writes=0;
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem(k:string,v:string){writes++;rows.set(k,v)},removeItem(k:string){writes++;rows.delete(k)}};
 const camera={x:resident.x,z:resident.z,yaw:0,halfHeight:45/mpu,aspect:1.5,entryBufferM:18,exitBufferM:24};
 const far={...camera,x:camera.x+10000/mpu};
 const sim=new LazySimulation();assert.ok(sim.configureResidentRoadClosures(campaign,storage));
 sim.stepResidentFocus(tick,camera,[code]);assert.equal(sim.setResidentRoadClosure(selection,true,true).status,"saved");
 const held=sim.projectedResidentByCode(code)!;assert.equal(held.activity,"rest");
 sim.stepResidentFocus(tick,far);
 const checks=sim.residentRoadClosureEvidence.checks;
 const reopened=sim.setResidentRoadClosure(selection,false,true);
 assert.equal(reopened.status,"saved");assert.deepEqual(reopened.routes,[]);assert.equal(sim.residentRoadClosureEvidence.checks,checks);
 const saved=tick+TIME_SCALE;sim.stepResidentFocus(saved,far);
 assert.equal(sim.residentRoadClosureEvidence.checks,checks);
 assert.deepEqual(sim.projectedResidentByCode(code)?.position,held.position);
 const receipt=sim.residentFocusCheckpoint(campaign);assert.ok(receipt);
 assert.equal(receipt.version,"resident-focus-checkpoint-v3");const row=receipt.walks.find(w=>w.code===code)!;
 assert.deepEqual(row.pendingRoadEdges,[],"accepted open owner differs from the retained applied closure");
 assert.equal(writes,2);
 const restore=new LazySimulation();assert.ok(restore.configureResidentRoadClosures(campaign,storage));
 assert.ok(restore.restoreResidentFocusCheckpoint(campaign,JSON.parse(JSON.stringify(receipt)),saved));
 assert.deepEqual(restore.projectedResidentByCode(code),sim.projectedResidentByCode(code));
 assert.deepEqual(restore.residentFocusCheckpoint(campaign),receipt);assert.equal(restore.residentRoadClosureEvidence.checks,0);
 const corrupt=JSON.parse(JSON.stringify(receipt));corrupt.walks[0].pendingRoadEdges=[f.edge.entity];
 const reject=new LazySimulation();assert.ok(reject.configureResidentRoadClosures(campaign,storage));
 assert.equal(reject.restoreResidentFocusCheckpoint(campaign,corrupt,saved),false);
 assert.equal(reject.residentFocusWalkCount,0);
 for(const host of [sim,restore]){host.stepResidentFocus(saved,camera);host.stepResidentFocus(saved+TIME_SCALE,camera);}
 assert.equal(restore.residentRoadClosureEvidence.checks,1);assert.equal(sim.residentRoadClosureEvidence.checks,checks+1);
 assert.deepEqual(restore.projectedResidentByCode(code),sim.projectedResidentByCode(code));
 assert.equal(restore.projectedResidentByCode(code)?.grounded,true);
 assert.notDeepEqual(restore.projectedResidentByCode(code)?.position,held.position);
 assert.equal(writes,2,"restoration and reevaluation never write the world closure");
});

test("ordinary carried walker can save a remote owner mutation without replaying an unobserved intervention",()=>{
 const f=fixture(),{tick,resident,selection}=f,code=resident.code;
 const campaign=createCampaign(1791362909000,WORLD_SEED),rows=new Map<string,string>();let writes=0;
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem(k:string,v:string){writes++;rows.set(k,v)},removeItem(k:string){writes++;rows.delete(k)}};
 const camera={x:resident.x,z:resident.z,yaw:0,halfHeight:45/mpu,aspect:1.5,entryBufferM:18,exitBufferM:24},far={...camera,x:camera.x+10000/mpu};
 const sim=new LazySimulation();assert.ok(sim.configureResidentRoadClosures(campaign,storage));
 sim.stepResidentFocus(tick,camera,[code]);const ordinary=sim.residentFocusCheckpoint(campaign);assert.equal(ordinary?.version,"resident-focus-checkpoint-v2");
 sim.stepResidentFocus(tick,far);const saved=tick+1;sim.stepResidentFocus(saved,far);const checks=sim.residentRoadClosureEvidence.checks;
 assert.equal(sim.setResidentRoadClosure(selection,true,true).status,"saved");
 assert.equal(sim.residentRoadClosureEvidence.checks,checks);
 const receipt=sim.residentFocusCheckpoint(campaign);assert.ok(receipt);assert.equal(receipt.version,"resident-focus-checkpoint-v3");
 const row=receipt.walks.find(w=>w.code===code)!;assert.equal(row.roadHistory,undefined);assert.deepEqual(row.pendingRoadEdges,[f.edge.entity]);
 const restore=new LazySimulation();assert.ok(restore.configureResidentRoadClosures(campaign,storage));
 assert.ok(restore.restoreResidentFocusCheckpoint(campaign,JSON.parse(JSON.stringify(receipt)),saved));
 assert.deepEqual(restore.projectedResidentByCode(code),sim.projectedResidentByCode(code));
 assert.deepEqual(restore.residentFocusCheckpoint(campaign),receipt);assert.equal(restore.residentRoadClosureEvidence.checks,0);
 const invalid=JSON.parse(JSON.stringify(receipt));invalid.walks[0].pendingRoadEdges=[f.edge.entity+"-forged"];
 const reject=new LazySimulation();assert.ok(reject.configureResidentRoadClosures(campaign,storage));assert.equal(reject.restoreResidentFocusCheckpoint(campaign,invalid,saved),false);
 assert.equal(reject.restoreResidentFocusCheckpoint(campaign,ordinary,saved),false,"legacy receipt lacks proof of the actual mutable owner state");
 for(const host of [sim,restore])host.stepResidentFocus(saved,camera);
 assert.equal(restore.residentRoadClosureEvidence.checks,1);assert.equal(sim.residentRoadClosureEvidence.checks,checks+1);
 assert.deepEqual(sim.projectedResidentByCode(code),restore.projectedResidentByCode(code));
 const held=restore.residentFocusCheckpoint(campaign);assert.ok(held?.walks[0].roadHistory?.length);assert.equal(held?.walks[0].roadBase?.tick,saved);
 const again=new LazySimulation();assert.ok(again.configureResidentRoadClosures(campaign,storage));assert.ok(again.restoreResidentFocusCheckpoint(campaign,JSON.parse(JSON.stringify(held)),saved));
 assert.deepEqual(again.projectedResidentByCode(code),restore.projectedResidentByCode(code));assert.equal(writes,1);
});

test("a real checked but noncrossing native closure retains no fabricated route change",()=>{
 const f=fixture(),{place,tick,resident,leg,project}=f,code=resident.code;
 const plan={owner:place.code,streets:settlementExteriorFor(place).streets};
 const path=residentFocusRoute(place,leg),remaining=path.remaining(path.start);
 let other: typeof f.selection|undefined;
 for(const street of plan.streets)for(let segment=0;segment+1<street.points.length;segment++){
   const candidate={owner:place.code,streetId:street.id,segment},edge=nativeStreetEdge(WORLD_SEED,plan,candidate);if(!edge)continue;
   const permits=nativeStreetClosureAllows(edge,project);if(remaining.slice(1).every((p,i)=>permits(remaining[i],p))){other=candidate;break;}
 }
 assert.ok(other,"bounded native plan contains a noncrossing street");
 const campaign=createCampaign(1791362909000,WORLD_SEED),rows=new Map<string,string>();
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem(k:string,v:string){rows.set(k,v)},removeItem(k:string){rows.delete(k)}};
 const sim=new LazySimulation();assert.ok(sim.configureResidentRoadClosures(campaign,storage));
 const camera={x:resident.x,z:resident.z,yaw:0,halfHeight:45/mpu,aspect:1.5,entryBufferM:18,exitBufferM:24};
 sim.stepResidentFocus(tick,camera,[code]);const before=sim.projectedResidentByCode(code);
 const counters=sim.residentRoadClosureEvidence;
 assert.equal(sim.setResidentRoadClosure(other,true,true).status,"saved");
 assert.deepEqual(sim.projectedResidentByCode(code),before);
 assert.equal(sim.residentRoadClosureEvidence.replans,counters.replans);assert.equal(sim.residentRoadClosureEvidence.holds,counters.holds);
 const receipt=sim.residentFocusCheckpoint(campaign);assert.ok(receipt);assert.equal(receipt.version,"resident-focus-checkpoint-v3");
 const row=receipt.walks.find(w=>w.code===code)!;assert.ok(row.roadHistory?.some(e=>e.edges.length>0&&e.outcome==="unchanged"));
 const restore=new LazySimulation();assert.ok(restore.configureResidentRoadClosures(campaign,storage));
 assert.ok(restore.restoreResidentFocusCheckpoint(campaign,JSON.parse(JSON.stringify(receipt)),tick));
 assert.deepEqual(restore.projectedResidentByCode(code),before);assert.deepEqual(restore.residentFocusCheckpoint(campaign),receipt);
 assert.equal(restore.residentRoadClosureEvidence.checks,0);assert.equal(restore.residentRoadClosureEvidence.replans,0);assert.equal(restore.residentRoadClosureEvidence.holds,0);
});

test("accepted real owner mutation and native carried checkpoint can recover a crash between independent keys",()=>{
 const f=fixture(),{place,tick,resident,selection}=f,code=resident.code;
 const campaign=createCampaign(1791362909000,WORLD_SEED),rows=new Map<string,string>(),touched=new Set<string>();
 const focusKey=residentFocusStorageKey(campaign,WORLD_FOUNDATION_VERSION),journalKey=roadFocusJournalKey(campaign,WORLD_FOUNDATION_VERSION),
   ownerKey=roadClosureOwnerStorageKey(campaign.id,campaign.seed,place.code)!;
 let drop:string|undefined;
 const base={getItem(k:string){touched.add(k);return rows.get(k)??null;},
   setItem(k:string,v:string){touched.add(k);if(drop!==k)rows.set(k,v);},
   removeItem(k:string){touched.add(k);if(drop!==k)rows.delete(k);}};
 const tx=createRoadFocusTransaction(base,campaign,WORLD_FOUNDATION_VERSION);assert.equal(tx.recover(),"empty");
 const save=focusCheckpointStore(tx.port,campaign,WORLD_FOUNDATION_VERSION);assert.equal(save.load().kind,"empty");
 const sim=new LazySimulation();assert.ok(sim.configureResidentRoadClosures(campaign,tx.port));
 const camera={x:resident.x,z:resident.z,yaw:0,halfHeight:45/mpu,aspect:1.5,entryBufferM:18,exitBufferM:24};
 sim.stepResidentFocus(tick,camera,[code]);assert.equal(save.save(sim.residentFocusCheckpoint(campaign)!),"saved");
 const original=rows.get(focusKey);assert.ok(original);
 assert.ok(tx.begin(place.code));assert.equal(sim.setResidentRoadClosure(selection,true,true).status,"saved");
 const held=sim.projectedResidentByCode(code),receipt=sim.residentFocusCheckpoint(campaign);assert.ok(receipt?.walks[0].roadHistory);
 assert.equal(save.save(receipt),"saved");assert.equal(rows.get(focusKey),original);assert.equal(rows.has(ownerKey),false);
 drop=focusKey;assert.equal(tx.commit(),"pending"); // journal durable, owner saved, focus write silently dropped
 assert.ok(rows.has(journalKey));assert.ok(rows.has(ownerKey));assert.equal(rows.get(focusKey),original);
 assert.equal(tx.begin(place.code),false);
 const validMap=new Map(rows);
 // Foreign divergence is different from a recoverable lag; no overwrite.
 rows.set(focusKey,"foreign");drop=undefined;touched.clear();
 const refused=createRoadFocusTransaction(base,campaign,WORLD_FOUNDATION_VERSION);assert.equal(refused.recover(),"refused");
 assert.equal(rows.get(focusKey),"foreign");assert.ok(rows.has(journalKey));assert.deepEqual([...touched].sort(),[focusKey,journalKey,ownerKey].sort());
 rows.clear();for(const [k,v] of validMap)rows.set(k,v);
 touched.clear();const recovered=createRoadFocusTransaction(base,campaign,WORLD_FOUNDATION_VERSION);assert.equal(recovered.recover(),"saved");
 assert.equal(rows.has(journalKey),false);assert.deepEqual([...touched].sort(),[focusKey,journalKey,ownerKey].sort());
 const store=focusCheckpointStore(recovered.port,campaign,WORLD_FOUNDATION_VERSION),loaded=store.load();assert.equal(loaded.kind,"found");
 const restored=new LazySimulation();assert.ok(restored.configureResidentRoadClosures(campaign,recovered.port));
 assert.ok(loaded.kind==="found"&&restored.restoreResidentFocusCheckpoint(campaign,loaded.receipt,tick));
 assert.deepEqual(restored.projectedResidentByCode(code),held);assert.deepEqual(restored.residentFocusCheckpoint(campaign),receipt);
 assert.equal(restored.residentRoadClosureEvidence.checks,0);
 // The reversible open event follows the same bounded pair authority.
 assert.ok(recovered.begin(place.code));assert.equal(restored.setResidentRoadClosure(selection,false,true).status,"saved");
 const reopened=restored.residentFocusCheckpoint(campaign);assert.ok(reopened);assert.equal(store.save(reopened),"saved");
 assert.equal(recovered.commit(),"saved");assert.equal(rows.has(ownerKey),false);assert.equal(rows.has(journalKey),false);
});
