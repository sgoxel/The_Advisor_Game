import * as pc from "playcanvas";
import {nasaStarTexture} from "./nasa-star-texture.ts";
import {starTwinkleGLSL,starTwinkleWGSL} from "./star-twinkle.ts";

const vertexGLSL=`attribute vec3 vertex_position;varying vec2 uv;
void main(){uv=vertex_position.xy;gl_Position=vec4(uv,0.,1.);}`;
const vertexWGSL=`
attribute vertex_position: vec3f;
varying uv: vec2f;
@vertex fn vertexMain(i:VertexInput)->VertexOutput {
 var o:VertexOutput;o.uv=i.vertex_position.xy;o.position=vec4f(o.uv,0.,1.);return o;
}`;
const fragmentGLSL=`varying vec2 uv;
uniform sampler2D starMap;
uniform vec3 forwardRay,rightRay,upRay;
uniform vec2 starTwinkle;
${starTwinkleGLSL}
void main(){
 vec3 d=normalize(forwardRay+uv.x*rightRay+uv.y*upRay);
 vec2 texel=vec2(.5+atan(d.x,d.z)/6.28318530718,.5-asin(clamp(d.y,-1.,1.))/3.14159265359);
 vec3 sampleColor=texture2D(starMap,texel).rgb;
 vec3 stars=max(vec3(0.),sampleColor-.085)*starTwinkleGain(texel,max(max(sampleColor.r,sampleColor.g),sampleColor.b),starTwinkle);
 gl_FragColor=vec4(vec3(.029,.043,.043)+stars*.85,1.);
}`;
const fragmentWGSL=`
varying uv: vec2f;
var starMap: texture_2d<f32>;
var starMapSampler: sampler;
uniform forwardRay: vec3f;
uniform rightRay: vec3f;
uniform upRay: vec3f;
uniform starTwinkle: vec2f;
${starTwinkleWGSL}
@fragment fn fragmentMain(i:FragmentInput)->FragmentOutput {
 var o:FragmentOutput;
 let d=normalize(uniform.forwardRay+i.uv.x*uniform.rightRay+i.uv.y*uniform.upRay);
 let texel=vec2f(.5+atan2(d.x,d.z)/6.28318530718,.5-asin(clamp(d.y,-1.,1.))/3.14159265359);
 let sampleColor=textureSample(starMap,starMapSampler,texel).rgb;
 let stars=max(vec3f(0.),sampleColor-.085)*starTwinkleGain(texel,max(max(sampleColor.r,sampleColor.g),sampleColor.b),uniform.starTwinkle);
 o.color=vec4f(vec3f(.029,.043,.043)+stars*.85,1.);return o;
}`;

export const GLOBE_STAR_SLOPE = .52;
const fwd = new pc.Vec3(0,0,-1);
const right = new pc.Vec3(1,0,0);
const up = new pc.Vec3(0,1,0);
/** Camera orientation in the exact rendered globe's local coordinates.
 * A direction samples the inside of an infinitely distant sphere, so neither
 * the orthographic terrain lens nor camera translation changes star placement. */
export function globeStarCameraRotation(globe:pc.Quat,camera:pc.Quat,out=new pc.Quat()):pc.Quat {
 return out.copy(globe).invert().mul(camera);
}

export function createGlobeStars(app:pc.AppBase){
 const layer=new pc.Layer({name:"Globe NASA star backdrop"});
 app.scene.layers.insertOpaque(layer,0);
 const entity=new pc.Entity("Globe star background");
 entity.enabled=false;
 const mesh=new pc.Mesh(app.graphicsDevice);
 mesh.setPositions([-1,-1,0,1,-1,0,1,1,0,-1,1,0]);mesh.setIndices([0,1,2,0,2,3]);mesh.update();
 const mat=new pc.ShaderMaterial({uniqueName:"GlobeStarBackdrop",vertexGLSL,vertexWGSL,fragmentGLSL,fragmentWGSL,attributes:{vertex_position:pc.SEMANTIC_POSITION}});
 mat.cull=pc.CULLFACE_NONE;mat.depthTest=false;mat.depthWrite=false;mat.update();
 const draw=new pc.MeshInstance(mesh,mat);draw.cull=false;
 // Screen-space color-only backdrop, never a physical pick/depth surface.
 draw.pick=false;
 entity.addComponent("render",{meshInstances:[draw],layers:[layer.id],castShadows:false,receiveShadows:false});app.root.addChild(entity);
 const dirs=[new Float32Array(3),new Float32Array(3),new Float32Array(3)];
 ["forwardRay","rightRay","upRay"].forEach((name,i)=>mat.setParameter(name,dirs[i]));
 const rotation=new pc.Quat(), temp=new pc.Vec3(), twinkle=new Float32Array(2);
 mat.setParameter("starTwinkle",twinkle);
 let active=false, started=false, loaded=false, disposed=false;
 function write(arr:Float32Array,v:pc.Vec3,gain:number) {
  rotation.transformVector(v,temp);
  arr[0]=temp.x*gain;arr[1]=temp.y*gain;arr[2]=temp.z*gain;
 }
 app.once("destroy",()=>{disposed=true;entity.destroy();mesh.destroy();mat.destroy();});
 return {layer,
  setTwinkle(state:readonly [number,number]){if(active)twinkle.set(state);},
  update(camera:pc.Entity,globeRotation:pc.Quat,visible:boolean){
   active=visible;
   entity.enabled=active&&loaded;
   if(!active)return;
   if(!started){started=true;void nasaStarTexture(app).then(texture=>{
    if(disposed||!texture)return;
    mat.setParameter("starMap",texture);loaded=true;entity.enabled=active;
   });}
   globeStarCameraRotation(globeRotation,camera.getRotation(),rotation);
   write(dirs[0],fwd,1);write(dirs[1],right,GLOBE_STAR_SLOPE*(camera.camera?.aspectRatio??1));
   write(dirs[2],up,GLOBE_STAR_SLOPE);
  },
  evidence:()=>({loaded,draws:entity.enabled?1:0,twinkle:entity.enabled?[...twinkle]:null,forward:[...dirs[0]],right:[...dirs[1]],up:[...dirs[2]]}),
 };
}
