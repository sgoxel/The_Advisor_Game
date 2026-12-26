import assert from "node:assert/strict";
import test from "node:test";
import * as pc from "playcanvas";
import {createWildWolfPreview} from "../src/wild-wolf-preview.ts";
import {createWildlifePlayerProximity,WOLF_ATTACK_WINDOW_TICKS,WOLF_ATTACK_COOLDOWN_TICKS,type WildlifeReactionContext} from "../src/wildlife-player-proximity.ts";
import {enuToPosition,positionToEnu,type CanonicalPosition} from "../src/planet.ts";
import type {WolfVisualState} from "../src/wild-wolf-model.ts";
import {WOLF_ATTACK_POSES} from "../src/wolf-attack-visual.ts";
// Controlled lawful contact and true PlayCanvas compositor; not a public
// visual/route witness, no GPU, hit changes or forced gameplay state.
test("null-device attack mesh exchange follows native event/cooldown and preserves actual actor root",t=>{
 const canvas={width:1,height:1,id:"native-wolf-attack-null-test"} as HTMLCanvasElement;
 const device=new pc.NullGraphicsDevice(canvas),app=new pc.AppBase(canvas),options=new pc.AppOptions();
 options.graphicsDevice=device;options.componentSystems=[pc.RenderComponentSystem];app.init(options);
 let disposed=false;t.after(()=>{if(!disposed)app.destroy();});
 const anchor:CanonicalPosition={lon:0,lat:0,elevation:10},target=enuToPosition({east:1,north:0,up:0},anchor);
 const hits:number[]=[],controller=createWildlifePlayerProximity(e=>hits.push(e.tick));
 const ctx:WildlifeReactionContext={player:target,step:(_,from,to)=>({...to,elevation:from.elevation}),contact:()=>true};
 const project=(p:CanonicalPosition)=>{const {east,north}=positionToEnu(p,anchor);return {x:east,y:p.elevation-anchor.elevation,z:-north};};
 const preview=createWildWolfPreview(app,app.root,project,1),root=app.root.findByName("Wild fauna: controlled wolf preview") as pc.Entity;
 let entity:pc.Entity|undefined,draw:pc.MeshInstance|undefined,firstMesh:pc.Mesh|undefined,firstAttackPos:pc.Vec3|undefined;
 const actualKeys=new Set<string>(),code="native-wolf/1";
 for(let tick=0;tick<=1+WOLF_ATTACK_WINDOW_TICKS+WOLF_ATTACK_COOLDOWN_TICKS;tick++){
  const r=controller.resolve("wolf",code,anchor,tick,ctx)!;
  const state:WolfVisualState={code,territoryId:"controlled",position:r.position,bearing:r.bearing,action:r.reaction==="attack"?"attack":r.moving?"pursue":"watch",walkDistanceM:r.travelledM,attackStartedTick:r.attackStartedTick};
  const row=preview.update([state],tick,"hero",true,()=>{if(state.action==="attack")throw Error("native attack must not consult gaze");return undefined;})[0],actual=root.findByName(code) as pc.Entity;
  entity??=actual;draw??=entity.render!.meshInstances[0];
  assert.equal(actual,entity);assert.equal(entity.render!.meshInstances[0],draw);
  const expected=project(r.position);assert(entity.getLocalPosition().equals(new pc.Vec3(expected.x,expected.y,expected.z)));
  if(r.reaction==="attack"){
   assert(row.pose.startsWith("attack-"));if(hits.length===1){actualKeys.add(row.pose);firstAttackPos??=entity.getLocalPosition().clone();assert(entity.getLocalPosition().equals(firstAttackPos));firstMesh??=draw.mesh!;}
   if(hits.length===2)assert.equal(draw.mesh,firstMesh);
  }else assert(!row.pose.startsWith("attack-"));
 }
 assert.deepEqual([...actualKeys],WOLF_ATTACK_POSES);assert.equal(hits.length,2);
 assert(firstMesh?.vertexBuffer&&firstMesh.refCount===2);preview.update([],71,"hero",true);
 assert.equal(root.findByName(code),null);assert(firstMesh.vertexBuffer&&firstMesh.refCount===1);
 app.destroy();disposed=true;assert.equal(firstMesh.refCount,0);assert(!firstMesh.vertexBuffer);
});
