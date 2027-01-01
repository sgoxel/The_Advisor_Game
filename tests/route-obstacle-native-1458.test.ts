/** Run separately under ALDERWICK and KERRAN global seed. This validates the
 * event identity against actual generated street plans, not NPC movement. */
import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED} from "../src/config.ts";
import {villages} from "../src/geography.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {createRouteObstacleEvents,nativeStreetEdge} from "../src/route-obstacle-delta.ts";
import {LivingActiveRouteDependencies} from "../src/living-route-admission.ts";
import {NativeStreetRouteDependencies,nativeStreetRouteLookup,nativeStreetClosureAllows} from "../src/native-street-route-dependencies.ts";
import {offsetForSource,residentLocalRouteAvoidingNativeClosure} from "../src/simulation.ts";
test("two real settlement street owners: one closure/reopen, exact edge, only admitted dependency invalidated",()=>{
 const places=villages.slice(0,2);assert.equal(places.length,2);
 const plans=new Map(places.map(p=>[p.code,{owner:p.code,streets:settlementExteriorFor(p).streets}]));
 const selected=places.map(p=>{const plan=plans.get(p.code)!;for(const street of plan.streets)for(let segment=0;segment+1<street.points.length;segment++){
  const selection={owner:p.code,streetId:street.id,segment},edge=nativeStreetEdge(WORLD_SEED,plan,selection);
  if(edge)return {selection,edge};
 }throw Error("no native street edge");});
 assert.notEqual(selected[0].edge.entity,selected[1].edge.entity);
 let reads=0,writes=0,lookups=0;const rows=new Map<string,string>(),storage={
  getItem(k:string){reads++;return rows.get(k)??null},
  setItem(k:string,v:string){writes++;rows.set(k,v)},
  removeItem(k:string){writes++;rows.delete(k)}
 };
 const deps=new LivingActiveRouteDependencies(),events=createRouteObstacleEvents("native-road-test",WORLD_SEED,storage,id=>{lookups++;return plans.get(id)},deps);
 const index=new NativeStreetRouteDependencies(deps);
 for(let i=0;i<places.length;i++){
  const place=places[i],edge=selected[i].edge,project=(p:{x:number;z:number})=>offsetForSource(place,p.x,p.z),
    lookup=nativeStreetRouteLookup(WORLD_SEED,plans.get(place.code)!,project);
  assert.ok(lookup(project(edge.from),project(edge.to)).includes(edge.entity));
  index.register(i===0?"first-active":"second-active",[project(edge.from),project(edge.to)],0,lookup);
 }

 assert.deepEqual(events.set(selected[0].selection,true,true).routes,["first-active"]);
 assert.equal(lookups,1);assert.equal(writes,1);assert.equal(rows.size,1);
 assert.equal(events.set(selected[0].selection,true,true).status,"unchanged");assert.equal(writes,1);
 assert.equal(events.read(selected[0].selection).state,"blocked");assert.equal(events.read(selected[1].selection).state,"open");
 assert.deepEqual(events.set(selected[1].selection,true,true).routes,["second-active"]);
 assert.equal(events.set(selected[0].selection,false,true).status,"saved");assert.equal(rows.size,1);
 assert.equal(events.read(selected[0].selection).state,"open");assert.equal(events.read(selected[1].selection).state,"blocked");
 const restored=createRouteObstacleEvents("native-road-test",WORLD_SEED,storage,id=>{lookups++;return plans.get(id)},new LivingActiveRouteDependencies());
 const priorReads=reads,priorLookups=lookups;
 assert.equal(restored.ownerState(places[0].code).state,"open");assert.equal(lookups,priorLookups);
 const exact=restored.ownerState(places[1].code);assert.equal(exact.state,"blocked");assert.deepEqual(exact.edges.map(e=>e.entity),[selected[1].edge.entity]);
 assert.equal(restored.ownerState(places[1].code),exact);assert.equal(reads,priorReads+2);assert.equal(lookups,priorLookups+1);
 console.log(JSON.stringify({seed:WORLD_SEED,edges:selected.map(s=>s.edge.entity),reads,writes,lookups}));
});

test("real street closure filters only a proven obstructed native route, never fabricates arrival",()=>{
 const witnesses=[];
 for(const place of villages.slice(0,2)){
  const plan={owner:place.code,streets:settlementExteriorFor(place).streets};
  const project=(p:{x:number;z:number})=>offsetForSource(place,p.x,p.z);
  let checked=0,found=false;
  outer:for(const street of plan.streets)for(let segment=0;segment+1<street.points.length;segment++){
   const selection={owner:place.code,streetId:street.id,segment},edge=nativeStreetEdge(WORLD_SEED,plan,selection);
   if(!edge)continue;if(++checked>8)break outer;
   const from=project(edge.from),to=project(edge.to),r=residentLocalRouteAvoidingNativeClosure(place,from,to,selection);
   if(r.status!=="rerouted"&&r.status!=="blocked")continue;
   const allow=nativeStreetClosureAllows(edge,project);
   if(r.path){
    assert.deepEqual(r.path[0],from);assert.deepEqual(r.path.at(-1),to);
    assert.ok(r.path.slice(1).every((p,i)=>allow(r.path![i],p)));
   }else assert.equal(r.status,"blocked");
   const repeated=residentLocalRouteAvoidingNativeClosure(place,from,to,selection);assert.deepEqual(repeated,r);
   witnesses.push({owner:place.code,edge:edge.entity,status:r.status,points:r.path?.length??0});found=true;break outer;
  }
  assert.ok(found,"bounded actual street edges must exercise real closure of a valid baseline route");
 }
 assert.equal(witnesses.length,2);
 console.log(JSON.stringify({seed:WORLD_SEED,witnesses}));
});
