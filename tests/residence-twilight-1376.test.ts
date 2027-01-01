import test from "node:test";
import assert from "node:assert/strict";
import {daylightAt} from "../src/daylight.ts";
import {eveningLightWeight} from "../src/street-lighting.ts";
import {isNightSecond,residenceLightingPeriod,occupiedWindowCircuitGate,litBuildingCodes} from "../src/night-lighting.ts";
import {readOnlyResidencePower} from "../src/residence-light-appearance.ts";
const building={code:"SEED/TOWN/RESIDENCE/67",kind:"residence",ownerId:"SEED/TOWN/RESIDENT/67",x:0,z:0};
const appearance={ownerId:building.ownerId,interiorId:building.code,x:0,z:0,powered:false};
const resident={indoors:true,route:"TOWN/RESIDENCE/67/ENTRANCE",homeBuilding:"TOWN/RESIDENCE/67",homeEntrance:"TOWN/RESIDENCE/67/ENTRANCE",workplace:"",x:0,z:0};
test("occupied facade and interior agree at actual reported dusk 19:47 and dawn without shifting canonical night",()=>{
 for(const [hour,minute,expected] of [[19,47,true],[22,0,true],[4,53,true],[5,30,true],[12,0,false]] as const){
  const sec=hour*3600+minute*60,weight=eveningLightWeight(daylightAt(sec).daylight);
  const period=residenceLightingPeriod(sec,weight),lit=litBuildingCodes([resident],[building],weight>1e-4,()=>resident);
  assert.equal(period,expected,hour+":"+minute);
  assert.equal(readOnlyResidencePower(appearance,period,lit,true,()=>{throw Error("already resolved");}),lit.has(building.code));
  assert.equal(readOnlyResidencePower(appearance,period,new Set(),false,()=>resident),expected);
  assert.equal(readOnlyResidencePower(appearance,period,new Set(),false,()=>({...resident,indoors:false})),false);
  assert.equal(occupiedWindowCircuitGate(lit,building.code,false,period).has(building.code),false);
  assert.equal(occupiedWindowCircuitGate(lit,building.code,null,period).has(building.code),lit.has(building.code));
 }
 assert.equal(isNightSecond(19*3600+47*60),false);
 assert.equal(isNightSecond(5*3600+30*60),false);
 assert.equal(residenceLightingPeriod(12*3600,NaN),false);
});
