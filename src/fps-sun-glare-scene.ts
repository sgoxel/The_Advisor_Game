import * as pc from "playcanvas";
import { fpsSunGlare } from "./fps-sun-glare.ts";
import type { NearSkyCelestial } from "./near-sky-celestial.ts";

// One small quad after the opaque depth grab. The center uses real visible scene
// depth, and the hardware depth test keeps the halo off visible terrain/roofs.
const glslVertex = `
attribute vec3 vertex_position;
uniform vec4 sunQuad;
uniform float sunGain;
uniform highp sampler2D uSceneDepthMap;
varying vec2 haloUv;
varying float haloGain;
void main() {
  ivec2 size=textureSize(uSceneDepthMap,0);
  ivec2 c=clamp(ivec2((sunQuad.xy*.5+.5)*vec2(size)),ivec2(0),size-1);
  float center=step(1.0,texelFetch(uSceneDepthMap,c,0).r);
  float edge=0.0;
  for(int i=0;i<4;i++){
    ivec2 d=i<2?ivec2(i==0?-2:2,0):ivec2(0,i==2?-2:2);
    edge+=step(1.0,texelFetch(uSceneDepthMap,clamp(c+d,ivec2(0),size-1),0).r);
  }
  haloGain=sunGain*center*(.45+.1375*edge);
  haloUv=vertex_position.xy;
  gl_Position=vec4(sunQuad.xy+haloUv*sunQuad.zw,1.,1.);
}`;
const glslFragment = `
varying vec2 haloUv;
varying float haloGain;
void main() {
  float t=max(0.,1.-dot(haloUv,haloUv));
  gl_FragColor=vec4(vec3(1.,.79,.49)*haloGain*t*t*t,0.);
}`;
const wgslVertex = `
attribute vertex_position: vec3f;
varying haloUv: vec2f;
varying haloGain: f32;
uniform sunQuad: vec4f;
uniform sunGain: f32;
var uSceneDepthMap: texture_2d<uff>;
@vertex fn vertexMain(i:VertexInput)->VertexOutput{
  var o:VertexOutput;
  let size=vec2i(textureDimensions(uSceneDepthMap,0));
  let hi=size-vec2i(1);
  let uv=vec2f(uniform.sunQuad.x*.5+.5,.5-uniform.sunQuad.y*.5);
  let c=clamp(vec2i(uv*vec2f(size)),vec2i(0),hi);
  let center=step(1.0,textureLoad(uSceneDepthMap,c,0).r);
  let offsets=array<vec2i,4>(vec2i(-2,0),vec2i(2,0),vec2i(0,-2),vec2i(0,2));
  var edge=0.0;
  for(var j=0;j<4;j++){
    edge+=step(1.0,textureLoad(uSceneDepthMap,clamp(c+offsets[j],vec2i(0),hi),0).r);
  }
  o.haloGain=uniform.sunGain*center*(.45+.1375*edge);
  o.haloUv=i.vertex_position.xy;
  o.position=vec4f(uniform.sunQuad.xy+o.haloUv*uniform.sunQuad.zw,1.,1.);
  return o;
}`;
const wgslFragment = `
varying haloUv: vec2f;
varying haloGain: f32;
@fragment fn fragmentMain(i:FragmentInput)->FragmentOutput{
  var o:FragmentOutput;
  let t=max(0.,1.-dot(i.haloUv,i.haloUv));
  o.color=vec4f(vec3f(1.,.79,.49)*i.haloGain*t*t*t,0.);
  return o;
}`;

export function createFpsSunGlareScene(app: pc.AppBase, camera: pc.Entity) {
  const c = camera.camera!;
  const layers = app.scene.layers;
  const layer = new pc.Layer({ name: "FPS sun glare" });
  const world = layers.getLayerById(pc.LAYERID_WORLD);
  if (world) layers.insertTransparent(layer, layers.getTransparentIndex(world) + 1);
  else layers.pushTransparent(layer);
  c.layers = [...c.layers, layer.id];
  const entity = new pc.Entity("FPS sun halo");
  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0]);
  mesh.setIndices([0,1,2,0,2,3]);
  mesh.update();
  const material = new pc.ShaderMaterial({uniqueName:"AdvisorFpsSunGlare",
    vertexGLSL:glslVertex, fragmentGLSL:glslFragment, vertexWGSL:wgslVertex, fragmentWGSL:wgslFragment,
    attributes:{vertex_position:pc.SEMANTIC_POSITION}});
  material.blendType = pc.BLEND_ADDITIVE;
  material.depthTest = true;
  material.depthFunc = pc.FUNC_LESSEQUAL;
  material.depthWrite = false;
  material.cull = pc.CULLFACE_NONE;
  material.update();
  const q = new Float32Array(4), draw = new pc.MeshInstance(mesh, material);
  draw.cull = false;
 // Additive screen-space glow writes no physical depth and is not pickable.
 draw.pick=false;
  entity.addComponent("render",{meshInstances:[draw],layers:[layer.id],castShadows:false,receiveShadows:false});
  entity.enabled = false;
  app.root.addChild(entity);
  let capturing = false;
  let gain = 0;
  function capture(next: boolean) {
    if (capturing === next) return;
    c.requestSceneDepthMap(next);
    capturing = next;
  }
  app.once("destroy",()=>{capture(false);entity.destroy();mesh.destroy();material.destroy();});
  return {
    update(active: boolean, sun: pc.Vec3, caster?: NearSkyCelestial) {
      const tan = Math.tan(c.fov * Math.PI / 360);
      const y = c.horizontalFov ? tan / c.aspectRatio : tan;
      const result = fpsSunGlare(active && c.projection === pc.PROJECTION_PERSPECTIVE,
        caster,sun,camera.forward,camera.right,camera.up,y*c.aspectRatio,y,capturing);
      capture(result !== undefined);
      gain = result?.gain ?? 0;
      entity.enabled = gain > 0;
      if (!result || !entity.enabled) return;
      q[0]=result.x; q[1]=result.y; q[2]=result.radiusX; q[3]=result.radiusY;
      material.setParameter("sunQuad",q);
      material.setParameter("sunGain",gain);
    },
    evidence:()=>({active:entity.enabled,capturing,gain,
      centerNdc:entity.enabled?[q[0],q[1]]:null,
      radiusNdc:entity.enabled?[q[2],q[3]]:null}),
  };
}
