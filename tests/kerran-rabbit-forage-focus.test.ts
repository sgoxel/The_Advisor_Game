import test from "node:test";
import assert from "node:assert/strict";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});

test("one existing Kerran rabbit follows the certified lane, not the arrival clock",async()=>{
 const {WORLD_SEED}=await import("../src/config.ts");
 const {tickAtLocalTime,localSecondOfDay}=await import("../src/clock.ts");
 const {deriveRabbitForagePilotRoute,KERRAN_RABBIT_WARREN,KERRAN_RABBIT_FORAGE_OWNER}=await import("../src/rabbit-forage-pilot-route.ts");
 const {rabbitSiteAt,seededRabbitWarrenAt}=await import("../src/world-rabbit-warrens.ts");
 const {wildlifeLegOutsideIntercityRoad}=await import("../src/world-core.ts");
 const {WOLF_ROUTE_RADIUS_M}=await import("../src/wild-wolf-pack.ts");
 const {rabbitAtForagePortion,rabbitForageIntentAt,rabbitForageStateAt,rabbitStateOnCertifiedRoute}=await import("../src/rabbit-forage-state.ts");
 const {trackRabbitForage}=await import("../src/rabbit-forage-focus.ts");
 const {CANONICAL_PLANET_RADIUS,greatCircleDistance,normalizeLongitude}=await import("../src/planet.ts");
 assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
 const w=seededRabbitWarrenAt(KERRAN_RABBIT_WARREN);
 assert.equal(w?.rabbits.length,3);
 assert.ok(w);
 const rabbit=w.rabbits.find(m=>m.code===KERRAN_RABBIT_FORAGE_OWNER);
 assert.ok(rabbit);
 const route=deriveRabbitForagePilotRoute(rabbit,w.territory,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,WOLF_ROUTE_RADIUS_M));
 assert.ok(route);
 const start=tickAtLocalTime(2,16*3600-300,rabbit.position.lon);
 const tick=Array.from({length:601},(_,i)=>start+i).find(t=>{
   const plan=rabbitForageIntentAt(rabbit,route,t);
   return plan.phase==="outbound"&&plan.portion===0;
 });
 assert.ok(tick!==undefined);
 const p=(position:{lat:number;lon:number})=>({
   eastM:normalizeLongitude(position.lon-rabbit.position.lon)*Math.cos(rabbit.position.lat)*CANONICAL_PLANET_RADIUS,
   northM:(position.lat-rabbit.position.lat)*CANONICAL_PLANET_RADIUS,
 });
 const meters=(pos:{lat:number;lon:number})=>greatCircleDistance(rabbit.position,pos);
 const area={origin:{eastM:0,northM:0},angleRad:0,halfWidthM:8,halfDepthM:8,entryBufferM:2,exitBufferM:3};
 assert.equal(rabbitForageStateAt(rabbit,tick+240).phase,"home","normal Kerran still has no moving certificate");
 assert.equal(meters(rabbitForageStateAt(rabbit,tick+240).position),0);
 assert.equal(rabbitStateOnCertifiedRoute(rabbit,tick+240,route).phase,"feeding");
 const follow=trackRabbitForage(rabbit,route,tick,p);
 const early=follow.step(tick+24,area);
 assert.ok(Math.abs(meters(early.position)-.45)<.001);
 assert.equal(early.phase,"outbound");
 const due=follow.step(tick+240,area);
 assert.equal(due.phase,"outbound","fantasy schedule cannot fake physical arrival");
 assert.ok(Math.abs(meters(due.position)-4.5)<.001);
 const fed=follow.step(tick+400,area);
 assert.equal(fed.phase,"feeding");
 assert.ok(Math.abs(meters(fed.position)-7.5)<.001);
 assert.equal(fed.code,rabbit.code);
 assert.ok(rabbitSiteAt(fed.position).dryNaturalGround);

 const edgeWalk=trackRabbitForage(rabbit,route,tick,p);
 const tip=p(route.knots.at(-1)!);
 const angle=Math.atan2(tip.northM,tip.eastM);
 const mid=p(rabbitAtForagePortion(rabbit,route,1.06/7.5,"outbound").position);
 const edge={origin:mid,angleRad:angle,halfWidthM:.25,halfDepthM:.4,entryBufferM:.8,exitBufferM:.9};
 const entered=edgeWalk.step(tick+1,edge);
 assert.ok(Math.abs(meters(entered.position)-(.01+(1/24-.01/.75)*.45))<.001);
 assert.deepEqual(edgeWalk.step(tick+1),entered);
 const left=edgeWalk.step(tick+25);
 assert.ok(Math.abs(meters(left.position)-meters(entered.position)-.75)<.001);
 assert.equal(left.code,entered.code);
 assert.equal(w.rabbits.find(r=>r.code===rabbit.code),rabbit);
 console.log("KERRAN RABBIT WITNESS",JSON.stringify({tick,localSecond:localSecondOfDay(tick,rabbit.position.lon),position:rabbit.position,code:rabbit.code}));
});
