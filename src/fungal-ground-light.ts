import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import type {Tile} from "./world-core.ts";
import {FUNGAL_BUDGET} from "./fungal-biome.ts";
export type FungalGroundSource=Readonly<{id:string;x:number;z:number;world:readonly[number,number,number];color:readonly[number,number,number];rangeM:number;intensity:number}>;
export const EMPTY_FUNGAL_GROUND:readonly FungalGroundSource[]=Object.freeze([]);
// Measured midnight A/B at .72 gave +1.76 display-luma around the actual
// ground. Sixfold gain targets ~10.6/255 in the same local footprint, while
// keeping the existing 3.5 m cutoff and smooth zero at its edge.
export const FUNGAL_GROUND_GAIN=4.32;
export const FUNGAL_GROUND_MAX=3;
const valid=(l:FungalGroundSource)=>!!l.id&&[l.x,l.z,...l.world,...l.color,l.intensity,l.rangeM].every(Number.isFinite)&&
 l.rangeM===FUNGAL_BUDGET.lightRangeM&&l.intensity===FUNGAL_BUDGET.lightIntensity&&l.color.every(c=>c>=0&&c<=255);
/** Fail closed outside exact fine terrain. Conservative bounds admit adjacent
 * native tiles when the physical sphere crosses a shared edge, not a new owner. */
export function groundFungalForTile(tile:Tile,lights:readonly FungalGroundSource[]){
 if(tile.size!==2||lights.length>FUNGAL_GROUND_MAX)return EMPTY_FUNGAL_GROUND;
 const seen=new Set<string>();return lights.filter(l=>{
  if(!valid(l)||seen.has(l.id))return false;seen.add(l.id);
  const midX=tile.minX+tile.size/2,dx=Math.max(0,Math.abs(wrapSourceX(l.x-midX))-tile.size/2),dz=Math.max(0,tile.minZ-l.z,l.z-tile.minZ-tile.size);
  const m=sourceUnitsPerMetreAt(l.z),a=sourceUnitsPerMetreAt(tile.minZ),b=sourceUnitsPerMetreAt(tile.minZ+tile.size);
  return (dx/Math.max(m.x,a.x,b.x))**2+(dz/m.z)**2<l.rangeM*l.rangeM;
 });
}
type ParameterTarget={setParameter:(name:string,data:number|number[])=>unknown};
export function applyFungalGround(target:ParameterTarget,lights:readonly FungalGroundSource[]){
 const ls=lights.length<=FUNGAL_GROUND_MAX?lights.filter(valid):[];
 target.setParameter("fgCount",ls.length);
 for(let i=0;i<ls.length;i++){
  const l=ls[i];target.setParameter("fgPos"+i,[...l.world,(M/l.rangeM)**2]);
  target.setParameter("fgColor"+i,[...l.color.map(c=>c/255),l.intensity*FUNGAL_GROUND_GAIN]);
 }
}
/** Matching CPU attenuation: strict finite radius in actual render metres;
 * smooth squared falloff. No contribution beyond sphere or above light. */
export function fungalGroundAttenuation(l:FungalGroundSource,p:readonly[number,number,number]){
 if(!valid(l)||p[1]>l.world[1])return 0;
 const d2=p.reduce((n,x,i)=>n+((x-l.world[i])*M/l.rangeM)**2,0),fade=Math.max(0,1-d2);
 return fade*fade*l.intensity*FUNGAL_GROUND_GAIN;
}
const indices=[0,1,2];
export const FUNGAL_GROUND_GLSL_DECL=`uniform float fgCount;
${indices.map(i=>`uniform vec4 fgPos${i}; uniform vec4 fgColor${i};`).join("\n")}
vec3 fgContribution(vec3 p, vec4 light, vec4 rgb) {
 vec3 d=light.xyz-p;
 float f=max(0.0,1.0-dot(d,d)*light.w);
 return rgb.rgb*(rgb.a*f*f*step(0.0,d.y));
}`;
export const FUNGAL_GROUND_WGSL_DECL=`uniform fgCount: f32;
${indices.map(i=>`uniform fgPos${i}: vec4f; uniform fgColor${i}: vec4f;`).join("\n")}
fn fgContribution(p: vec3f, light: vec4f, rgb: vec4f) -> vec3f {
 let d=light.xyz-p;
 let f=max(0.0,1.0-dot(d,d)*light.w);
 return rgb.rgb*(rgb.a*f*f*step(0.0,d.y));
}`;
// Only a near terrain instance with an actual current light receipt carries
// nonzero fgCount. The existing shadow/moon output is kept intact first.
export const FUNGAL_GROUND_GLSL=`
#ifdef LIT_SHADOW_CATCHER
 if(fgCount>0.0){
  vec3 fgRgb=vec3(0.0);
  ${indices.map(i=>`if(fgCount>${i}.0) fgRgb+=fgContribution(vPositionW,fgPos${i},fgColor${i});`).join("\n  ")}
  gl_FragColor.rgb+=max(vVertexColor.rgb*clamp(sdMul,vec3(0.3),vec3(1.3)),vec3(0.025))*min(fgRgb,vec3(1.6));
 }
#endif
`;
export const FUNGAL_GROUND_WGSL=`
#ifdef LIT_SHADOW_CATCHER
 if(uniform.fgCount>0.0){
  var fgRgb=vec3f(0.0);
  ${indices.map(i=>`if(uniform.fgCount>${i}.0){ fgRgb+=fgContribution(vPositionW,uniform.fgPos${i},uniform.fgColor${i}); }`).join("\n  ")}
  output.color=vec4f(output.color.rgb+max(vVertexColor.rgb*clamp(sdMul,vec3f(0.3),vec3f(1.3)),vec3f(0.025))*min(fgRgb,vec3f(1.6)),output.color.a);
 }
#endif
`;
