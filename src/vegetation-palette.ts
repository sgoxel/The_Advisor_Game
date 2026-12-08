import type {ClimateSample} from "./climate.ts";

type RGB = readonly [number, number, number];
type Kind = "grass" | "shrub" | "tree";
type Climate = Pick<ClimateSample,"terrainClass"|"moisture"|"baseColor">;
const leaves = {
  grass: [[55,101,45],[112,158,66],[153,159,62],[181,148,77]],
  shrub: [[48,89,49],[87,136,64],[134,145,62],[164,129,65]],
  tree:  [[37,77,48],[69,121,58],[112,131,58],[151,118,61]],
} as const satisfies Record<Kind,readonly RGB[]>;
const clamp = (x:number,low=0,high=1)=>Math.max(low,Math.min(high,x));
export const foliageLuma = (c:RGB)=>.2126*c[0]+.7152*c[1]+.0722*c[2];
const rgb=(r:number,g:number,b:number):RGB=>[r,g,b].map(v=>Math.round(clamp(v,0,255))) as unknown as RGB;
const blend=(a:RGB,b:RGB,t:number):RGB=>rgb(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t);

/** An existing SEED variant supplies stable plant-to-plant color. Regional
 * climate supplies the range and a dry-woodland bias, not random camera state.
 * Contrasting luminance uses the semantic terrain palette as a baseline; the
 * original material, sunlight and vertex textures are unchanged. */
export function vegetationTint(kind:Kind,climate:Climate,variant:number):RGB {
  const n=(Math.imul((variant>>>0)^0x9e3779b9,0x85ebca6b)>>>0)/4294967296;
  const moisture=Number.isFinite(climate.moisture)?clamp(climate.moisture):.5;
  const dry=climate.terrainClass==="dryland"||climate.terrainClass==="dry-woodland";
  const index=clamp((.80-moisture)*4.9+(dry?.35:0)+(n-.5)*.72,0,3);
  const i=Math.min(index|0,2);
  const hue=blend(leaves[kind][i],leaves[kind][i+1],index-i);
  const gain=.89+.25*n, color=rgb(hue[0]*gain,hue[1]*gain,hue[2]*gain);
  const ground=foliageLuma(climate.baseColor), current=foliageLuma(color), delta=current-ground;
  if(Math.abs(delta)>=21)return color;
  // Keep partly golden plants lighter and deep wet greens darker unless the
  // surface would erase them. One bounded bias preserves the hue differences.
  const lighter=ground<120&&index>=1.3;
  const adjust=lighter?ground+23-current:ground-23-current;
  return rgb(color[0]+adjust,color[1]+adjust,color[2]+adjust);
}

export function treeCrownTints(climate:Climate,variant:number): readonly [RGB,RGB] {
  const base=vegetationTint("tree",climate,variant);
  return [base,blend(base,[172,190,101],.21)];
}
