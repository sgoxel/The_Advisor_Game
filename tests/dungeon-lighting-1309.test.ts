import test from "node:test";
import assert from "node:assert/strict";
import {wildernessCell} from "../src/wilderness.ts";
import {sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {planSunkenStairInterior,buildSunkenStairShell} from "../src/sunken-stair-plan.ts";
import {nearbyCaveSections} from "../src/cave-room-plan.ts";
import {planDungeonLighting,bakeDungeonLighting,installedDungeonLamp,MAX_ACTIVE_DUNGEON_LIGHTS} from "../src/dungeon-lighting.ts";
import {unpackMineSurface,MINE_SURFACE_KIND} from "../src/mine-surface-encoding.ts";
const seed="ADVISOR-0126-ALDERWICK";
const sites=[[828,31,1,"aged-iron-sconce"],[832,32,1,"sealed-brass-lantern"],[833,30,2,"ruined-gate-firebasket"]] as const;
test("every actual stair, turn, branch and hall has distinct native wall fixture coverage under one bounded draw",t=>{
 for(const [gx,gz,id,kind] of sites){const site=wildernessCell(gx,gz).find(s=>s.code.endsWith("/"+id))!,ap=sunkenStairApproach(site)!,plan=planSunkenStairInterior(seed,ap)!;
  const shell=buildSunkenStairShell(plan,plan.rooms.map(r=>r.id))!;
  const lights=planDungeonLighting(plan,shell);assert(lights,`${site.name} all-route lighting must be admitted`);
  assert.equal(lights.coverageComplete,true);assert(lights.maxRouteGapM<=9.8);assert.equal(lights.routes.length,plan.links.length);assert(lights.lamps.every(l=>l.kind===kind));
  assert.deepEqual(lights,planDungeonLighting(plan,shell));
  const hall=plan.rooms.find(r=>r.role==="hall")!;assert(lights.lamps.filter(l=>l.owner===hall.id).length>=3);
  for(const l of lights.lamps){assert(installedDungeonLamp(shell,l));const floor=shell.ground(l.head[0],l.head[2],plan.interiorId);assert.equal(floor?.owner,l.owner);assert(Math.abs(l.head[1]-floor!.heightM-1.82)<(l.fixtureId ? .13 : 1e-8));}
  let maxActive=0,maxAdded=0;
  for(const r of plan.rooms){const ids=nearbyCaveSections(plan,r.id),section=buildSunkenStairShell(plan,ids)!;
   const visible=lights.lamps.filter(l=>installedDungeonLamp(section,l));assert(visible.every(l=>ids.includes(l.owner)));assert(visible.length<=MAX_ACTIVE_DUNGEON_LIGHTS);maxActive=Math.max(maxActive,visible.length);
   const baked=bakeDungeonLighting(section.geometry,visible,section);assert.deepEqual(baked.positions.slice(0,section.geometry.positions.length),section.geometry.positions);assert.deepEqual(baked.indices.slice(0,section.geometry.indices.length),section.geometry.indices);assert(baked.normals.every(Number.isFinite));
   if(visible.length){assert(baked.colors.some((v,i)=>i%4===3&&unpackMineSurface(v).kind===MINE_SURFACE_KIND.fixture&&unpackMineSurface(v).emission>0));assert(baked.colors.slice(0,section.geometry.colors.length).some((v,i)=>i%4===3&&unpackMineSurface(v).emission>0));}
   maxAdded=Math.max(maxAdded,(baked.indices.length-section.geometry.indices.length)/3);
  }
  t.diagnostic(JSON.stringify({site:site.name,kind,count:lights.lamps.length,hall:lights.lamps.filter(l=>l.owner===hall.id).length,maxActive,maxAdded,routePoints:lights.points.length,maxGapM:lights.maxRouteGapM}));
 }
});

