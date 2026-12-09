import assert from "node:assert/strict";
import test from "node:test";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {enuToPosition,greatCircleDistance} from "../src/planet.ts";
import {deriveRabbitForagePilotRoute,FORAGE_CERT_OWNER} from "../src/rabbit-forage-pilot-route.ts";
import {rabbitForageStateAt} from "../src/rabbit-forage-state.ts";
import {rabbitSiteAt,seededRabbitWarrenAt} from "../src/world-rabbit-warrens.ts";
import {wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";

test("unchanged home IDs, movements are deterministic and unproved routes stay put",()=>{
 const w=seededRabbitWarrenAt({lon:-3.036333503656097,lat:.6626764002659757});assert.ok(w);
 const actor=w.rabbits.find(r=>r.code===FORAGE_CERT_OWNER);assert.ok(actor);
 const route=deriveRabbitForagePilotRoute(actor,w.territory,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,.65));
 assert.ok(route);
 assert.equal(deriveRabbitForagePilotRoute(actor,w.territory,rabbitSiteAt,()=>false),null);
 const cert={seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,code:actor.code,route};
 const state=(t:number)=>rabbitForageStateAt(actor,t,cert);
 const planned=[[231195,0,"home"],[231316,3.75,"outbound"],[231436,7.5,"feeding"],[241876,3.75,"inbound"],[241996,0,"home"]] as const;
 for(const [tick,metres,phase] of [...planned].reverse()){
  assert.ok(Math.abs(greatCircleDistance(state(tick).position,actor.position)-metres)<.001);
  assert.equal(state(tick).phase,phase);
  assert.equal(state(tick).code,actor.code);
  assert.deepEqual(rabbitForageStateAt(actor,tick,null).position,actor.position);
  assert.deepEqual(rabbitForageStateAt(actor,tick,{...cert,foundation:"wrong"}).position,actor.position);
  for(const other of w.rabbits.filter(r=>r!==actor))assert.deepEqual(rabbitForageStateAt(other,tick,cert).position,other.position);
 }
 const rounded={...actor,position:{...actor.position,lat:actor.position.lat+Number.EPSILON,
   elevation:actor.position.elevation+5e-13}};
 const shifted={...actor,position:enuToPosition({east:.001,north:0,up:0},actor.position)};
 assert.equal(rabbitForageStateAt(rounded,231436,cert).phase,"feeding");
 assert.equal(rabbitForageStateAt(shifted,231436,cert).phase,"home");
 assert.equal((state(241876).yaw-state(231316).yaw+360)%360,180);
 assert.deepEqual(state(241996).position,actor.position);
});
