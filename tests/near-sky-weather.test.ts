import assert from "node:assert/strict";
import {test} from "node:test";
import {nearSkySeedPhase,nearSkyWeather} from "../src/near-sky-weather.ts";
test("same SEED and local time return the same cloud offset",()=>{
 const a=nearSkySeedPhase("ADVISOR-0126-KERRAN"),b=nearSkySeedPhase("ADVISOR-0126-ALDERWICK");
 assert.notEqual(a,b);
 assert.deepEqual(nearSkyWeather(43200,a,1),nearSkyWeather(43200,nearSkySeedPhase("ADVISOR-0126-KERRAN"),1));
});
test("weather drift loops through midnight and clamps the daylight input",()=>{
 const a=nearSkySeedPhase("KERRAN"),before=nearSkyWeather(86399.999,a,-1),after=nearSkyWeather(0,a,2);
 assert(Math.hypot(before[0]-after[0],before[1]-after[1])<.00001);
 assert.equal(before[2],0);assert.equal(after[2],1);
});
