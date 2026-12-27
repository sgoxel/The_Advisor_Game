import test from "node:test";
import assert from "node:assert/strict";
import {createVrHudPresenter,vrHudContent,type VrHudContent} from "../src/webxr-hud-state.ts";
const button=(textContent:string,disabled=false,hidden=false)=>({textContent,disabled,hidden});
test("mirrors only recognized native action offers; locked, preparing and unavailable never advertise trigger",()=>{
 for(const name of ["door","cave","mine","stairway"]){
  const available=vrHudContent(button("Open "+name+" (E)"));
  assert.equal(available.mode,"available");assert.equal(available.title,"Open "+name);
  assert.equal(vrHudContent(button("Open "+name,true)).mode,"controls");
  assert.equal(vrHudContent(button("Open "+name,false,true)).mode,"controls");
 }
 for(const label of ["Barn locked","Watchhouse locked","Forge locked"]){
  assert.equal(vrHudContent(button(label,true)).mode,"locked");
  assert.equal(vrHudContent(button(label)).mode,"controls");
 }
 for(const label of ["Preparing door…","Preparing room…","Preparing cave.","Preparing mine.","Preparing stairway."]){
  assert.equal(vrHudContent(button(label,true)).mode,"waiting");
  assert(!vrHudContent(button(label,true)).detail.includes("Trigger"));
 }
 assert.equal(vrHudContent(button("Room unavailable: missing support",true)).mode,"unavailable");
 assert.equal(vrHudContent(button("Open weapon",false)).mode,"controls");
 assert.equal(vrHudContent(undefined).mode,"controls");
});
test("session/menu/tracking suppression hides without paints; same semantic prompt never repaints or uploads",()=>{
 const paints:VrHudContent[]=[],visibility:boolean[]=[];
 const hud=createVrHudPresenter({paint(content){paints.push(content);},show(v){visibility.push(v);}});
 hud.update(false,button("Open door"));
 assert.equal(paints.length,0);
 hud.update(true,button("Open door"));
 for(let i=0;i<100;i++)hud.update(true,button("Open door (E)"));
 assert.equal(paints.length,1);assert.deepEqual(visibility,[true]);
 hud.update(false,button("Open door"));
 hud.update(false,button("Barn locked",true));
 assert.equal(paints.length,1);assert.deepEqual(visibility,[true,false]);
 hud.update(true,button("Open door"));
 assert.equal(paints.length,1);assert.deepEqual(visibility,[true,false,true]);
 hud.update(true,button("Barn locked",true));
 hud.update(true,button("Barn locked",true));
 assert.equal(paints.length,2);assert.equal(paints[1].mode,"locked");
 hud.update(true,button("Open door",false,true));
 assert.equal(paints.length,3);assert.equal(paints[2].mode,"controls");
 hud.update(false);assert.deepEqual(visibility,[true,false,true,false]);
});
