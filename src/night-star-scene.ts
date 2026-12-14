import * as pc from "playcanvas";
import {nightStarAngle,nightStarVisibility} from "./night-star-coordinates.ts";
import {nearSkySeedPhase,nearSkyWeather} from "./near-sky-weather.ts";

// PlayCanvas recognizes ImageBitmap in _isImageBrowserInterface, and its
// WebGPU uploader supports it; the public 2.23 type declaration omits it.
declare module "playcanvas" {
 interface Texture {
  setSource(source:ImageBitmap,mipLevel?:number):void;
 }
}

// Celestial-coordinate plate carrée projection (NASA SVS 3895), not galactic.
// The encoded JPG-derived source retains the original orientation and full sphere.
import type {NearSkyCelestial} from "./near-sky-celestial.ts";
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
// PlayCanvas extracts one uniform per declaration, even when GLSL accepts a list.
uniform vec3 starForward;
uniform vec3 starRight;
uniform vec3 starUp;
uniform vec3 starBase;
uniform vec4 starState;
uniform vec3 skyWeather;
uniform vec4 skyCaster;
uniform float skyMoon;
vec3 skyDisk(vec3 ray){
 vec3 dir=skyCaster.xyz;
 float r=mix(.010,.012,skyMoon);
 float outer=1.-smoothstep(r-.0014,r+.0014,length(ray-dir));
 vec3 side=normalize(cross(dir,vec3(0.,1.,0.))+vec3(.00001,0.,0.));
 vec3 cut=normalize(dir+side*.006+vec3(0.,.004,0.));
 float inner=1.-smoothstep(.011,.014,length(ray-cut));
 float mask=outer*(1.-inner*skyMoon)*skyCaster.w*smoothstep(0.,.018,ray.y);
 return mix(vec3(1.,.88,.59),vec3(.73,.82,1.),skyMoon)*mask;
}
float skyHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float skyNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(skyHash(i),skyHash(i+vec2(1.,0.)),f.x),
  mix(skyHash(i+vec2(0.,1.)),skyHash(i+vec2(1.)),f.x),f.y);
}
vec3 skyColor(vec3 ray){
 float y=clamp(ray.y,0.,1.), d=skyWeather.z;
 vec3 zenith=mix(vec3(.018,.035,.095),vec3(.22,.48,.71),d);
 vec3 gradient=mix(starBase,zenith,smoothstep(.015,.85,y)*(.76+.24*d));
 vec2 p=4.2*ray.xz/max(.2,y+.18)+skyWeather.xy;
 float shape=.64*skyNoise(p)+.24*skyNoise(p*2.18+7.)+.12*skyNoise(p*4.1-3.);
 float cloud=smoothstep(.47,.73,shape)*smoothstep(.07,.29,y)*smoothstep(.42,.93,d);
 return mix(gradient,mix(gradient,vec3(.96,.95,.88),.72),cloud);
}
void main(){
 const float tau=6.28318530718;
 vec3 ray=normalize(starForward+starUv.x*starRight+starUv.y*starUp);
 float latS=starState.x,latC=starState.y,n=-ray.z;
 float a=atan(-ray.x,ray.y*latC-n*latS);
 float dec=asin(clamp(ray.y*latS+n*latC,-1.,1.));
 vec2 uv=vec2(.5-(starState.z-a)/tau,.5-dec/3.14159265);
 vec3 stars=texture2D(starMap,uv).rgb;
 stars=max(vec3(0.),stars-.085)*.92;
 gl_FragColor=vec4(skyColor(ray)+stars*smoothstep(.012,.19,ray.y)*starState.w+skyDisk(ray),1.);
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
uniform skyWeather: vec3f;
uniform skyCaster: vec4f;
uniform skyMoon: f32;
fn skyDisk(ray:vec3f)->vec3f{
 let dir=uniform.skyCaster.xyz;
 let moon=uniform.skyMoon;
 let r=mix(.010,.012,moon);
 let outer=1.-smoothstep(r-.0014,r+.0014,length(ray-dir));
 let side=normalize(cross(dir,vec3f(0.,1.,0.))+vec3f(.00001,0.,0.));
 let cut=normalize(dir+side*.006+vec3f(0.,.004,0.));
 let inner=1.-smoothstep(.011,.014,length(ray-cut));
 let mask=outer*(1.-inner*moon)*uniform.skyCaster.w*smoothstep(0.,.018,ray.y);
 return mix(vec3f(1.,.88,.59),vec3f(.73,.82,1.),moon)*mask;
}
fn skyHash(p:vec2f)->f32{return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453);}
fn skyNoise(p:vec2f)->f32{
 let i=floor(p);let t=fract(p);let f=t*t*(3.-2.*t);
 return mix(mix(skyHash(i),skyHash(i+vec2f(1.,0.)),f.x),
  mix(skyHash(i+vec2f(0.,1.)),skyHash(i+vec2f(1.)),f.x),f.y);
}
fn skyColor(ray:vec3f)->vec3f{
 let y=clamp(ray.y,0.,1.);let d=uniform.skyWeather.z;
 let zenith=mix(vec3f(.018,.035,.095),vec3f(.22,.48,.71),d);
 let gradient=mix(uniform.starBase,zenith,smoothstep(.015,.85,y)*(.76+.24*d));
 let p=4.2*ray.xz/max(.2,y+.18)+uniform.skyWeather.xy;
 let shape=.64*skyNoise(p)+.24*skyNoise(p*2.18+7.)+.12*skyNoise(p*4.1-3.);
 let cloud=smoothstep(.47,.73,shape)*smoothstep(.07,.29,y)*smoothstep(.42,.93,d);
 return mix(gradient,mix(gradient,vec3f(.96,.95,.88),.72),cloud);
}
@fragment fn fragmentMain(i:FragmentInput)->FragmentOutput{
 var o:FragmentOutput;
 let tau=6.28318530718;
 let ray=normalize(uniform.starForward+i.starUv.x*uniform.starRight+i.starUv.y*uniform.starUp);
 let latS=uniform.starState.x;let latC=uniform.starState.y;let n=-ray.z;
 let a=atan2(-ray.x,ray.y*latC-n*latS);
 let dec=asin(clamp(ray.y*latS+n*latC,-1.,1.));
 let uv=vec2f(.5-(uniform.starState.z-a)/tau,.5-dec/3.14159265);
 let stars=max(vec3f(0.),textureSample(starMap,starMapSampler,uv).rgb-vec3f(.085))*.92;
 o.color=vec4f(skyColor(ray)+stars*smoothstep(.012,.19,ray.y)*uniform.starState.w+skyDisk(ray),1.);return o;
}`;
export function createNightStarScene(app:pc.AppBase,worldSeed:string){
 const layer=new pc.Layer({name:"FPS weather and night star backdrop"});
 app.scene.layers.insertOpaque(layer,0);
 const entity=new pc.Entity("FPS night stars");entity.enabled=false;
 const mesh=new pc.Mesh(app.graphicsDevice);
 mesh.setPositions([-1,-1,0,1,-1,0,1,1,0,-1,1,0]);mesh.setIndices([0,1,2,0,2,3]);mesh.update();
 const mat=new pc.ShaderMaterial({uniqueName:"FpsNightStarMap",vertexGLSL:vs,fragmentGLSL:fs,vertexWGSL:vw,fragmentWGSL:fw,attributes:{vertex_position:pc.SEMANTIC_POSITION}});
 mat.cull=pc.CULLFACE_NONE;mat.depthTest=false;mat.depthWrite=false;mat.update();
 const draw=new pc.MeshInstance(mesh,mat);draw.cull=false;
 entity.addComponent("render",{meshInstances:[draw],layers:[layer.id],castShadows:false,receiveShadows:false});app.root.addChild(entity);
 const forward=new Float32Array(3),right=new Float32Array(3),up=new Float32Array(3),base=new Float32Array(3),state=new Float32Array(4);
 const caster=new Float32Array([0,1,0,0]);
 const weather=new Float32Array(3),seedPhase=nearSkySeedPhase(worldSeed);
 const blank=new pc.Texture(app.graphicsDevice,{width:1,height:1,format:pc.PIXELFORMAT_RGBA8,mipmaps:false});
 const blankPixels=blank.lock() as Uint8Array;blankPixels.set([0,0,0,255]);blank.unlock();
 mat.setParameter("starMap",blank);mat.setParameter("skyWeather",weather);mat.setParameter("skyCaster",caster);mat.setParameter("skyMoon",0);
 mat.setParameter("starForward",forward);mat.setParameter("starRight",right);mat.setParameter("starUp",up);
 mat.setParameter("starBase",base);mat.setParameter("starState",state);
 let tex:pc.Texture|undefined,bitmap:ImageBitmap|undefined,started=false,disposed=false,angle=0,weight=0;
 let visibleCaster:NearSkyCelestial["kind"]="none";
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
 app.once("destroy",()=>{disposed=true;entity.destroy();mesh.destroy();mat.destroy();tex?.destroy();blank.destroy();bitmap?.close();});
 return {layer,
  update(camera:pc.Entity,active:boolean,second:number,latitude:number,daylight:number,sky:pc.Color,casterDirection?:pc.Vec3,celestial?:NearSkyCelestial){
   const c=camera.camera;
   weight=active?nightStarVisibility(daylight):0;
   if(weight>.001&&!started)load();
   entity.enabled=active&&c?.projection===pc.PROJECTION_PERSPECTIVE;
   if(!c||!entity.enabled){visibleCaster="none";return;}
   angle=nightStarAngle(second);
   const tan=Math.tan(c.fov*Math.PI/360),y=c.horizontalFov?tan/c.aspectRatio:tan;
   basis(forward,camera.forward);basis(right,camera.right,y*c.aspectRatio);basis(up,camera.up,y);
   base.set([sky.r,sky.g,sky.b]);state.set([Math.sin(latitude),Math.cos(latitude),angle,tex?weight:0]);
   weather.set(nearSkyWeather(second,seedPhase,daylight));
   if(casterDirection)basis(caster,casterDirection);
   caster[3]=celestial?.strength??0;
   visibleCaster=celestial?.kind??"none";
   mat.setParameter("skyMoon",visibleCaster==="moon"?1:0);
  },
  evidence:()=>({visible:entity.enabled&&!!tex&&weight>.001,angle,weight,loaded:!!tex,draws:entity.enabled?1:0,celestial:visibleCaster==="none"?null:{kind:visibleCaster,direction:[caster[0],caster[1],caster[2]],strength:caster[3]}})};
}
