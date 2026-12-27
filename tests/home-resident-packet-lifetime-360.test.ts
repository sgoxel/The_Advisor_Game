import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Source contract for the actual renderer lifetime: the native room packet is
// transferred only once into dressing. The actor must use that same retained
// reference, never the consumed prewarm field. This is not a GPU visual proof.
test("opened native room retains the actual dressing packet until owner disposal",()=>{
 const source=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 const open=source.slice(source.indexOf("function tryResidenceOpen()"),source.indexOf("function clearResidenceDraw()"));
 assert.match(open,/if\(shell\.themedPacket&&owner\.workerSeed===WORLD_SEED&&\(!shell\.dressingStream\|\|shell\.lightViewActor!==lightActor\|\|shell\.lightViewDebug!==lightDebug\)\)\{[\s\S]*?const packet=shell\.themedPacket;[\s\S]*?shell\.homeResidentPacket=packet;\s*shell\.themedPacket=undefined;[\s\S]*?const installed=\{tileKey:packet\.tileKey/);
 assert.match(open,/if\(ordinaryResidenceLightOwner\(source\)\)\{\s*shell\.themedPacket=packet;shell\.lightViewActor=lightActor;shell\.lightViewDebug=lightDebug;/);
 const update=source.slice(source.indexOf("function updateHomeResident()"),source.indexOf("const selectedResidentMarker"));
 assert.match(update,/packet=d\?\.homeResidentPacket;/);
 assert.doesNotMatch(update,/packet=d\?\.themedPacket/);
 assert.match(update,/owner\.serial!==d\.serial[\s\S]*?o\.serial!==d\.serial[\s\S]*?o\.id!==d\.id\|\|!packet/);
 assert.match(update,/homeResidentEntryRoom\(packet\),rows=room&&d\.dressingStream\.groundFixtureRows\(room\.key\)/);
 const clear=source.slice(source.indexOf("function clearResidenceDraw()"),source.indexOf("function holdOpenResidence("));
 assert.match(clear,/draw\.homeResidentPacket=undefined;\s*residenceDraw=undefined;[\s\S]*?owner\?\.serial!==draw\.serial/);
});
