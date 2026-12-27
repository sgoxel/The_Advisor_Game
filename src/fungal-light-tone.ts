import type {FungalArtKey} from "./fungal-prop-art.ts";
/** Shared lit art retains authored diffuse and normals. Only the two
 * luminous species receive cap-only emission, never amber/violet or vines. */
export const FUNGAL_CAP_EMISSION_GAIN=1.05;
export const FUNGAL_OMNI_GAIN=2;
/** Ordinary cave route torches share the same bounded omni pool. Calibrate
 * only their rendered intensity; the authority receipt remains unchanged. */
export const CAVE_ROUTE_OMNI_GAIN=1.6;
export function isLuminousFungalCap(art:{family:string;kind:string;variant?:number}):art is FungalArtKey {
 return art.family==="fungal"&&art.kind==="mushroom-cluster"&&(art.variant===2||art.variant===3);
}
export function fungalCapEmissionMask(rgb:readonly[number,number,number]){
 const t=Math.max(0,Math.min(1,(Math.max(rgb[1],rgb[2])-rgb[0]-.035)/(.12-.035)));return t*t*(3-2*t);
}
// Exact green/azure cap palettes have G or B dominant; authored tan stems
// have R>=G>=B. No new atlas, triangle attributes or extra draw calls.
export const FUNGAL_CAP_EMISSION_GLSL=`void getEmission(){
 float mask=smoothstep(.035,.12,max(vVertexColor.g,vVertexColor.b)-vVertexColor.r);
 dEmission=vVertexColor.rgb*(mask*${FUNGAL_CAP_EMISSION_GAIN});
}`;
export const FUNGAL_CAP_EMISSION_WGSL=`fn getEmission(){
 let mask=smoothstep(.035,.12,max(vVertexColor.g,vVertexColor.b)-vVertexColor.r);
 dEmission=vVertexColor.rgb*(mask*${FUNGAL_CAP_EMISSION_GAIN});
}`;
