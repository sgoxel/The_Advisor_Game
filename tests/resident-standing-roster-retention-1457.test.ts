import test from 'node:test';
import assert from 'node:assert/strict';
import {cities,villages} from '../src/geography.ts';
import {tickAtLocalTime} from '../src/clock.ts';
import {LazySimulation,residentFoundationAt,residentStandingRosterCacheEvidence,natureSites,residentNatureCatalogCacheEvidence} from '../src/simulation.ts';
import {CANONICAL_METRES_PER_SOURCE_UNIT} from '../src/planet.ts';
test('actual local NPC query reuses immutable roster after transient geometry anchors age out',()=>{
 const place=cities[0],sim=new LazySimulation();assert(place);sim.setFocus(place);sim.tick=tickAtLocalTime(86,15*3600,place.canonicalPosition.lon);
 const half=160/CANONICAL_METRES_PER_SOURCE_UNIT,radius=200/CANONICAL_METRES_PER_SOURCE_UNIT;
 const view={x:place.x,z:place.z,yaw:0,halfWidth:half,halfDepth:half};
 const query=()=>sim.focusedResidents(place.x,place.z,radius,24,undefined,true,undefined,undefined,()=>{},{evaluations:96,viewport:view}).map(r=>[r.code,r.x,r.z,r.route,r.activity,r.indoors,r.grounded]);
 const before=residentStandingRosterCacheEvidence(),a=query(),cold=residentStandingRosterCacheEvidence();assert(cold.builds>before.builds,'actual city query must build a roster');
 const originalNature=natureSites(place);const natureCold=residentNatureCatalogCacheEvidence();assert(natureCold.builds>0);assert(Object.isFrozen(originalNature)&&Object.isFrozen(originalNature.fishing));
 // Construct only the transient foundation/anchor for other settlements; no all-population schedule scan.
 for(const v of villages.slice(0,24))residentFoundationAt(v,0);
 const natureMiddle=residentNatureCatalogCacheEvidence(),restoredNature=natureSites(place),natureWarm=residentNatureCatalogCacheEvidence();
 assert.equal(restoredNature,originalNature,"actual verified catalogue survives transient anchor eviction");
 assert.equal(natureWarm.builds,natureMiddle.builds);assert.equal(natureWarm.hits,natureMiddle.hits+1);
 const middle=residentStandingRosterCacheEvidence(),b=query(),warm=residentStandingRosterCacheEvidence();
 assert.deepEqual(a,b);assert.equal(warm.builds,middle.builds,'same retained roster must not regenerate');assert(warm.hits>middle.hits,'actual lookup must restore retained roster after anchor eviction');
});
