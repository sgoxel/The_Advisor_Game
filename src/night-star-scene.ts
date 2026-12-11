import * as pc from "playcanvas";
import {nightStarAngle,nightStarVisibility} from "./night-star-coordinates.ts";

// PlayCanvas recognizes ImageBitmap in _isImageBrowserInterface, and its
// WebGPU uploader supports it; the public 2.23 type declaration omits it.
declare module "playcanvas" {
 interface Texture {
  setSource(source:ImageBitmap,mipLevel?:number):void;
 }
}

// Celestial-coordinate plate carrée projection (NASA SVS 3895), not galactic.
// The encoded JPG-derived source retains the original orientation and full sphere.
const mapUrl=new URL("./assets/nasa-stars-2k.webp",import.meta.url).href;
const vs=`attribute vec3 vertex_position;varying vec2 starUv;
void main(){starUv=vertex_position.xy;gl_Position=vec4(starUv,0.,1.);}`;
// PlayCanvas extracts WGSL interface declarations and shader resources one line at a time.
const vw=`
attribute vertex_position: vec3f;
varying starUv: vec2f;
@vertex fn vertexMain(i:VertexInput)->VertexOutput{
 var o:VertexOutput;o.starUv=i.vertex_position.xy;o.position=vec4f(o.starUv,0.,1.);return o;}`;
const fs=`varying vec2 starUv;
uniform sampler2D starMap;
uniform vec3 starForward,starRight,starUp,starBase;
uniform vec4 starState;
void main(){
 const float tau=6.28318530718;
 vec3 ray=normalize(starForward+starUv.x*starRight+starUv.y*starUp);
 float latS=starState.x,latC=starState.y,n=-ray.z;
 float a=atan(-ray.x,ray.y*latC-n*latS);
 float dec=asin(clamp(ray.y*latS+n*latC,-1.,1.));
 vec2 uv=vec2(.5-(starState.z-a)/tau,.5-dec/3.14159265);
 vec3 stars=texture2D(starMap,uv).rgb;
 stars=max(vec3(0.),stars-.085)*.92;
 gl_FragColor=vec4(starBase+stars*smoothstep(.012,.19,ray.y)*starState.w,1.);
}`;
const fw=`
varying starUv: vec2f;
var starMap: texture_2d<f32>;
var starMapSampler: sampler;
uniform starForward: vec3f;
uniform starRight: vec3f;
uniform starUp: vec3f;
uniform starBase: vec3f;
uniform starState: vec4f;
@fragment fn fragmentMain(i:FragmentInput)->FragmentOutput{
 var o:FragmentOutput;
 let tau=6.28318530718;
 let ray=normalize(uniform.starForward+i.starUv.x*uniform.starRight+i.starUv.y*uniform.starUp);
 let latS=uniform.starState.x;let latC=uniform.starState.y;let n=-ray.z;
 let a=atan2(-ray.x,ray.y*latC-n*latS);
 let dec=asin(clamp(ray.y*latS+n*latC,-1.,1.));
 let uv=vec2f(.5-(uniform.starState.z-a)/tau,.5-dec/3.14159265);
 let stars=max(vec3f(0.),textureSample(starMap,starMapSampler,uv).rgb-vec3f(.085))*.92;
 o.color=vec4f(uniform.starBase+stars*smoothstep(.012,.19,ray.y)*uniform.starState.w,1.);return o;
}`;
export function createNightStarScene(app:pc.AppBase){
 const layer=new pc.Layer({name:"FPS night star backdrop"});
 app.scene.layers.insertOpaque(layer,0);
 const entity=new pc.Entity("FPS night stars");entity.enabled=false;
 const mesh=new pc.Mesh(app.graphicsDevice);
 mesh.setPositions([-1,-1,0,1,-1,0,1,1,0,-1,1,0]);mesh.setIndices([0,1,2,0,2,3]);mesh.update();
 const mat=new pc.ShaderMaterial({uniqueName:"FpsNightStarMap",vertexGLSL:vs,fragmentGLSL:fs,vertexWGSL:vw,fragmentWGSL:fw,attributes:{vertex_position:pc.SEMANTIC_POSITION}});
 mat.cull=pc.CULLFACE_NONE;mat.depthTest=false;mat.depthWrite=false;mat.update();
 const draw=new pc.MeshInstance(mesh,mat);draw.cull=false;
 entity.addComponent("render",{meshInstances:[draw],layers:[layer.id],castShadows:false,receiveShadows:false});app.root.addChild(entity);
 const forward=new Float32Array(3),right=new Float32Array(3),up=new Float32Array(3),base=new Float32Array(3),state=new Float32Array(4);
 mat.setParameter("starForward",forward);mat.setParameter("starRight",right);mat.setParameter("starUp",up);
 mat.setParameter("starBase",base);mat.setParameter("starState",state);
 let tex:pc.Texture|undefined,bitmap:ImageBitmap|undefined,started=false,disposed=false,angle=0,weight=0;
 const basis=(out:Float32Array,v:pc.Vec3,gain=1)=>{out[0]=v.x*gain;out[1]=v.y*gain;out[2]=v.z*gain;};
 const load=()=>{
  started=true;
  const image=new Image();
  image.onload=async()=>{
   if(disposed||image.naturalWidth!==2048||image.naturalHeight!==1024)return;
   // WebGPU uploads ImageBitmap/Canvas pixel data, not a detached HTMLImageElement.
   // Retain the bitmap for device restoration and release it with the texture.
   if(app.graphicsDevice.isWebGPU){
    try{bitmap=await createImageBitmap(image);}
    catch(e){console.warn("Night star texture decode failed",e);return;}
    if(disposed){bitmap.close();bitmap=undefined;return;}
   }
   tex=new pc.Texture(app.graphicsDevice,{
      name:"NASA SVS 3895 celestial star map",width:2048,height:1024,mipmaps:true,flipY:false,
      addressU:pc.ADDRESS_REPEAT,addressV:pc.ADDRESS_CLAMP_TO_EDGE,
      minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR,magFilter:pc.FILTER_LINEAR});
   if(bitmap)tex.setSource(bitmap);else tex.setSource(image);
   mat.setParameter("starMap",tex);
  };
  image.src=mapUrl;
 };
 app.once("destroy",()=>{disposed=true;entity.destroy();mesh.destroy();mat.destroy();tex?.destroy();bitmap?.close();});
 return {layer,
  update(camera:pc.Entity,active:boolean,second:number,latitude:number,daylight:number,sky:pc.Color){
   const c=camera.camera;
   weight=active?nightStarVisibility(daylight):0;
   if(weight>.001&&!started)load();
   entity.enabled=!!tex&&weight>.001&&c?.projection===pc.PROJECTION_PERSPECTIVE;
   if(!c||!entity.enabled)return;
   angle=nightStarAngle(second);
   const tan=Math.tan(c.fov*Math.PI/360),y=c.horizontalFov?tan/c.aspectRatio:tan;
   basis(forward,camera.forward);basis(right,camera.right,y*c.aspectRatio);basis(up,camera.up,y);
   base.set([sky.r,sky.g,sky.b]);state.set([Math.sin(latitude),Math.cos(latitude),angle,weight]);
  },
  evidence:()=>({visible:entity.enabled,angle,weight,loaded:!!tex,draws:entity.enabled?1:0})};
}
