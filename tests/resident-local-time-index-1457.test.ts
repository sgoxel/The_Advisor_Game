import test from 'node:test';import assert from 'node:assert/strict';
import {createDailyPlanMemo,dailyPlan,personalityFor} from '../src/routines.ts';
import {createResidentLocalTimeIndex,createStandingAreaSchedule,createStandingRosterCache,type ResidentTimeRow} from '../src/resident-local-time-index.ts';
test('daily records reuse identical input; next day, role/traits and accepted advice cannot reuse stale plan',()=>{
 const m=createDailyPlanMemo(4),subject={code:'ADVISOR-0126-ALDERWICK/RESIDENT/9',role:'guard' as const,ageGroup:'adult' as const,guardShift:1 as const},traits={personality:personalityFor(subject.code,subject.role)};
 const first=m.read(subject,traits,126,2);assert.deepEqual(first,dailyPlan(subject,traits,126,2));assert.equal(first,m.read(subject,traits,126,2));assert.equal(m.counts().builds,1);
 assert.deepEqual(m.read(subject,traits,127,3),dailyPlan(subject,traits,127,3));
 assert.deepEqual(m.read(subject,traits,126,2,{destination:'inn'}),dailyPlan(subject,traits,126,2,false,{destination:'inn'}));
 const changed={...traits,personality:{...traits.personality,diligence:.1}};assert.deepEqual(m.read(subject,changed,126,2),dailyPlan(subject,changed,126,2));assert.equal(m.counts().builds,4);assert.ok(Object.isFrozen(first));
});
test('10,000 scheduled records: local exact 12, no examination of other cells; two seeded identity fixtures',()=>{
 for(const seed of ['ADVISOR-0126-ALDERWICK','ADVISOR-0126-KERRAN']){
  const rows:ResidentTimeRow[]=Array.from({length:10000},(_,i)=>({id:`${seed}/${i}`,cell:i<12?'local':`remote-${Math.floor(i/13)}`,start:10,end:20}));
  const index=createResidentLocalTimeIndex(rows),local=index.query(['local','local'],12);
  assert.equal(local.ids.length,12);assert.equal(local.examined,12);assert.equal(local.nodes,1);assert.deepEqual(index.query(['local'],20).ids,[]);assert.equal(index.query(['absent'],12).examined,0);
 }
});
test('mixed overlapping half-open ranges, multiple cells and empty queries match full mathematical reference',()=>{
 const rows:ResidentTimeRow[]=Array.from({length:180},(_,i)=>({id:`n${i%67}`,cell:`c${i%4}`,start:(i*19)%144,end:(i*19)%144+1+(i*7)%28}));const index=createResidentLocalTimeIndex(rows);
 for(let t=0;t<175;t++)for(const cells of [['c0'],['c1','c2'],['c2','c2','c3'],[]]){
  const expected=[...new Set(rows.filter(r=>cells.includes(r.cell)&&r.start<=t&&t<r.end).map(r=>r.id))].sort();assert.deepEqual(index.query(cells,t).ids,expected);
 }
 assert.throws(()=>createResidentLocalTimeIndex([{id:'bad',cell:'x',start:2,end:2}]));assert.throws(()=>index.query(['c1'],NaN));
});


import {characterAdviceChangesSince,createMemoryCharacterStore,eveningAdviceFor,forgetCachedCharacter,neutralState,saveCharacter,setCharacterStore,setEveningPlan} from '../src/character-state.ts';
test('local area: unchanged reads do not rebuild plans; only affected member replays',()=>{
 const calls:number[]=[], start=new Map<number,number>();
 const make=(index:number)=>{calls.push(index);const code='seed/'+index,t=start.get(index)??10;return {code,rows:[{id:code,cell:'area',start:t,end:t+5}]}};
 const area=createStandingAreaSchedule([1,2,3],make,0);
 assert.deepEqual(calls,[1,2,3]);
 for(let i=0;i<3;i++)assert.deepEqual(area.query('area',12).indices,[1,2,3]);
 assert.deepEqual(calls,[1,2,3]);
 area.refresh({revision:1,codes:['remote']},make);
 assert.deepEqual(calls,[1,2,3]);
 start.set(2,20);area.refresh({revision:2,codes:['seed/2','seed/2']},make);
 assert.deepEqual(calls,[1,2,3,2]);assert.deepEqual(area.query('area',12).indices,[1,3]);assert.deepEqual(area.query('area',20).indices,[2]);
 assert.equal(area.revision,2);
});
test('advice revisions track only changed destinations and explicit resets',()=>{
 setCharacterStore(createMemoryCharacterStore());
 try {
  let rev=characterAdviceChangesSince(-1).revision;
  const base=neutralState('npc',1);
  saveCharacter(setEveningPlan(base,'inn',1));
  let change=characterAdviceChangesSince(rev);assert.deepEqual(change.codes,['npc']);rev=change.revision;
  assert.equal(eveningAdviceFor('npc')?.destination,'inn');
  saveCharacter(setEveningPlan({...base,trust:65},'inn',2));
  assert.deepEqual(characterAdviceChangesSince(rev).codes,[]);
  forgetCachedCharacter('npc');change=characterAdviceChangesSince(rev);assert.deepEqual(change.codes,['npc']);rev=change.revision;
  setCharacterStore(createMemoryCharacterStore());
  assert.equal(characterAdviceChangesSince(rev).codes,null);
 } finally {setCharacterStore(undefined);}
});


test("standing roster survives external anchor reset and only actual bounded eviction loses membership",()=>{
 const cache=createStandingRosterCache<object>(2,100),a=Object.freeze({name:"a"}),b=Object.freeze({name:"b"}),c=Object.freeze({name:"c"});
 assert(cache.remember("seed-a/place",a,30));assert(cache.remember("seed-b/place",b,30));assert.equal(cache.read("seed-a/place"),a);
 assert(cache.remember("seed-c/place",c,60));assert.equal(cache.read("seed-b/place"),undefined);assert.equal(cache.read("seed-a/place"),a);assert.equal(cache.read("seed-c/place"),c);
 assert.equal(cache.remember("too-big",{},101),false);assert.deepEqual(cache.stats(),{entries:2,estimatedBytes:90,hits:3,misses:1,evictions:1});
});
