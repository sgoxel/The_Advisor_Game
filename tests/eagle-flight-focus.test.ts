import assert from "node:assert/strict";
import test from "node:test";
import {localDayIndex,localSecondOfDay,TIME_SCALE} from "../src/clock.ts";
import {kerranEagleCertificate as cert} from "../src/eagle-kerran-certificate.ts";
import {eagleDistanceAtPhase,eagleNativePhaseAt,eaglePhaseAtDistance,eagleRidgeLoop,eagleSoaringStart,
  highlandEagleAt,highlandEagleFromVerifiedRoute} from "../src/highland-eagle.ts";
import {OBSERVED_EAGLE_CONTACT_MPS,OBSERVED_EAGLE_SOAR_MPS,trackEagleFlight} from "../src/eagle-flight-focus.ts";
import {greatCircleDistance,sourceToLonLat} from "../src/planet.ts";
import {advanceFocusRoute,metricCursorAt,prepareMetricRoute,type FocusFootprint} from "../src/focus-locomotion.ts";

const contact={...sourceToLonLat(cert.x,cert.z),elevation:cert.baseM+cert.datumM};
const eagle=highlandEagleFromVerifiedRoute({id:cert.cliffId,contact,terrain:"cliff",insideSettlement:false,
  ledgeId:cert.supportTile+"/native-ground",openBearing:cert.bearing},eagleRidgeLoop(cert.bearing),cert.seed,cert.generation);
const day=86400,start=day-localSecondOfDay(day,contact.lon)+eagleSoaringStart(eagle,localDayIndex(day,contact.lon));
assert.equal(eagleNativePhaseAt(eagle,start),0);
const full:FocusFootprint={origin:{eastM:0,northM:0},angleRad:0,halfWidthM:145,halfDepthM:145,entryBufferM:18,exitBufferM:24};
const position=(b:ReturnType<typeof trackEagleFlight>)=>b.read().position;
const metres=(a:typeof contact,b:typeof contact)=>Math.hypot(greatCircleDistance(a,b),b.elevation-a.elevation);
const almost=(a:number,b:number,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,`Expected ${b} ± ${tol}, got ${a}`);

test("native phase inversion retains accelerated launch and decelerated landing",()=>{
  for(let k=0;k<=480;k++)almost(eaglePhaseAtDistance(eagle,eagleDistanceAtPhase(eagle,k/10)),k/10);
  almost(eagleDistanceAtPhase(eagle,2),4*eagleDistanceAtPhase(eagle,1));
  const end=eagle.routeDistances.at(-1)!;
  almost(end-eagleDistanceAtPhase(eagle,46),4*(end-eagleDistanceAtPhase(eagle,47)));
});
test("out of focus, all 150 stock tick positions and repeat are exact",()=>{
  const bird=trackEagleFlight(eagle,start-1);
  assert.equal(bird.footprint({x:cert.x+1000,z:cert.z,shape:full}),undefined);
  for(let t=start-1;t<=start+151;t++){bird.step(t);assert.deepEqual(bird.read(),highlandEagleAt(eagle,t));}
});
test("contact advances 5 and soaring 11 metres per real second along the certified arc",()=>{
  const bird=trackEagleFlight(eagle,start);
  bird.step(start+TIME_SCALE,full);
  assert.equal(bird.read().action,"takeoff");
  almost(metres(contact,position(bird)),OBSERVED_EAGLE_CONTACT_MPS,.001);
  const mid=trackEagleFlight(eagle,start+7),p=position(mid);
  assert.equal(mid.read().action,"soar");
  mid.step(start+8,full);
  almost(metres(p,position(mid)),OBSERVED_EAGLE_SOAR_MPS/TIME_SCALE,.001);
});
test("focus exit resumes exact native acceleration from the last actual point",()=>{
  const bird=trackEagleFlight(eagle,start);
  bird.step(start+TIME_SCALE,full);
  const p=position(bird);bird.step(start+TIME_SCALE);assert.deepEqual(position(bird),p);
  bird.step(start+TIME_SCALE+1);
  almost(metres(contact,position(bird)),eagleDistanceAtPhase(eagle,eaglePhaseAtDistance(eagle,5)+1),.001);
  assert.equal(bird.evidence().insideFocus,false);
});
test("a slowed eagle stays airborne past native arrival then returns to exactly the same eyrie",()=>{
  const bird=trackEagleFlight(eagle,start-1);
  bird.step(start+48,full);
  assert.equal(highlandEagleAt(eagle,start+48).action,"perch");
  assert.equal(bird.read().action,"takeoff");
  const before=bird.read();bird.step(start+48);assert.deepEqual(bird.read(),before);
  bird.step(start+49);assert.notDeepEqual(position(bird),before.position);
  bird.step(start+100);
  assert.deepEqual(position(bird),contact);
  assert.equal(bird.read().ledgeId,eagle.eyrie.ledgeId);
  assert.equal(bird.read().code,eagle.code);
  bird.step(start+150);assert.equal(bird.read().action,"takeoff");
});
test("shared convex buffer splits accelerating far travel at the true entry and exit",()=>{
  const route=prepareMetricRoute([{eastM:0,northM:0},{eastM:10,northM:0}]);
  const footprint:FocusFootprint={origin:{eastM:5,northM:0},angleRad:0,halfWidthM:4,halfDepthM:4,entryBufferM:0,exitBufferM:1,
    planes:[{x:-1,y:0,offsetM:1},{x:1,y:0,offsetM:1},{x:0,y:1,offsetM:3},{x:0,y:-1,offsetM:3}]};
  const law={secondsAt:(_:number,m:number)=>Math.sqrt(m),distanceAt:(_:number,t:number)=>t*t};
  const pace={nearMps:1,farMps:2};
  const cursor=advanceFocusRoute(route,metricCursorAt(route,0),2.5,pace,footprint,law);
  assert.equal(cursor.insideFocus,true);almost(cursor.segmentDistanceM,4.5);
  const beyond=advanceFocusRoute(route,cursor,3,pace,footprint,law);
  assert.equal(beyond.insideFocus,false);almost(beyond.segmentDistanceM,(Math.sqrt(7)+.5)**2);
});
test("a supplied camera missing the entire path runs the native law even without the distant shortcut",()=>{
  const distant:FocusFootprint={...full,origin:{eastM:0,northM:250}};
  const bird=trackEagleFlight(eagle,start-1);
  for(let t=start;t<start+151;t++){
    bird.step(t,distant);
    assert.equal(bird.evidence().insideFocus,false);
    assert.deepEqual(bird.read(),highlandEagleAt(eagle,t));
  }
});
