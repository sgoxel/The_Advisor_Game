/** Crowds ease into existing single-draw index buffers independently of terrain. */
export const FPS_FOREST_PROMOTION_STEPS=12;
export const FPS_FOREST_PROMOTION_MS=840;

export function forestPromotionIndexCount(ends:Uint32Array,elapsedMs:number){
  const t=Math.max(0,Math.min(1,elapsedMs/FPS_FOREST_PROMOTION_MS));
  const eased=t*t*(3-2*t);
  return ends[Math.min(ends.length-1,Math.floor((ends.length-1)*eased))]??0;
}

export function forestPromotionBucket(phase:number){
  return Math.min(FPS_FOREST_PROMOTION_STEPS-1,
    Math.max(0,Math.floor(phase/(2*Math.PI)*FPS_FOREST_PROMOTION_STEPS)));
}
