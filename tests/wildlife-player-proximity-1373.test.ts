import assert from "node:assert/strict";
import test from "node:test";
import {createWildlifePlayerProximity,WILDLIFE_REACTION_PROFILES,type WildlifeReactionContext} from "../src/wildlife-player-proximity.ts";
import {enuToPosition,greatCircleDistance,type CanonicalPosition} from "../src/planet.ts";
const base:CanonicalPosition={lon:0,lat:0,elevation:10};const at=(e:number,n=0)=>enuToPosition({east:e,north:n,up:0},base);
const context=(player:CanonicalPosition,blocked=false):WildlifeReactionContext=>({player,step:(_,from,to)=>!blocked?{...to,elevation:from.elevation}:undefined,contact:()=>!blocked});
test("shared species reacts to world distance, bounded pace, attack only reachable, cooldown and retained physical identity",()=>{
 const events:string[]=[],r=createWildlifePlayerProximity(e=>events.push(e.code));const far=context(at(30)),near=context(at(4));
 assert.equal(r.resolve("wolf","wolf/1",base,0,far),undefined);assert.equal(r.resolve("wolf","wolf/1",base,1,context(at(4),true)),undefined);
 let s=r.resolve("wolf","wolf/1",base,2,near)!;assert.equal(s.reaction,"chase");assert.equal(s.position,base);
 for(let t=3;t<80;t++){const p=s.position;s=r.resolve("wolf","wolf/1",base,t,near)!;assert(greatCircleDistance(p,s.position)<=WILDLIFE_REACTION_PROFILES.wolf.speedMps/24+.002);}
 assert.equal(events.length,1);assert(events[0]==="wolf/1");assert(["attack","cooldown"].includes(s.reaction));
 const p=s.position;assert.deepEqual(r.resolve("wolf","wolf/1",base,79,near)?.position,p);assert.deepEqual(r.resolve("wolf","wolf/1",base,80)?.position,p);assert.equal(events.length,1);
 let last=r.resolve("wolf","wolf/1",base,81,far);for(let t=82;t<200;t++){last=r.resolve("wolf","wolf/1",base,t,far);if(!last)break;}assert.equal(last,undefined,"lawful return can rejoin native base");
 for(const species of ["rabbit","gazelle"] as const){const first=r.resolve(species,species+"/1",base,200,near)!;let next=first;
  assert.equal(first.reaction,"flee");for(let t=201;t<=224;t++){const before=next.position;next=r.resolve(species,species+"/1",base,t,near)!;assert(greatCircleDistance(before,next.position)<=WILDLIFE_REACTION_PROFILES[species].speedMps/24+.002);}
  assert(greatCircleDistance(next.position,near.player)>greatCircleDistance(first.position,near.player)+2.5);assert.equal(next.code,first.code);
  const held=r.resolve(species,next.code,base,225);assert.deepEqual(held?.position,next.position);const blocked=r.resolve(species,next.code,base,226,context(near.player,true));assert.deepEqual(blocked?.position,next.position);
 }
 assert.equal(r.resolve("wolf","wall",base,200,{...near,player:at(1),step:()=>undefined,contact:()=>false}),undefined);assert.equal(events.length,1);
});
