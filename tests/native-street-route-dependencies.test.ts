import test from "node:test";
import assert from "node:assert/strict";
import {LivingActiveRouteDependencies} from "../src/living-route-admission.ts";
import {nativeStreetRouteLookup,ActiveOwnerRoadRoutes,NativeStreetRouteDependencies,nativeStreetClosureAllows} from "../src/native-street-route-dependencies.ts";
import {nativeStreetEdge} from "../src/route-obstacle-delta.ts";
test("native remaining cursor ownership includes both directions and repeated edges, not nearby connectors",()=>{
 const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/mock",plan={owner,streets:[{id:"A",points:[{x:0,z:0},{x:1,z:0},{x:2,z:0}]}]};
 const project=(p:{x:number;z:number})=>({eastM:p.x,northM:p.z}),p=plan.streets[0].points.map(project),lookup=nativeStreetRouteLookup(seed,plan,project);
 const e0=nativeStreetEdge(seed,plan,{owner,streetId:"A",segment:0})!.entity,e1=nativeStreetEdge(seed,plan,{owner,streetId:"A",segment:1})!.entity;
 assert.deepEqual(lookup(p[1],p[0]),[e0]);
 assert.deepEqual(lookup(p[0],{eastM:1,northM:.00000001}),[]);
 const reverse=new LivingActiveRouteDependencies(),index=new NativeStreetRouteDependencies(reverse);
 let calls=0; index.register("walk",[p[0],p[0],p[1],p[0],p[1],p[2]],0,(a,b)=>{calls++;return lookup(a,b)});
 assert.equal(calls,4);
 index.advance("walk",2);assert.equal(calls,4);
 // A repeated native edge is still ahead after earlier traversal.
 assert.deepEqual(reverse.invalidateChangedEdges([e0]).routes,["walk"]);
 index.remove("walk");
 index.register("walk",[p[0],p[1],p[2]],0,lookup);
 index.advance("walk",1);assert.deepEqual(reverse.invalidateChangedEdges([e0]).routes,[]);
 assert.deepEqual(reverse.invalidateChangedEdges([e1]).routes,["walk"]);
 index.remove("walk");
 calls=0;index.register("different",[p[2],p[1],p[0]],1,(a,b)=>{calls++;return lookup(a,b)});
 assert.equal(calls,1,"no lookup for already traversed prefix");
 assert.deepEqual(reverse.invalidateChangedEdges([e1]).routes,[]);
 assert.deepEqual(reverse.invalidateChangedEdges([e0]).routes,["different"]);
 const duplicate=nativeStreetRouteLookup(seed,{owner,streets:[plan.streets[0],plan.streets[0]]},project);
 assert.deepEqual(duplicate(p[0],p[1]),[],"ambiguous street ownership stays ineligible");
});

test("one closed native street interior blocks exact/partial crossing; shared endpoint and distant path remain legal",()=>{
 const seed="ADVISOR-0126-KERRAN",owner=seed+"/mock",plan={owner,streets:[{id:"A",points:[{x:0,z:0},{x:10,z:0}]}]};
 const edge=nativeStreetEdge(seed,plan,{owner,streetId:"A",segment:0})!,
  p=(eastM:number,northM:number)=>({eastM,northM}),allow=nativeStreetClosureAllows(edge,v=>p(v.x,v.z));
 assert.equal(allow(p(0,0),p(10,0)),false);
 assert.equal(allow(p(10,0),p(0,0)),false);
 assert.equal(allow(p(4,0),p(5,0)),false);
 assert.equal(allow(p(5,-1),p(5,1)),false);
 assert.equal(allow(p(0,0),p(0,1)),true);
 assert.equal(allow(p(10,0),p(11,0)),true);
 assert.equal(allow(p(-2,1),p(12,1)),true);
});

test("accepted owner road closure checks only relevant remaining connector crossings",()=>{
 const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/alpha",other=seed+"/beta";
 const edge=nativeStreetEdge(seed,{owner,streets:[{id:"ROAD",points:[{x:0,z:0},{x:10,z:0}]}]},{owner,streetId:"ROAD",segment:0})!;
 const project=(p:{x:number;z:number})=>({eastM:p.x,northM:p.z}),p=(x:number,z:number)=>project({x,z});
 const rows=new ActiveOwnerRoadRoutes();let unrelated=0,skipped=0;
 rows.register(other,"outside-owner",()=>{unrelated++;return [p(5,-2),p(5,2)]});
 rows.register(owner,"relevant-crossing",()=>[p(5,-2),p(5,2)]);
 rows.register(owner,"already-crossed",()=>[p(5,1),p(5,3)]);
 rows.register(owner,"stationary",()=>undefined);
 rows.register(owner,"remote",()=>{skipped++;return undefined});
 assert.deepEqual(rows.affected(edge,project),{routes:["relevant-crossing"],active:2,segments:2});assert.equal(unrelated,0);assert.equal(skipped,1);
 rows.remove("relevant-crossing");assert.deepEqual(rows.affected(edge,project).routes,[]);
});
