import assert from "node:assert/strict";
import test from "node:test";
import {createCampaign} from "../src/campaign.ts";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {placeResidenceEntry} from "../src/residence-entry-placement.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {MILLWELL_PILOT_ID as interior,MILLWELL_PILOT_SEED as seed,planMillwellLivedIn} from "../src/residence-lived-in-plan.ts";
import {planMillwellPhysicsProps} from "../src/prop-physics-pilot.ts";
import {proveUprightMove,proveUprightCylinderMove} from "./fixtures/prop-upright-move-proof-1396.ts";
const measured={kind:"residence",code:interior,x:-30818.430299504722,z:14953.6824095376,y:22.172753280550335,
 yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3,storeys:1,roomCount:3},
 entranceX:-30818.717943948617,entranceZ:14953.562893101353};
test("packaged actual physics: accepted upright push settles, sparse native measured pose restores and reverses",async t=>{
 const source=residenceInteriorSource(measured,8);assert(source);
 const entry=buildResidenceEntryPlan(seed,source);assert(entry);
 const shell=planResidenceShell(entry,1,3,{homeId:interior,roomCount:3});assert(shell?.roomPlan);
 const room=planMillwellLivedIn(seed,source,entry,shell.roomPlan);assert(room);
 const specs=planMillwellPhysicsProps(seed,interior,room);assert.equal(specs.length,4);
 const placement=placeResidenceEntry(seed,source,entry,measured.y);assert(placement);
 const {halfWidthM,nearM,farM}=room,width=placement.closedLeaf.widthM;
 const scope={campaign:createCampaign(1791362909000,seed).id,seed,interior,specs,
  halfWidthM,nearM,farM,room,shell,exterior:{left:-width*.5,depth:.34,width}};
 t.diagnostic(JSON.stringify(await proveUprightMove(scope)));
 t.diagnostic(JSON.stringify(await proveUprightCylinderMove(scope)));
});
