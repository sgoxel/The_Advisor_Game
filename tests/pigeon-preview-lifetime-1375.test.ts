import assert from "node:assert/strict";
import test from "node:test";
import * as pc from "playcanvas";
import {tickAtLocalTime} from "../src/clock.ts";
import {lonLatToSource,positionToEnu,type CanonicalPosition} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {createPigeonPreview} from "../src/pigeon-preview.ts";
import {pigeonsAt,resolvePigeonFlock,type PigeonRoost} from "../src/settlement-pigeons.ts";

// Controlled, fitted roost from settlement-pigeons tests: actual state
// schedule and PlayCanvas compositor lifetime, not native world placement/LOS.
const origin={lon:.33,lat:.42,elevation:13.25};
const roost:PigeonRoost={placeCode:"controlled-settlement",featureCode:"controlled-well",origin,widthM:3,depthM:3,yawRad:.4};
function roofOrGround(p:CanonicalPosition){
 const {east,north}=positionToEnu({...p,elevation:origin.elevation},origin),c=Math.cos(roost.yawRad),s=Math.sin(roost.yawRad);
 return Math.abs(east*c+north*s)<=1.5&&Math.abs(east*s-north*c)<=1.5?origin.elevation:10;
}
test("true NullGraphicsDevice: cache holds old mesh across pose swap, retirement and re-admission",t=>{
 const canvas={width:1,height:1,id:"pigeon-null-test"} as HTMLCanvasElement;
 const device=new pc.NullGraphicsDevice(canvas),app=new pc.AppBase(canvas),options=new pc.AppOptions();
 options.graphicsDevice=device;options.componentSystems=[pc.RenderComponentSystem];app.init(options);
 let disposed=false;t.after(()=>{if(!disposed)app.destroy();});
 const flock=resolvePigeonFlock(roost,roofOrGround);assert(flock);
 const code=flock.members[0].code,start=lonLatToSource(origin.lon,origin.lat),frame=new LocalRenderFrame(start.x,start.z);
 const preview=createPigeonPreview(app,app.root,frame),root=app.root.findByName("Settlement pigeons") as pc.Entity;
 const native=new Map<string,number>();for(let s=43200;s<43350;s++){
   const tick=tickAtLocalTime(4,s,origin.lon),state=pigeonsAt(flock,tick).find(b=>b.code===code)!;
   if(!native.has(state.action))native.set(state.action,tick);
 }
 assert.equal(native.size,4);
 const tick=native.get("perch")!,states=pigeonsAt(flock,tick),one=[states.find(b=>b.code===code)!];
 preview.update(flock,true,tick,"hero",one,origin,()=>.4);
 const e=root.findByName(code) as pc.Entity,draw=e.render!.meshInstances[0],right=draw.mesh;
 assert(right?.vertexBuffer&&right.refCount===2);
 assert.equal(preview.evidence()[0].visualPose,"perch-look-right");
 const position=e.getLocalPosition().clone();
 preview.update(flock,true,tick+1,"hero",one,origin,()=>-.4);
 const left=draw.mesh;assert(left&&left!==right);assert(right.vertexBuffer&&right.refCount===1);
 assert.equal(root.findByName(code),e);assert.equal(e.render!.meshInstances[0],draw);assert(e.getLocalPosition().equals(position));
 assert.equal(preview.evidence()[0].visualPose,"perch-look-left");
 preview.update(flock,true,tick+2,"hero",one,origin,()=>.4);
 assert.equal(draw.mesh,right);assert(right.vertexBuffer&&right.refCount===2);assert(left.vertexBuffer&&left.refCount===1);
 for(const action of ["takeoff","fly","land"] as const){
  const at=native.get(action)!,row=pigeonsAt(flock,at).find(b=>b.code===code)!;
  preview.update(flock,true,at,"hero",[row],origin,()=>{throw Error("flight must not call gaze");});
  assert.equal(root.findByName(code),e);assert.equal(e.render!.meshInstances[0],draw);
  assert.equal(preview.evidence()[0].action,action);assert.equal(preview.evidence()[0].visualPose,preview.evidence()[0].pose);
  assert.deepEqual(preview.evidence()[0].position,row.position);
 }
 preview.update(flock,true,tick,"close",one,origin,()=>{throw Error("close tier must not call gaze");});
 assert.equal(root.findByName(code),e);assert.equal(preview.evidence()[0].visualPose,"perch");
 preview.update(flock,true,tick,"hero",one,origin,()=>.4);
 assert.equal(draw.mesh,right);
 preview.update(flock,true,tick+1,"hero",[],origin);
 assert.equal(root.findByName(code),null);assert(right.vertexBuffer&&right.refCount===1);
 preview.update(flock,true,tick+2,"hero",one,origin,()=>.4);
 const revived=root.findByName(code) as pc.Entity;
 assert(revived&&revived!==e);assert.equal(revived.render!.meshInstances[0].mesh,right);
 assert(right.vertexBuffer&&right.refCount===2);
 app.destroy();disposed=true;
 assert.equal(right.refCount,0);assert.equal(left.refCount,0);
 assert(!right.vertexBuffer&&!left.vertexBuffer);
});
