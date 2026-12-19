import * as pc from "playcanvas";
import {LEAFY_SWAY_LEAN_RENDER,LEAFY_SWAY_Z_HARMONIC} from "./fps-leafy-wind.ts";

// Insert displacement into the common position path so the forward and alpha
// cutout shadow passes share world position, including receiver coordinates.
export function installFpsLeafyWind(device:pc.GraphicsDevice,material:pc.StandardMaterial){
  material.setAttribute("vertex_leafyWind",pc.SEMANTIC_ATTR9);
  material.setParameter("fpsLeafyWindClock",new Float32Array(2));
  material.setParameter("fpsLeafyWindLean",new Float32Array(LEAFY_SWAY_LEAN_RENDER));
  for(const wgsl of [false,true]){
    const lang=wgsl?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL;
    const original=pc.ShaderChunks.get(device,lang).get("transformVS");
    const marker=wgsl?"let posW: vec4f = evalWorldPosition(vertex_position.xyz, dModelMatrix);":"vec4 posW = evalWorldPosition(vertex_position.xyz, dModelMatrix);";
    if(!original || original.split(marker).length!==2) throw new Error("FPS foliage transform hook changed");
    const declaration=wgsl? `attribute vertex_leafyWind: vec2f;
uniform fpsLeafyWindClock: vec2f;
uniform fpsLeafyWindLean: vec3f;
` : `attribute vec2 vertex_leafyWind;
uniform vec2 fpsLeafyWindClock;
uniform vec3 fpsLeafyWindLean;
`;
    const transform=wgsl? `var posW: vec4f = evalWorldPosition(vertex_position.xyz, dModelMatrix);
    let gust = (sin(uniform.fpsLeafyWindClock.x + vertex_leafyWind.y) +
      ${LEAFY_SWAY_Z_HARMONIC} * sin(uniform.fpsLeafyWindClock.y - vertex_leafyWind.y * 0.73)) * vertex_leafyWind.x;
    posW = posW + vec4f(uniform.fpsLeafyWindLean * gust, 0.0);
` : marker + `
    float gust = (sin(fpsLeafyWindClock.x + vertex_leafyWind.y) +
      ${LEAFY_SWAY_Z_HARMONIC} * sin(fpsLeafyWindClock.y - vertex_leafyWind.y * 0.73)) * vertex_leafyWind.x;
    posW.xyz += fpsLeafyWindLean * gust;
`;
    material.getShaderChunks(lang).set("transformVS",declaration+original.replace(marker,transform));
  }
  material.update();
}
