import * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "./planet.ts";
import {LIT_DIFFUSE_GLSL,LIT_DIFFUSE_WGSL,LIT_NORMAL_GLSL,LIT_NORMAL_WGSL,LIT_GLOSS_GLSL,LIT_GLOSS_WGSL} from "./surface-detail.ts";
import {mineSurfaceSeedPhase} from "./mine-surface-encoding.ts";

/** One existing opaque draw, no texture file, vertex attribute or light
 * added. Baked irradiance is modulated by the very same procedural
 * reflectance as diffuse light; grooves bend the world normal via derivatives. */
export function mineSurfaceChunks(w:boolean,raw=false){
 const V=w?"vec3f":"vec3",D=w?"let":"float",VD=w?"let":"vec3",
  dx=w?"dpdx":"dFdx",dy=w?"dpdy":"dFdy",origin=w?"uniform.mineStoneOrigin":"mineStoneOrigin",
  phase=w?"uniform.mineStonePhase":"mineStonePhase";
 const fn=(name:string)=>w?`fn ${name}(p: vec3f) -> f32`:`float ${name}(vec3 p)`;
 const declaration=(w
  ?"uniform mineStoneOrigin: vec3f; uniform mineStonePhase: vec3f; var<private> sdMul: vec3f = vec3f(1.0); var<private> sdGrad: vec3f = vec3f(0.0); var<private> mineEnergy: f32 = 0.0; var<private> sdGloss: f32 = 0.04;"
  :"uniform vec3 mineStoneOrigin; uniform vec3 mineStonePhase; vec3 sdMul = vec3(1.0); vec3 sdGrad = vec3(0.0); float mineEnergy = 0.0; float sdGloss = 0.04;")+`
  ${fn("mineHash")}{
   ${VD} k=fract(p*${V}(.1031,.1096,.11369));
   ${VD} j=k+${V}(dot(k,k.yzx+${V}(33.33)));
   return fract((j.x+j.y)*j.z);
  }
  ${fn("mineNoise")}{
   ${VD} q=floor(p); ${VD} t=fract(p); ${VD} f=t*t*(3.0-2.0*t);
   ${D} a=mix(mineHash(q),mineHash(q+${V}(1.,0.,0.)),f.x);
   ${D} b=mix(mineHash(q+${V}(0.,1.,0.)),mineHash(q+${V}(1.,1.,0.)),f.x);
   ${D} c=mix(mineHash(q+${V}(0.,0.,1.)),mineHash(q+${V}(1.,0.,1.)),f.x);
   ${D} d=mix(mineHash(q+${V}(0.,1.,1.)),mineHash(q+${V}(1.,1.,1.)),f.x);
   return mix(mix(a,b,f.y),mix(c,d,f.y),f.z);
  }`;
 const main=`
 #ifdef FORWARD_PASS
 {
  ${D} code=255.0*vVertexColor.a;
  ${D} kind=floor((code+.01)/64.0);
  ${raw?"":"mineEnergy=clamp((code-64.0*kind)/63.0,0.0,1.0);"}
  ${D} fixture=step(2.5,kind);
  ${D} wood=step(1.5,kind)*(1.0-fixture);
  ${D} earth=1.0-step(.5,kind);
  ${VD} metre=(vPositionW-${origin})*${CANONICAL_METRES_PER_SOURCE_UNIT.toFixed(6)};
  ${VD} rx=${dx}(metre); ${VD} ry=${dy}(metre);
  ${D} fp=max(length(rx),length(ry));
  ${D} fade=(1.0-smoothstep(.036,.19,fp))*(1.0-fixture)${raw?"*(1.0-wood)":""};
  ${D} grainFade=(1.0-smoothstep(.018,.069,fp));
  ${VD} p=metre+${phase};
  ${VD} coarseScale=mix(mix(${V}(2.5,3.3,2.8),${V}(4.8,3.8,4.7),earth),${V}(3.4,.65,3.6),wood);
  ${VD} fineScale=mix(mix(${V}(17.3,19.4,16.7),${V}(24.6,19.1,23.1),earth),${V}(20.0,1.4,19.0),wood);
  ${D} coarse=mineNoise(p*coarseScale);
  ${D} fine=mineNoise(p*fineScale);
  // Stone floor in built dungeons and rock ceiling share the existing
  // packed stone class but have exact native signed normals. Earth support
  // remains the existing authored earth class; no packed light bit changes.
  ${D} stone=(1.0-earth)*(1.0-wood)*(1.0-fixture);
  ${D} floorStone=stone*smoothstep(.60,.94,vNormalW.y);
  ${D} ceilingStone=stone*smoothstep(.60,.94,-vNormalW.y);
  ${D} roleBand=1.0-.82*floorStone-.45*ceilingStone;
  ${D} band=sin(p.y*8.2+coarse*5.1+fine*1.4)*(1.0-earth)*(1.0-wood)*roleBand;
  ${D} grain=sin((p.x+p.z*.71)*41.0+coarse*8.3+fine*3.8)*wood;
  ${D} veins=(smoothstep(.58,.87,abs(sin(p.y*14.2+coarse*8.2+fine*3.6)))-.42)*(1.0-earth)*(1.0-wood);
  ${D} detail=(coarse-.5)*.40+(fine-.5)*.87*grainFade+band*.095+grain*.11*grainFade-veins*.13*grainFade*roleBand;
  ${D} height=((coarse-.5)*.031+(fine-.5)*.011*grainFade+band*.005+grain*.004*grainFade-veins*.003*grainFade*roleBand)*fade*(1.0-.42*floorStone-.20*ceilingStone);
  ${VD} geomN=normalize(cross(rx,ry)+${V}(0.,1e-12,0.));
  ${VD} ux=cross(ry,geomN); ${VD} uy=cross(geomN,rx); ${D} det=dot(rx,ux);
  sdGrad=sign(det)*(${dx}(height)*ux+${dy}(height)*uy)/max(abs(det),1e-9);
  ${D} relief=clamp(dot(sdGrad,${V}(.42,.72,.25)),-.11,.11);
  ${VD} stoneTone=mix(mix(${V}(.87,.98,1.05),${V}(1.06,1.01,.93),floorStone),${V}(.93,.97,1.06),ceilingStone);
  ${VD} tone=mix(mix(stoneTone,${V}(1.03,.94,.82),earth),${V}(1.04,.80,.56),wood);
  sdGloss=.04+(.02*stone+.045*floorStone-.025*ceilingStone-.02*earth)*fade;
  sdMul=mix(tone,${V}(1.0),${raw?"max(wood,fixture)":"fixture"})*${V}(clamp(1.0+detail*fade+relief,.56,1.38));${raw?"\n  sdGrad=sdGrad*(1.0-wood)*(1.0-fixture); sdMul=mix(sdMul,"+V+"(1.0),max(wood,fixture));":""}
 }
 #endif`;
 const emission=`
 ${w?"uniform material_emissive: vec3f; uniform material_emissiveIntensity: f32;":"uniform vec3 material_emissive; uniform float material_emissiveIntensity;"}
 ${w?"fn":"void"} getEmission(){
  dEmission=${w?"uniform.":""}material_emissive*${w?"uniform.":""}material_emissiveIntensity*mineEnergy*sdMul;
 }`;
 return {declaration,main,emission};
}
export function installMineSurfaceMaterial(material:pc.StandardMaterial,owner:string){
 material.name="Shallow mine seeded earth, rock and timber";
 material.emissive.set(.9,.72,.52);
 material.emissiveVertexColor=true;material.emissiveVertexColorChannel="aaa";
 material.setParameter("mineStoneOrigin",new Float32Array(3));
 material.setParameter("mineStonePhase",new Float32Array(mineSurfaceSeedPhase(owner)));
 for(const w of [false,true]){
  const c=material.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL),s=mineSurfaceChunks(w);
  c.set("litUserDeclarationPS",s.declaration);c.set("litUserMainStartPS",s.main);
  c.set("diffusePS",w?LIT_DIFFUSE_WGSL:LIT_DIFFUSE_GLSL);
  c.set("normalMapPS",w?LIT_NORMAL_WGSL:LIT_NORMAL_GLSL);
  c.set("glossPS",w?LIT_GLOSS_WGSL:LIT_GLOSS_GLSL);
  c.set("emissivePS",s.emission);
 }
}

/** Raw mine render tags encode kind only. Reuse the native noise/derivative
 * response for earth/stone, preserve timber/fixture appearance, no emissive
 * channel and no additional light or texture. */
export function installRawMineSurfaceMaterial(material:pc.StandardMaterial,owner:string){
 material.name="Raw native mine earth and stone";
 material.setParameter("mineStoneOrigin",new Float32Array(3));
 material.setParameter("mineStonePhase",new Float32Array(mineSurfaceSeedPhase(owner)));
 for(const w of [false,true]){
  const c=material.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL),s=mineSurfaceChunks(w,true);
  c.set("litUserDeclarationPS",s.declaration);c.set("litUserMainStartPS",s.main);
  c.set("diffusePS",w?LIT_DIFFUSE_WGSL:LIT_DIFFUSE_GLSL);
  c.set("normalMapPS",w?LIT_NORMAL_WGSL:LIT_NORMAL_GLSL);
  c.set("glossPS",w?LIT_GLOSS_WGSL:LIT_GLOSS_GLSL);
 }
}
