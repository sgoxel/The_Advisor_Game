import * as pc from "playcanvas";
import {CAVE_NATIVE_SURFACE_PALETTE} from "./cave-surface-palette.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "./planet.ts";
import {mineSurfaceSeedPhase} from "./mine-surface-encoding.ts";
import {LIT_DIFFUSE_GLSL,LIT_DIFFUSE_WGSL,LIT_NORMAL_GLSL,LIT_NORMAL_WGSL,LIT_GLOSS_GLSL,LIT_GLOSS_WGSL} from "./surface-detail.ts";

// Moss cave material, no colour classification and no terrain changes.
// Vertex alpha is not opacity: 128..255 encodes local bounce on stone,
// 64 is unlit bracket and 0 is the luminous flame.
export function installMossCaveMaterial(m:pc.StandardMaterial){installCaveRockMaterial(m,false);}

/** Plain native cave shell only. The existing Moss relief algorithm is reused
 * without the Moss bounce/flame encoding or any emissive channel. Fixtures
 * in separate meshes and packed-alpha cave/mine/dungeon paths are untouched. */
export function installNaturalCaveSurfaceMaterial(m:pc.StandardMaterial,owner:string,routeFixtures=false){
  installCaveRockMaterial(m,true,routeFixtures);
  m.setParameter("naturalCavePhase",new Float32Array(mineSurfaceSeedPhase(owner)));
}
/** Kerran's existing baked torch alpha remains wholly untouched. The only
 * texture recipients are exact stock-cave RGB palette faces emitted by the
 * native builder; all four torch fixture palettes are explicitly excluded. */
export function installKerranBakedCaveSurfaceMaterial(m:pc.StandardMaterial,owner:string){
 installCaveRockMaterial(m,true,false,true);
 m.name="Kerran stock cave torch bake";
 m.setParameter("naturalCavePhase",new Float32Array(mineSurfaceSeedPhase(owner)));
}
export function plainNaturalCaveSurface(kind:string,section:{hasBakedTorchMaterial:boolean;hasMineLanternMaterial:boolean}){
  return kind==="cave"&&!section.hasBakedTorchMaterial&&!section.hasMineLanternMaterial;
}
function installCaveRockMaterial(m:pc.StandardMaterial,plain:boolean,routeFixtures=false,kerranBake=false){
  const scale=CANONICAL_METRES_PER_SOURCE_UNIT.toFixed(6);
  m.name=plain?"Native natural cave rock":"Moss Sunken Stair stone";
  if(!plain)m.emissive.set(1,1,1);
  m.setParameter("mossStoneOrigin",[0,0,0]);
  for(const w of [false,true]){
    const C=m.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL);
    const V=w?"vec3f":"vec3",D=w?"let":"float",VDecl=w?"let":"vec3",dx=w?"dpdx":"dFdx",dy=w?"dpdy":"dFdy",origin=w?"uniform.mossStoneOrigin":"mossStoneOrigin";
    const decl=w
      ?"uniform mossStoneOrigin: vec3f; var<private> sdMul: vec3f = vec3f(1.0); var<private> sdGrad: vec3f = vec3f(0.0); var<private> mossBounceShade: f32 = 1.0; var<private> sdGloss: f32 = 0.04;"
      :"uniform vec3 mossStoneOrigin; vec3 sdMul = vec3(1.0); vec3 sdGrad = vec3(0.0); float mossBounceShade = 1.0; float sdGloss = 0.04;";
    const pattern=plain?"pattern":"rp";
    // Actual baked RGB is constant on each native face; recover the exact
    // displayed RGB from PlayCanvas's documented 2.2 vertex conversion.
    const exactPalette=Object.values(CAVE_NATIVE_SURFACE_PALETTE).map(rgb=>{
      const literal=V+"("+rgb.slice(0,3).map(x=>x.toFixed(1)).join(",")+")";
      return w?`all(abs(nativeRGB-${literal}) < ${V}(.5))`:`all(lessThan(abs(nativeRGB-${literal}),${V}(.5)))`;
    }).join(" || ");
    const paletteMask=kerranBake?`${VDecl} nativeRGB=pow(max(vVertexColor.rgb,${V}(0.0)),${V}(1.0/2.2))*255.0;
        ${D} nativeRock=${w?`select(0.0,1.0,${exactPalette})`:`float(${exactPalette})`};`:"";
    const fn=(name:string)=>w?`fn ${name}(p: vec3f) -> f32`:`float ${name}(vec3 p)`;
    C.set("litUserDeclarationPS",decl+(plain?(w?"\nuniform naturalCavePhase: vec3f;":"\nuniform vec3 naturalCavePhase;"):"")+`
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
        ${paletteMask}
        ${D} fade = (1.0-smoothstep(0.035,0.21,footprint))${kerranBake?"*nativeRock":plain?(routeFixtures?"*step(0.998,vVertexColor.a)":""):"*step(0.498,vVertexColor.a)"};
        ${plain?`${VDecl} pattern = rp + ${w?"uniform.naturalCavePhase":"naturalCavePhase"};\n        `:""}${D} mottled = mossNoise(${pattern}*${V}(2.0,3.5,2.0));
        ${D} coarse = mossNoise(${pattern}*${V}(0.92,1.42,0.83));
        ${D} strata = sin(${pattern}.y*8.2+coarse*5.1+mottled*1.1);
        ${D} grain = mossNoise(${pattern}*11.4)-0.5;
        ${D} grainFade = 1.0-smoothstep(0.026,0.076,footprint);
        // Native cave geometry has signed upward support normals and downward
        // roof normals. This role response is confined to the existing cave
        // stone material; packed torch/fixture alpha and light remain untouched.
        ${D} floorRole = smoothstep(0.60,0.94,vNormalW.y);
        ${D} ceilingRole = smoothstep(0.60,0.94,-vNormalW.y);
        ${D} strataWeight = 1.0-0.70*floorRole-0.40*ceilingRole;
        ${D} h = (strata*0.013*strataWeight+(mottled-0.5)*0.031*(1.0-0.36*floorRole)+grain*0.009*grainFade)*fade;
        ${VDecl} roleTone = mix(mix(${V}(1.0),${V}(1.12,1.04,0.89),floorRole),${V}(0.96,0.98,1.06),ceilingRole);
        sdMul = mix(${V}(1.0),roleTone,fade) * ${V}(1.0 + (strata*0.12*strataWeight+(mottled-0.5)*0.44+grain*0.26*grainFade)*fade);
        sdGloss = 0.04+(0.035*floorRole-0.015*ceilingRole)*fade;
        ${VDecl} geomN = normalize(cross(rx,ry) + ${V}(0.0,1e-12,0.0));
        ${VDecl} ux = cross(ry,geomN);
        ${VDecl} uy = cross(geomN,rx);
        ${D} det = dot(rx,ux);
        sdGrad = sign(det)*(${dx}(h)*ux+${dy}(h)*uy)/max(abs(det),1e-9);
${kerranBake?"        sdGrad=sdGrad*nativeRock;\n":routeFixtures?"        sdGrad=sdGrad*step(0.998,vVertexColor.a);\n":""}        mossBounceShade = 0.58+min(0.73,0.42*abs(geomN.x)+0.30*abs(geomN.y)+0.21*coarse);
      }
      #endif
    `);
    C.set("diffusePS",w?LIT_DIFFUSE_WGSL:LIT_DIFFUSE_GLSL);
    C.set("normalMapPS",w?LIT_NORMAL_WGSL:LIT_NORMAL_GLSL);
    C.set("glossPS",w?LIT_GLOSS_WGSL:LIT_GLOSS_GLSL);
    if(!plain)C.set("emissivePS",`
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
