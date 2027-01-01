import test from "node:test";
import assert from "node:assert/strict";
import {createRouteObstacleEvents,nativeStreetEdge,historicalOwnerClosures} from "../src/route-obstacle-delta.ts";
import {LivingActiveRouteDependencies} from "../src/living-route-admission.ts";
test("one accepted owned road segment closure invalidates only registered active routes; reopen is sparse",()=>{
 const rows=new Map<string,string>();let writes=0,reads=0,resolves=0;
 const storage={getItem(k:string){reads++;return rows.get(k)??null},setItem(k:string,v:string){writes++;rows.set(k,v)},removeItem(k:string){writes++;rows.delete(k)}};
 const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/fixture-a",other=seed+"/fixture-b",streets=[{id:"MAIN",points:[{x:0,z:0},{x:1,z:0},{x:2,z:0}]}];
 const active=new LivingActiveRouteDependencies(),event=createRouteObstacleEvents("campaign",seed,storage,id=>{resolves++;return id===owner||id===other?{owner:id,streets}:undefined},active);
 const a={owner,streetId:"MAIN",segment:0},b={owner,streetId:"MAIN",segment:1},c={owner:other,streetId:"MAIN",segment:0};
 const ea=nativeStreetEdge(seed,{owner,streets},a)!,eb=nativeStreetEdge(seed,{owner,streets},b)!;
 active.register("walking-a",[ea.entity]);active.register("walking-b",[eb.entity]);active.register("walking-both",[ea.entity,eb.entity]);
 assert.equal(event.set(a,true,false).status,"refused");assert.equal(resolves,0);assert.equal(writes,0);assert.equal(reads,0);
 const result=event.set(a,true,true);assert.equal(result.status,"saved");assert.deepEqual(result.routes,["walking-a","walking-both"]);assert.equal(result.examined,1);
 assert.equal(event.set(a,true,true).status,"unchanged");assert.equal(writes,1);
 assert.equal(event.read(a).state,"blocked");assert.equal(event.read(b).state,"open");assert.equal(event.read(c).state,"open");
 assert.deepEqual(event.set(b,true,true).routes,["walking-b"]);assert.equal(rows.size,1);
 assert.equal(event.set(a,false,true).status,"saved");assert.equal(event.read(a).state,"open");assert.equal(event.read(b).state,"blocked");assert.equal(rows.size,1);
 assert.equal(event.set(a,false,true).status,"unchanged");assert.equal(rows.size,1);
});
test("wrong owner, unknown segment, duplicate street and changed native geometry cannot reuse a closure",()=>{
 const seed="ADVISOR-0126-KERRAN",owner=seed+"/fixture",selection={owner,streetId:"MAIN",segment:0},rows=new Map<string,string>();
 let plan={owner,streets:[{id:"MAIN",points:[{x:0,z:0},{x:1,z:0}]}]};
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>{rows.set(k,v)},removeItem:(k:string)=>{rows.delete(k)}};
 const events=createRouteObstacleEvents("campaign",seed,storage,id=>id===owner?plan:undefined,new LivingActiveRouteDependencies());
 assert.equal(events.set(selection,true,true).status,"saved");
 assert.equal(events.read({...selection,segment:99}).state,"invalid");
 assert.equal(events.set({...selection,owner:"wrong"},true,true).status,"refused");
 plan={...plan,streets:[{id:"MAIN",points:[{x:0,z:0},{x:1.1,z:0}]}]};
 assert.equal(events.read(selection).state,"open");
 plan={...plan,streets:[plan.streets[0],plan.streets[0]]};assert.equal(events.read(selection).state,"invalid");
 assert.equal(rows.size,1);
});

test("lazy sparse owner snapshot survives a new host and does not enumerate unrelated streets",()=>{
 const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/alpha",remote=seed+"/remote",rows=new Map<string,string>();
 const plan={owner,streets:[{id:"MAIN",points:[{x:0,z:0},{x:1,z:0},{x:2,z:0}]}]};
 let reads=0,resolves=0,writes=0;const storage={getItem(k:string){reads++;return rows.get(k)??null},setItem(k:string,v:string){writes++;rows.set(k,v)},removeItem(k:string){writes++;rows.delete(k)}};
 const host=()=>createRouteObstacleEvents("campaign",seed,storage,id=>{resolves++;return id===owner?plan:undefined},new LivingActiveRouteDependencies());
 const a={owner,streetId:"MAIN",segment:0},b={owner,streetId:"MAIN",segment:1};
 const first=host();assert.equal(first.ownerState(remote).state,"open");assert.equal(resolves,0);assert.equal(reads,1);
 assert.equal(first.ownerState(remote).state,"open");assert.equal(reads,1);assert.equal(writes,0);
 assert.equal(first.set(a,true,true).status,"saved");assert.equal(first.set(b,true,true).status,"saved");assert.equal(rows.size,1);
 const fresh=host(),r0=reads,p0=resolves;
 const closed=fresh.ownerState(owner);assert.equal(closed.state,"blocked");assert.equal(closed.edges.length,2);assert.equal(reads,r0+1);assert.equal(resolves,p0+1);
 assert.equal(fresh.ownerState(owner),closed);assert.equal(reads,r0+1);assert.equal(resolves,p0+1);
 assert.equal(fresh.set(a,false,true).status,"saved");assert.equal(fresh.ownerState(owner).state,"blocked");assert.equal(fresh.ownerState(owner).edges[0].segment,1);
 assert.equal(fresh.set(b,false,true).status,"saved");assert.equal(rows.size,0);assert.equal(fresh.ownerState(owner).state,"open");
});

test("actor history resolves only exact bounded native owner edge identities, without mutating storage",()=>{
 const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/history",other=seed+"/other";
 let plan={owner,streets:[{id:"MAIN",points:[{x:0,z:0},{x:1,z:0},{x:2,z:0}]}]};
 const a=nativeStreetEdge(seed,plan,{owner,streetId:"MAIN",segment:0})!,
       b=nativeStreetEdge(seed,plan,{owner,streetId:"MAIN",segment:1})!;
 let resolves=0;
 const resolve=(id:string)=>{resolves++;return id===owner?plan:undefined};
 const read=(v:unknown)=>historicalOwnerClosures(seed,owner,v,resolve);
 assert.deepEqual(read([]),{state:"open",edges:[]});assert.equal(resolves,0);
 assert.equal(read([a.entity,a.entity]),undefined);
 assert.equal(read([b.entity,a.entity]),undefined);
 assert.equal(read([other+a.entity.slice(owner.length)]),undefined);
 assert.equal(read([a.entity.replace("SEGMENT/0","SEGMENT/999")]),undefined);
 assert.equal(read([a.entity+".malformed"]),undefined);
 assert.deepEqual(read([a.entity,b.entity]),{state:"blocked",edges:[a,b]});
 const prior=resolves;
 assert.equal(read(new Array(25).fill(a.entity)),undefined);assert.equal(resolves,prior);
 plan={...plan,streets:[{id:"MAIN",points:[{x:0,z:0},{x:1.1,z:0},{x:2,z:0}]}]};
 assert.equal(read([a.entity]),undefined,"changed native geometry invalidates saved actor history");
});
