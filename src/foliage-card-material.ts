import * as pc from "playcanvas";
import { FOLIAGE_ALPHA_CUTOFF, FOLIAGE_ATLAS_WIDTH, FOLIAGE_MASK_SIZE, makeFoliageMask } from "./foliage-cards.ts";
import { installLitSurfaceDetail } from "./surface-presentation.ts";

/** PlayCanvas StandardMaterial consumes its alpha-test opacity map in the
 * forward and directional shadow passes, including native WGSL. No shadow
 * proxy, custom depth material, alpha blend, or second foliage batch. */
export function createFoliageCardMaterial(device: pc.GraphicsDevice, inherited: pc.StandardMaterial): pc.StandardMaterial {
  const texture = new pc.Texture(device, {
    name: "Warm-dry leaf stencil with solid batch sample", width: FOLIAGE_ATLAS_WIDTH, height: FOLIAGE_MASK_SIZE,
    format: pc.PIXELFORMAT_RGBA8, mipmaps: false, minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  setFoliageMaskForEvidence(texture,"cutout");

  const material = inherited.clone();
  material.name = "NEAR warm-dry foliage alpha test";
  material.cull = pc.CULLFACE_NONE;
  material.opacityMap = texture;
  material.opacityMapChannel = "a";
  material.opacityMapUv = 0;
  material.alphaTest = FOLIAGE_ALPHA_CUTOFF;
  installLitSurfaceDetail(material);
  material.update();
  return material;
}

/** Opt-in comparison for the same scene/caster, only changing this crown.
 * Opaque pixels for the rest of the batch never change; no extra texture. */
export function setFoliageMaskForEvidence(texture: pc.Texture, value: "cutout"|"solid"|"empty"){
  const mask=value==="cutout"?makeFoliageMask():new Uint8Array(FOLIAGE_ATLAS_WIDTH*FOLIAGE_MASK_SIZE*4).fill(255);
  if(value==="empty")for(let y=0;y<FOLIAGE_MASK_SIZE;y++)for(let x=0;x<FOLIAGE_MASK_SIZE;x++)
    mask[(y*FOLIAGE_ATLAS_WIDTH+x)*4+3]=0;
  (texture.lock() as Uint8Array).set(mask);
  texture.unlock();
}
