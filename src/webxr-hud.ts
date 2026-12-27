import * as pc from "playcanvas";
import {createVrHudPresenter,type VrHudContent} from "./webxr-hud-state.ts";

/** Owned only by the immersive session. A small camera-child quad in
 * tracking-space metres, not DOM overlay or a world picking target. */
export function createVrHud(app:pc.AppBase,camera:pc.Entity){
 const canvas=document.createElement("canvas");canvas.width=512;canvas.height=128;
 const context=canvas.getContext("2d");
 // A failed optional HUD does not fail the underlying VR session.
 if(!context)return;
 const c=context,texture=new pc.Texture(app.graphicsDevice,{width:512,height:128,format:pc.PIXELFORMAT_RGBA8,mipmaps:false,flipY:true});
 texture.setSource(canvas);
 const material=new pc.StandardMaterial();material.diffuse.set(0,0,0);material.emissive.set(1,1,1);material.emissiveMap=texture;
 material.useLighting=false;material.depthTest=false;material.depthWrite=false;material.update();
 const mesh=new pc.Mesh(app.graphicsDevice);
 mesh.setPositions([-.25,-.0625,0,.25,-.0625,0,.25,.0625,0,-.25,-.0625,0,.25,.0625,0,-.25,.0625,0]);
 mesh.setNormals(Array.from({length:6},()=>[0,0,1]).flat());mesh.setUvs(0,[0,0,1,0,1,1,0,0,1,1,0,1]);mesh.update(pc.PRIMITIVE_TRIANGLES);
 const entity=new pc.Entity("XR nearby action HUD");entity.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,material)],castShadows:false,receiveShadows:false});
 camera.addChild(entity);entity.setLocalPosition(0,-.29,-1);entity.enabled=false;
 function paint(content:VrHudContent,canPush:boolean){
  c.fillStyle="#192826";c.fillRect(0,0,512,128);
  c.strokeStyle=content.mode==="available"?"#7ebac0":content.mode==="locked"||content.mode==="unavailable"?"#d3af76":"#657f7c";
  c.lineWidth=4;c.strokeRect(2,2,508,124);
  c.textAlign="center";c.fillStyle="#ecf8f4";c.font="bold 23px system-ui";c.fillText(content.title,256,canPush?23:29);
  c.font="19px system-ui";c.fillText(content.detail,256,canPush?45:53);
  c.fillStyle="#c1d8d5";c.fillText("Left stick: move  ·  Right stick: turn",256,canPush?67:83);
  c.fillText("Right stick click: menu  ·  Both grips 1s: exit",256,canPush?89:109);
  if(canPush)c.fillText("Right A: push eligible nearby prop",256,111);
  texture.upload();
 }
 const presenter=createVrHudPresenter({paint,show(visible){entity.enabled=visible;}});
 return {update:presenter.update,dispose(){presenter.update(false);entity.destroy();mesh.destroy();material.destroy();texture.destroy();}};
}
