/**
 * PlayCanvas ShaderMaterial retains authored fragments in every shader pass.
 * Unlike StandardMaterial, a custom forward-only fragment therefore needs
 * the engine's own ID/depth outputs when used by Picker(depth=true).
 * Insert after the SAME alpha discard used by the physical forward surface;
 * the normal shading and original vertex geometry remain unchanged.
 */
export const physicalPickDeclarations = `
#ifdef PICK_PASS
#include "pickPS"
#endif
`;

export function physicalPickOrForwardGLSL(forward: string): string {
  return `
#ifdef PICK_PASS
  pcFragColor0 = getPickOutput();
  #ifdef DEPTH_PICK_PASS
    pcFragColor1 = getPickDepth();
  #endif
#else
${forward}
#endif
`;
}

export function physicalPickOrForwardWGSL(forward: string): string {
  return `
#ifdef PICK_PASS
  o.color = getPickOutput();
  #ifdef DEPTH_PICK_PASS
    o.color1 = getPickDepth();
  #endif
#else
${forward}
#endif
`;
}
