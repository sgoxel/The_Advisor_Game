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
  (texture.lock() as Uint8Array).set(makeFoliageMask());
  texture.unlock();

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
