import test from 'node:test';
import assert from 'node:assert/strict';
import {ResidentQueryQueue,RESIDENT_ACTOR_FIRST_LOOK_BUDGET,RESIDENT_ACTOR_SCAN_BUDGET} from '../src/resident-query.ts';
const query={key:'local-view',placeCode:'owner',x:0,z:0,radius:2,limit:8,tick:120,actors:true,actorBudget:RESIDENT_ACTOR_FIRST_LOOK_BUDGET};
const facts=(bounded:boolean)=>({residents:[],query:{settlements:1,candidateResidents:32,evaluatedResidents:32,returnedResidents:0,bounded}});
test('bounded first look at paused same clock sample promotes exactly once within existing local cap',()=>{
 const q=new ResidentQueryQueue(3600,24);q.offer(query);const first=q.take()!;assert.equal(first.actorBudget,32);
 q.offer({...query,actorBudget:160});assert.equal(q.take(),undefined,'no duplicate flight');
 assert.ok(q.complete(first.id,facts(true),120));assert.ok(q.ready);
 assert.equal(q.take(),undefined,'without promotion use existing snapshot');
 q.offer({...query,tick:121,actorBudget:RESIDENT_ACTOR_SCAN_BUDGET});const warm=q.take()!;assert.equal(warm.tick,120);assert.equal(warm.key,first.key);assert.equal(warm.actorBudget,160);
 q.offer({...query,actorBudget:160});assert.equal(q.take(),undefined,'only one flight');
 assert.ok(q.complete(warm.id,facts(true),120));for(let i=0;i<3;i++){q.offer({...query,actorBudget:160});assert.equal(q.take(),undefined,'full budget never repeats at same tick');}
});
test('complete first look, non-actor request and stale view do not trigger refinement',()=>{
 for(const actors of [true,false]){const q=new ResidentQueryQueue(3600,24);q.offer({...query,actors});const f=q.take()!;assert.ok(q.complete(f.id,facts(!actors),120));q.offer({...query,actors,actorBudget:160});assert.equal(q.take(),undefined);}
 const q=new ResidentQueryQueue(3600,24);q.offer(query);const f=q.take()!;q.offer({...query,key:'other'});assert.equal(q.complete(f.id,facts(true),120),false);const fresh=q.take()!;assert.equal(fresh.key,'other');assert.equal(fresh.actorBudget,32);
});
