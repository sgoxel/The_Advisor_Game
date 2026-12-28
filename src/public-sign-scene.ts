import * as pc from "playcanvas";
import type {LocalRenderFrame} from "./render-frame.ts";
import {PUBLIC_SIGN_ATLAS_WIDTH as W,PUBLIC_SIGN_ATLAS_HEIGHT as H,PUBLIC_SIGN_BATCH_BYTES,publicSignGeometry,type PublicSign} from "./public-building-signs.ts";
const CELL_W=256,CELL_H=64;
function writeSigns(ctx:CanvasRenderingContext2D,rows:readonly PublicSign[]){
 ctx.clearRect(0,0,W,H);
 for(const [i,row] of rows.entries()){
  const x=(i%2)*CELL_W,y=Math.floor(i/2)*CELL_H;
  ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,CELL_W,CELL_H);ctx.clip();
  ctx.fillStyle="#372719";ctx.fillRect(0,0,CELL_W,CELL_H);
  ctx.fillStyle="#61462d";ctx.fillRect(3,3,CELL_W-6,CELL_H-6);
  // Subtle original painted timber grain; no external images/fonts.
  for(let j=0;j<13;j++){ctx.fillStyle=j%3?"rgba(43,26,12,.13)":"rgba(224,176,114,.10)";ctx.fillRect(4,5+j*4,CELL_W-8,1+(j%2));}
  ctx.strokeStyle="#b88f51";ctx.lineWidth=1.6;ctx.strokeRect(5,5,CELL_W-10,CELL_H-10);
  ctx.fillStyle="#f5e8c4";ctx.textAlign="center";ctx.textBaseline="middle";
  const fit=(text:string,max:number,min:number)=>{for(let size=max;size>=min;size--){ctx.font="bold "+size+"px Georgia, serif";if(ctx.measureText(text).width<=CELL_W-25)return size;}return 0;};
  const single=fit(row.name,26,16);
  if(single)ctx.fillText(row.name,CELL_W/2,25,CELL_W-25);
  else {
    const words=row.name.split(/\s+/),choices=words.slice(1).map((_,i)=>[words.slice(0,i+1).join(" "),words.slice(i+1).join(" ")]).sort((a,b)=>Math.max(a[0].length,a[1].length)-Math.max(b[0].length,b[1].length));
    const lines=choices[0];
    if(lines&&words.length>1){const size=Math.min(fit(lines[0],20,11)||11,fit(lines[1],20,11)||11);ctx.font="bold "+size+"px Georgia, serif";ctx.fillText(lines[0],CELL_W/2,17,CELL_W-25);ctx.fillText(lines[1],CELL_W/2,35,CELL_W-25);}
    else{fit(row.name,15,8);ctx.fillText(row.name,CELL_W/2,25,CELL_W-25);}
  }
  // Existing canonical public service key, not a second localized name.
  ctx.font="bold 11px Georgia, serif";ctx.fillStyle="#e2c28a";ctx.fillText(row.role.replaceAll("-"," ").toUpperCase(),CELL_W/2,50,CELL_W-24);
  ctx.fillStyle="#bba17a";for(const a of [8,CELL_W-8])for(const b of [8,CELL_H-8]){ctx.beginPath();ctx.arc(a,b,1.6,0,Math.PI*2);ctx.fill();}
  ctx.restore();
 }
}
export function createPublicSignScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame,admit:(bytes:number)=>boolean,charge:(bytes:number)=>void){
 const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext("2d");if(!ctx)return;
 const material=new pc.StandardMaterial();material.diffuse.set(1,1,1);material.shininess=8;material.useMetalness=true;material.metalness=.01;material.cull=pc.CULLFACE_NONE;
 // Texture is intentionally one small shared row atlas. Only allocated after
 // the first real nearby sign is admitted; no network or per-name textures.
 let texture:pc.Texture|undefined,mesh:pc.Mesh|undefined,instance:pc.MeshInstance|undefined,bytes=0,signature="",textSignature="",disposed=false;
 const entity=new pc.Entity("Native public name plates",app);entity.enabled=false;parent.addChild(entity);
 entity.addComponent("render",{meshInstances:[],castShadows:false,receiveShadows:true});
 let active:readonly PublicSign[]=[],uploads=0;
 const hide=()=>{entity.enabled=false;active=[];};
 function setRows(rows:readonly PublicSign[]){
  if(disposed)return;
  if(!rows.length){hide();return;}
  const ts=JSON.stringify(rows.map(r=>[r.id,r.name,r.role])),sig=JSON.stringify([frame.stats.rebases,rows.map(r=>[r.id,r.serial,r.x,r.y,r.z,r.yaw])]);
  if(sig===signature&&mesh){active=rows;entity.enabled=true;return;}
  if(!admit(PUBLIC_SIGN_BATCH_BYTES)){hide();return;}
  if(!texture){texture=new pc.Texture(app.graphicsDevice,{name:"Native public name atlas",width:W,height:H,format:pc.PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:pc.FILTER_LINEAR,magFilter:pc.FILTER_LINEAR,addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});
   material.diffuseMap=texture;material.update();bytes=PUBLIC_SIGN_BATCH_BYTES;charge(bytes);}
  if(ts!==textSignature){writeSigns(ctx!,rows);(texture.lock() as Uint8Array).set(ctx!.getImageData(0,0,W,H).data);texture.unlock();textSignature=ts;}
  const {positions,normals,uvs,indices}=publicSignGeometry(rows,frame);
  const next=new pc.Mesh(app.graphicsDevice);next.setPositions(positions);next.setNormals(normals);next.setUvs(0,uvs);next.setIndices(indices);next.update(pc.PRIMITIVE_TRIANGLES);
  const nextInstance=new pc.MeshInstance(next,material);entity.render!.meshInstances=[nextInstance];
  // RenderComponent replaces and releases its prior MeshInstance/mesh.
  mesh=next;instance=nextInstance;
  signature=sig;active=rows;entity.enabled=true;uploads++;
 }
 function dispose(){if(disposed)return;disposed=true;app.off("destroy",dispose);entity.destroy();mesh=undefined;material.destroy();texture?.destroy();if(bytes)charge(-bytes);bytes=0;active=[];instance=undefined;}
 app.once("destroy",dispose);
 return {setRows,hide,dispose,active:()=>active,evidence:()=>({rows:active,draws:entity.enabled&&instance?1:0,triangles:active.length*10,bytes,uploads})};
}
