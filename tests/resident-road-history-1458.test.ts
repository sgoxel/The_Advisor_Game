import test from "node:test";
import assert from "node:assert/strict";
import {decodeResidentRoadHistory,MAX_ROAD_HISTORY_EVENTS} from "../src/resident-road-history.ts";
const owner="ADVISOR-0126-ALDERWICK/native-owner";
const edge=owner+"/STREET/MAIN/SEGMENT/0/%5B0%2C0%2C1%2C0%5D";
const from={segment:0,segmentDistanceM:.25};
const hold={tick:30,from,edges:[edge],operation:"check",outcome:"hold",pending:true};
const replan={tick:31,from,edges:[edge],operation:"check",outcome:"replan",routeStamp:123,pending:false};
const clear={tick:42,from:{segment:1,segmentDistanceM:2},edges:[],operation:"filter",outcome:"unchanged",pending:false};
const decode=(v:unknown)=>decodeResidentRoadHistory(v,owner,20,50);
test("history keeps only actors with mutable-edge observations or changed outcomes",()=>{
 const history=decode([hold,replan,clear]);assert.deepEqual(history,[hold,replan,clear]);
 assert.ok(Object.isFrozen(history)&&Object.isFrozen(history![0].edges)&&Object.isFrozen(history![0].from));
 assert.ok(decode([{...hold,outcome:"unchanged",pending:false}]),"actual checked closure supports unchanged route restoration");
 assert.equal(decode([clear]),undefined);assert.equal(decode([]),undefined);
 assert.equal(decode([replan,hold]),undefined);assert.equal(decode([{...hold,tick:19}]),undefined);
 assert.equal(decode([{...hold,tick:51}]),undefined);
 assert.ok(decode([hold,{...replan,tick:30}]),"closed/admission events can share one tick; order is retained");
});
test("reject malformed, foreign, unsupported and over-limit history before native replay",()=>{
 for(const row of [{...hold,from:{...from,segmentDistanceM:NaN}},{...hold,edges:[edge,edge]},
   {...hold,edges:[edge.replace(owner,owner+"-other")]},{...hold,operation:"wrong"},
   {...hold,routeStamp:123},{...hold,extra:true},{...replan,routeStamp:-1},
   {...replan,routeStamp:undefined},{...clear,pending:true}, {...hold,outcome:"release",operation:"routine"}])
   assert.equal(decode([row]),undefined);
 assert.equal(decode(Array.from({length:MAX_ROAD_HISTORY_EVENTS+1},()=>hold)),undefined);
 const big=Array.from({length:24},(_,i)=>owner+"/STREET/"+String(i).padStart(2,"0")+"/"+ "x".repeat(1900)).sort();
 assert.equal(decode(Array.from({length:4},()=>({...hold,edges:big}))),undefined);
});
