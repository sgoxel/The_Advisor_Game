import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
test("direct talk is subject to genuine boot readiness, closes on recovery, and follows the native door/switch priority",()=>{
 const gate=main.slice(main.indexOf("function syncGameplayGate()"),main.indexOf("const inspectionControlsHint"));
 assert.match(gate,/if\(!next\)\{[\s\S]*?residentPickGeneration\+\+;closeDirectResidentTalk\?\.\(\);/);
 const target=main.slice(main.indexOf("function currentDirectTarget("),main.indexOf("function directFacts("));
 assert.match(target,/if\(!gameplayCanUse\(\)\|\|!v\?\.pose\.grounded/);
 const offer=main.slice(main.indexOf("offerDirectResidentTalk=()=>"),main.indexOf("syncDirectResidentPrompt=()=>"));
 assert.match(offer,/if\(!resident\|\|!gameplayCanUse\(\)\|\|directDoorPriority\(\)\)return;/);
 assert.match(offer,/afterClose\(\)\{directCode="";residentPickGeneration\+\+;if\(!gameplayCanUse\(\)\)/);
 const key=main.slice(main.indexOf('    if(event.code==="KeyE"'),main.indexOf('    if (event.code === "KeyP"'));
 assert.match(key,/currentDoorLightSwitchOffer\(\)[\s\S]*?offerPhysicalDoorLight\(offer\)[\s\S]*?offerResidenceDoor\(\)[\s\S]*?offerDirectResidentTalk\?\.\(\)/);
});
test("read-only appearance, actual room actor rows, window face key and door switch authorization coexist",()=>{
 assert.match(main,/homeResidentPacket=packet;[\s\S]*?shell\.themedPacket=packet;/);
 assert.match(main,/room&&d\.dressingStream\.groundFixtureRows\(room\.key\)/);
 assert.match(main,/activeOpen&&opened\.debugOnly&&appearance\.interiorId===activeInterior&&debugMode\.enabled/);
 assert.match(main,/projectedResidentForHomeLight\(code,tick\)/);
 assert.match(main,/\$\{interiorViewKey\}/);
 const physical=main.slice(main.indexOf("function currentDoorLightOwner()"),main.indexOf("function syncPhysicalDoorLights()"));
 assert.match(physical,/!draw\.roomLightAccess[\s\S]*?open\?\.debugOnly[\s\S]*?draw\.lightViewActor!==getProtagonistCode\(\)[\s\S]*?residenceCameraAccess\(source\)/);
 assert.match(main,/appearance\?\(\)=>false:lightCurrent/);
});
