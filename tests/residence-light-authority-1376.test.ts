import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("current ordinary opening separates read-only appearance from switch authorization and invalidates stale stream authority",()=>{
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert.match(main,/if\(shell\.themedPacket&&owner\.workerSeed===WORLD_SEED&&\(!shell\.dressingStream\|\|shell\.lightViewActor!==lightActor\|\|shell\.lightViewDebug!==lightDebug\)\)/);
 assert.match(main,/shell\.saveRoomLight=undefined;\s*shell\.themed=undefined;/);
 assert.match(main,/if\(ordinaryResidenceLightOwner\(source\)\)\{\s*shell\.themedPacket=packet;shell\.lightViewActor=lightActor;shell\.lightViewDebug=lightDebug;/);
 assert.match(main,/shell\.roomLightAccess=access\.ok&&access\.scope==="camera-only"/);
 assert.match(main,/if\(draw\.lightViewActor!==undefined&&draw\.lightViewActor!==getProtagonistCode\(\)\)return/);
 assert.match(main,/appearance\?\(\)=>false:lightCurrent/);
 assert.match(main,/const durableLight=appearance\?undefined:lightDeltas;/);
 assert.match(main,/if\(residenceDraw\?\.roomLightAppearance\)residenceDraw\.roomLightAppearance\.powered=false/);
 assert.match(main,/activeOpen&&opened\.debugOnly&&appearance\.interiorId===activeInterior/);
 assert.match(main,/all\.some\(b=>b\.code===appearance\.interiorId&&b\.ownerId===appearance\.ownerId\)/);
});
