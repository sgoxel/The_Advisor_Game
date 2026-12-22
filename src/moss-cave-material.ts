import * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "./planet.ts";
import {LIT_DIFFUSE_GLSL,LIT_DIFFUSE_WGSL,LIT_NORMAL_GLSL,LIT_NORMAL_WGSL} from "./surface-detail.ts";

// One cave material, no surface classification by colour and no terrain changes.
// Vertex alpha is not opacity: 128..255 encodes local bounce on stone,
// 64 is unlit bracket and 0 is the luminous flame.
export function installMossCaveMaterial(m:pc.StandardMaterial){
  const scale=CANONICAL_METRES_PER_SOURCE_UNIT.toFixed(6);
  m.name="Moss Sunken Stair stone";
  m.emissive.set(1,1,1);
  m.setParameter("mossStoneOrigin",[0,0,0]);
  for(const w of [false,true]){
    const C=m.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL);
    const V=w?"vec3f":"vec3",D=w?"let":"float",VDecl=w?"let":"vec3",dx=w?"dpdx":"dFdx",dy=w?"dpdy":"dFdy",origin=w?"uniform.mossStoneOrigin":"mossStoneOrigin";
    const decl=w
      ?"uniform mossStoneOrigin: vec3f; var<private> sdMul: vec3f = vec3f(1.0); var<private> sdGrad: vec3f = vec3f(0.0); var<private> mossBounceShade: f32 = 1.0;"
      :"uniform vec3 mossStoneOrigin; vec3 sdMul = vec3(1.0); vec3 sdGrad = vec3(0.0); float mossBounceShade = 1.0;";
    const fn=(name:string)=>w?`fn ${name}(p: vec3f) -> f32`:`float ${name}(vec3 p)`;
    C.set("litUserDeclarationPS",decl+`
      ${fn("mossHash")} {
        ${VDecl} k = fract(p*${V}(0.1031,0.1096,0.11369));
        ${VDecl} j = k + ${V}(dot(k,k.yzx+${V}(33.33)));
        return fract((j.x+j.y)*j.z);
      }
      ${fn("mossNoise")} {
        ${VDecl} q = floor(p);
        ${VDecl} t = fract(p);
        ${VDecl} f = t*t*(3.0-2.0*t);
        ${D} a = mix(mossHash(q),mossHash(q+${V}(1.0,0.0,0.0)),f.x);
        ${D} b = mix(mossHash(q+${V}(0.0,1.0,0.0)),mossHash(q+${V}(1.0,1.0,0.0)),f.x);
        ${D} c = mix(mossHash(q+${V}(0.0,0.0,1.0)),mossHash(q+${V}(1.0,0.0,1.0)),f.x);
        ${D} d = mix(mossHash(q+${V}(0.0,1.0,1.0)),mossHash(q+${V}(1.0,1.0,1.0)),f.x);
        return mix(mix(a,b,f.y),mix(c,d,f.y),f.z);
      }
    `);
    C.set("litUserMainStartPS",`
      #ifdef FORWARD_PASS
      {
        ${VDecl} rp = (vPositionW - ${origin}) * ${scale};
        ${VDecl} rx = ${dx}(rp);
        ${VDecl} ry = ${dy}(rp);
        ${D} footprint = max(length(rx), length(ry));
        ${D} fade = (1.0-smoothstep(0.035,0.21,footprint))*step(0.498,vVertexColor.a);
        ${D} mottled = mossNoise(rp*${V}(2.0,3.5,2.0));
        ${D} coarse = mossNoise(rp*${V}(0.92,1.42,0.83));
        ${D} strata = sin(rp.y*8.2+coarse*5.1+mottled*1.1);
        ${D} grain = mossNoise(rp*11.4)-0.5;
        ${D} grainFade = 1.0-smoothstep(0.026,0.076,footprint);
        ${D} h = (strata*0.013+(mottled-0.5)*0.031+grain*0.009*grainFade)*fade;
        sdMul = ${V}(1.0 + (strata*0.12+(mottled-0.5)*0.44+grain*0.26*grainFade)*fade);
        ${VDecl} geomN = normalize(cross(rx,ry) + ${V}(0.0,1e-12,0.0));
        ${VDecl} ux = cross(ry,geomN);
        ${VDecl} uy = cross(geomN,rx);
        ${D} det = dot(rx,ux);
        sdGrad = sign(det)*(${dx}(h)*ux+${dy}(h)*uy)/max(abs(det),1e-9);
        mossBounceShade = 0.58+min(0.73,0.42*abs(geomN.x)+0.30*abs(geomN.y)+0.21*coarse);
      }
      #endif
    `);
    C.set("diffusePS",w?LIT_DIFFUSE_WGSL:LIT_DIFFUSE_GLSL);
    C.set("normalMapPS",w?LIT_NORMAL_WGSL:LIT_NORMAL_GLSL);
    C.set("emissivePS",`
      ${w?"fn":"void"} getEmission() {
        ${D} alpha = vVertexColor.a;
        ${D} stone = step(0.498,alpha);
        ${D} bounce = clamp((255.0*alpha-128.0)/127.0,0.0,1.0)*stone;
        ${D} flame = 1.0-step(0.1,alpha);
        dEmission = sdMul * (stone*${V}(0.023,0.020,0.016)*mossBounceShade + bounce*${V}(0.24,0.119,0.044)) +
          flame*vVertexColor.rgb*${V}(0.90,0.76,0.45);
      }
    `);
  }
}
