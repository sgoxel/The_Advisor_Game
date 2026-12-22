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
    C.set("litUserDeclarationPS",w
      ?"uniform mossStoneOrigin: vec3f; var<private> sdMul: vec3f = vec3f(1.0); var<private> sdGrad: vec3f = vec3f(0.0);"
      :"uniform vec3 mossStoneOrigin; vec3 sdMul = vec3(1.0); vec3 sdGrad = vec3(0.0);");
    C.set("litUserMainStartPS",`
      #ifdef FORWARD_PASS
      {
        ${VDecl} rp = (vPositionW - ${origin}) * ${scale};
        ${VDecl} rx = ${dx}(rp);
        ${VDecl} ry = ${dy}(rp);
        ${D} footprint = max(length(rx), length(ry));
        ${D} fade = (1.0-smoothstep(0.035,0.21,footprint))*step(0.498,vVertexColor.a);
        ${D} strata = sin(rp.y*11.2+sin(rp.x*1.91+rp.z*2.14)*1.6+sin(rp.z*5.2-rp.x*3.8)*0.26);
        ${D} grain = sin(dot(rp,${V}(7.3,3.1,-5.8))) * sin(dot(rp,${V}(-4.2,8.4,6.7)));
        ${D} grainFade = 1.0-smoothstep(0.037,0.091,footprint);
        ${D} h = (strata*0.004+grain*0.002*grainFade)*fade;
        sdMul = ${V}(1.0 + (strata*0.104+grain*0.072*grainFade)*fade);
        ${VDecl} geomN = normalize(cross(rx,ry) + ${V}(0.0,1e-12,0.0));
        ${VDecl} ux = cross(ry,geomN);
        ${VDecl} uy = cross(geomN,rx);
        ${D} det = dot(rx,ux);
        sdGrad = sign(det)*(${dx}(h)*ux+${dy}(h)*uy)/max(abs(det),1e-9);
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
        dEmission = sdMul * (stone*${V}(0.009,0.008,0.006) + bounce*${V}(0.24,0.119,0.044)) +
          flame*vVertexColor.rgb*${V}(0.90,0.76,0.45);
      }
    `);
  }
}
