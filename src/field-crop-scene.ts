import * as pc from "playcanvas";
import {physicalPickDeclarations,physicalPickOrForwardGLSL,physicalPickOrForwardWGSL} from "./resident-pick-shader.ts";
import {billboardRisingAxis} from "./ground-billboard-data.ts";
import {fieldCropCards,FIELD_CROP_CARD_LIMIT} from "./field-crop-cards.ts";
import {elevationToRenderY,type LocalRenderFrame} from "./render-frame.ts";

const CELL=96;
function cropTexture(device:pc.GraphicsDevice){
 const canvas=document.createElement("canvas");canvas.width=CELL*2;canvas.height=CELL;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Crop cutout atlas unavailable");
 const leaf=(x:number,y:number,tipX:number,tipY:number,width:number,tint:string)=>{
  ctx.fillStyle=tint;ctx.beginPath();ctx.moveTo(x,y);
  ctx.quadraticCurveTo((x+tipX)*.5-width,(y+tipY)*.5-width,tipX,tipY);
  ctx.quadraticCurveTo((x+tipX)*.5+width,(y+tipY)*.5+width,x,y);ctx.fill();
 };
 for(const s of [-1,1])for(let i=0;i<5;i++) {
  const root=48+s*(i%2)*4,y=88-i*4;
  leaf(root,y,48+s*(14+(i*11)%27),76-i*10,8+(i%3)*2,
    ["#567449","#789455","#9ba95e","#688b4c","#849e53"][i]);
 }
 ctx.translate(CELL,0);
 for(let i=0;i<7;i++){
  const root=35+i*4,tip=17+i*10,y=17+(i*19)%21;
  ctx.strokeStyle=i%2?"#978849":"#ae984f";ctx.lineWidth=2.1;ctx.beginPath();
  ctx.moveTo(root,89);ctx.quadraticCurveTo(root,48,tip,y+8);ctx.stroke();
  leaf(root,70,tip+(i%2?8:-9),52+(i%3)*6,3.6,"#889252");
  for(let j=0;j<4;j++){
   ctx.fillStyle=j%2?"#d2b66a":"#c6a258";ctx.beginPath();
   ctx.ellipse(tip+(j%2?1.7:-1.7),y+2.8*j,2.9,4.1,i%2?.46:-.46,0,Math.PI*2);ctx.fill();
  }
 }
 const tex=new pc.Texture(device,{name:"Seeded field crop cutouts",width:canvas.width,height:canvas.height,
   format:pc.PIXELFORMAT_RGBA8,mipmaps:false,minFilter:pc.FILTER_LINEAR,magFilter:pc.FILTER_LINEAR,
   addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_CLAMP_TO_EDGE});
 (tex.lock() as Uint8Array).set(ctx.getImageData(0,0,canvas.width,canvas.height).data);tex.unlock();
 return tex;
}
const vs=/* glsl */`
 attribute vec3 vertex_position;
 attribute vec2 vertex_texCoord0;
 attribute vec4 cropShape;
 attribute vec4 cropOrigin;
 uniform mat4 matrix_viewProjection;
 uniform vec3 cropRight;
 uniform vec3 cropUp;
 varying vec2 cropUV;
 varying float shade;
 void main(){
  vec3 p=cropOrigin.xyz+cropRight*(vertex_position.x*cropShape.x)+cropUp*(vertex_position.y*cropShape.y);
  gl_Position=matrix_viewProjection*vec4(p,1.);
  cropUV=vec2((cropShape.z+(2.+92.*vertex_texCoord0.x)/96.)*.5,(2.+92.*vertex_texCoord0.y)/96.);
  shade=cropShape.w;
 }`;
const fs=/* glsl */`
${physicalPickDeclarations}
 uniform sampler2D cropAtlas;
 uniform vec3 cropLight;
 varying vec2 cropUV;
 varying float shade;
 void main(){
  vec4 crop=texture2D(cropAtlas,cropUV);
  if(crop.a<.5)discard;
  ${physicalPickOrForwardGLSL("gl_FragColor=vec4(clamp(crop.rgb*cropLight*shade,0.,1.),1.);")}
 }`;
const vw=/* wgsl */`
 attribute vertex_position: vec3f;
 attribute vertex_texCoord0: vec2f;
 attribute cropShape: vec4f;
 attribute cropOrigin: vec4f;
 uniform matrix_viewProjection: mat4x4f;
 uniform cropRight: vec3f;
 uniform cropUp: vec3f;
 varying cropUV: vec2f;
 varying shade: f32;
 @vertex fn vertexMain(i:VertexInput)->VertexOutput{
  var o:VertexOutput;
  let p=i.cropOrigin.xyz+uniform.cropRight*(i.vertex_position.x*i.cropShape.x)+uniform.cropUp*(i.vertex_position.y*i.cropShape.y);
  o.position=uniform.matrix_viewProjection*vec4f(p,1.);
  o.cropUV=vec2f((i.cropShape.z+(2.+92.*i.vertex_texCoord0.x)/96.)*.5,(2.+92.*i.vertex_texCoord0.y)/96.);
  o.shade=i.cropShape.w;return o;
 }`;
const fw=/* wgsl */`
${physicalPickDeclarations}
 var cropAtlas:texture_2d<f32>;
 var cropAtlasSampler:sampler;
 uniform cropLight: vec3f;
 varying cropUV: vec2f;
 varying shade: f32;
 @fragment fn fragmentMain(i:FragmentInput)->FragmentOutput{
  var o:FragmentOutput;
  let crop=textureSample(cropAtlas,cropAtlasSampler,i.cropUV);
  if(crop.a<.5){discard;}
  ${physicalPickOrForwardWGSL("o.color=vec4f(clamp(crop.rgb*uniform.cropLight*i.shade,vec3f(0.),vec3f(1.)),1.);")}return o;
 }`;
export const physicalPickFragments = Object.freeze({glsl: fs, wgsl: fw});
export type CropTile=Readonly<{serial:number;receipts:Float64Array}>;
export function createFieldCropScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
 const device=app.graphicsDevice, texture=cropTexture(device), entity=new pc.Entity("Field crops: instanced cutout cards"),
  mesh=new pc.Mesh(device), data=new Float32Array(FIELD_CROP_CARD_LIMIT*8),
  format=new pc.VertexFormat(device,[
   {semantic:pc.SEMANTIC_ATTR11,components:4,type:pc.TYPE_FLOAT32},
   {semantic:pc.SEMANTIC_ATTR15,components:4,type:pc.TYPE_FLOAT32},
  ]),
  buffer=new pc.VertexBuffer(device,format,FIELD_CROP_CARD_LIMIT,{data,usage:pc.BUFFER_DYNAMIC}),
  material=new pc.ShaderMaterial({uniqueName:"FieldCropCardsV1",vertexGLSL:vs,fragmentGLSL:fs,vertexWGSL:vw,fragmentWGSL:fw,
   attributes:{vertex_position:pc.SEMANTIC_POSITION,vertex_texCoord0:pc.SEMANTIC_TEXCOORD0,
     cropShape:pc.SEMANTIC_ATTR11,cropOrigin:pc.SEMANTIC_ATTR15}});
 mesh.setPositions([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0]);mesh.setUvs(0,[0,1,1,1,1,0,0,0]);
 mesh.setIndices([0,1,2,0,2,3]);mesh.update(pc.PRIMITIVE_TRIANGLES);
 const right=new Float32Array(3),up=new Float32Array(3),light=new Float32Array(3);
 material.cull=pc.CULLFACE_NONE;material.setParameter("cropAtlas",texture);
 material.setParameter("cropRight",right);material.setParameter("cropUp",up);material.setParameter("cropLight",light);
 material.update();
 const instance=new pc.MeshInstance(mesh,material);
 instance.setInstancing(buffer,false);instance.instancingCount=0;
 entity.enabled=false;entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:false});
 parent.addChild(entity);
 app.once("destroy",()=>{entity.destroy();mesh.destroy();buffer.destroy();material.destroy();texture.destroy();});
 let signature="",rootHash=0,count=0;
 return {
  update(visible:boolean,tiles:readonly CropTile[],focus:{x:number;z:number},camera:pc.Entity,tint:ArrayLike<number>){
   entity.enabled=visible&&tiles.length>0;if(!entity.enabled)return;
   const next=frame.stats.rebases+"/"+tiles.map(t=>t.serial).join("/");
   if(next!==signature){
    signature=next;
    const cards=fieldCropCards(tiles.map(t=>t.receipts),focus);count=cards.length;rootHash=2166136261;
    for(let j=0;j<count;j++){
     const r=cards[j],p=frame.sourceToRender(r.x,r.z,r.y),i=j*8;
     rootHash=Math.imul(rootHash^Math.round(r.x*1e6),16777619);
     rootHash=Math.imul(rootHash^Math.round(r.z*1e6),16777619);
     data.set([elevationToRenderY(r.widthM),elevationToRenderY(r.heightM),r.style,r.shade,p.x,p.y,p.z,1],i);
    }
    buffer.setData(data.buffer);instance.instancingCount=count;
   }
   const a=camera.right,b=camera.up;
   right.set([a.x,a.y,a.z]);up.set(billboardRisingAxis([b.x,b.y,b.z]));light.set(tint);
  },
  evidence(){return {count:entity.enabled?count:0,draws:entity.enabled&&count?1:0,triangles:entity.enabled?count*2:0,
    budget:FIELD_CROP_CARD_LIMIT,instanceBytes:data.byteLength,atlasBytes:CELL*CELL*2*4,rootHash:entity.enabled?(rootHash>>>0).toString(16):null};}
 };
}
