import assert from "node:assert/strict";
import test from "node:test";
import {createCampaign} from "../src/campaign.ts";
import {createDogGameFeed,DOG_GAME_DETAIL_HEIGHT_M} from "../src/dog-game-feed.ts";
import type {DogWarmTile} from "../src/dog-warm-survey.ts";
import {requiredDogSceneTiles} from "../src/dog-scene-occupancy.ts";
import {villages} from "../src/geography.ts";
import {seededDogHousehold} from "../src/world-domestic-dog.ts";

test("the normal scheduler feed annotates only due native tiles for the fixed owned Alderwick frontage",t=>{
  const c=createCampaign(Date.UTC(2026,0,1)),fresh=createCampaign(Date.UTC(2026,0,2)),place=villages[0];
  const h=seededDogHousehold(place,11)!,tiles=requiredDogSceneTiles(h.home);
  let record=c;
  const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:(key:string)=>key==="advisor.campaign.v1"?JSON.stringify(record):null,
    setItem:()=>assert.fail("the presentation feed cannot write a campaign or create ownership"),
  }});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"localStorage",previous);else Reflect.deleteProperty(globalThis,"localStorage");});
  const f=createDogGameFeed(()=>c);
  f.focus(h.home.x,h.home.z,10,224104);
  assert.equal(f.evidence().planned,4);
  for(const tile of tiles){
    const homes=f.homes(tile);
    assert.ok(homes.length<=4);
    assert.ok(homes.some(p=>p.x===h.home.x&&p.z===h.home.z));
  }
  assert.deepEqual(f.homes({...tiles[0],level:16,size:4}),[]);
  assert.deepEqual(f.routes,[],"ownership and planned jobs alone cannot show a dog");
  assert.equal(f.evidence().bytes,0);
  const first=tiles[0], fake={tile:first,kind:"detail",serial:1,entity:{name:first.key,children:[]},meshes:[]};
  const lookup=(key:string)=>key===first.key?fake as unknown as DogWarmTile:undefined;
  f.recoverWarm(0,lookup,()=>false);assert.equal(f.evidence().warmReads,0);
  f.recoverWarm(1,lookup,()=>true);assert.equal(f.evidence().warmReads,0);
  f.recoverWarm(121,lookup,()=>true);assert.equal(f.evidence().warmReads,1);
  f.recoverWarm(260,lookup,()=>true);assert.equal(f.evidence().warmReads,1,"do not retry the same invalid cache serial");
  fake.serial++;
  f.recoverWarm(280,lookup,()=>true);assert.equal(f.evidence().warmReads,2);
  assert.equal(f.evidence().warmRecovered,0);
  assert.deepEqual(f.routes,[]);

  f.focus(h.home.x,h.home.z,DOG_GAME_DETAIL_HEIGHT_M,224104);
  assert.deepEqual(f.homes(tiles[0]),[]);
  f.focus(h.home.x,h.home.z,10,224104);
  assert.equal(f.evidence().planned,4);
  record=fresh;f.focus(h.home.x,h.home.z,10,224137);
  assert.equal(f.evidence().planned,0,"an old tab may not plan or render dogs for a replaced campaign");
  assert.deepEqual(f.homes(tiles[0]),[]);
  assert.deepEqual(f.routes,[]);
});
