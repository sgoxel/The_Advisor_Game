/** Exact opaque stock-cave surface identities. Kerran's legacy torch bake
 * preserves the native RGB bytes and uses alpha exclusively for emission.
 * Never infer a surface role from hue in the general world renderer. */
export const CAVE_NATIVE_SURFACE_PALETTE=Object.freeze({
 floor:[102,88,73,255],wall:[91,86,76,255],roof:[68,65,57,255],
} as const);
export function nativeCavePaletteRole(rgb:readonly number[]){
 return (Object.keys(CAVE_NATIVE_SURFACE_PALETTE) as (keyof typeof CAVE_NATIVE_SURFACE_PALETTE)[])
  .find(k=>CAVE_NATIVE_SURFACE_PALETTE[k].slice(0,3).every((v,i)=>rgb[i]===v));
}
