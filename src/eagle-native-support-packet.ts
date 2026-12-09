import {atlasProof} from "./eagle-native-atlas.generated.ts";

/** Fail closed for unsupported mesh/stage/shape. SHA must still match every
 * bit except the one audited near-zero horizontal representation. The
 * normalized copy is evidence only; never used to modify drawn geometry. */
export function eagleSupportCertificateBytes(reply: {
  kind?:unknown;tile?: {key?:unknown;size?:unknown;level?:unknown;minX?:unknown;minZ?:unknown};
  natural?:{replaced?:unknown;leaves?:unknown;samples?:unknown};
  data?:{terrain?:{positions?:unknown;indices?:unknown}};
}): Uint8Array<ArrayBuffer>|null{
  const enc=atlasProof.supportEncoding, recipe=reply.natural, tile=reply.tile,
    ground=reply.data?.terrain, positions=ground?.positions,indices=ground?.indices;
  if(reply.kind!=="detail"||!tile||tile.key!==atlasProof.supportTile||tile.size!==2||tile.level!==17||
      tile.minX!==-48980||tile.minZ!==11182||recipe?.replaced!==true||recipe.leaves!==enc.leaves||recipe.samples!==enc.samples||
      !(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||positions.length!==enc.positions||
      indices.length!==enc.indices||!Number.isFinite(positions[enc.floatIndex])||
      Math.abs(positions[enc.floatIndex]-enc.sourceValue)>enc.maxDeltaSource)return null;
  const local=new Uint8Array(positions.byteLength+indices.byteLength);
  local.set(new Uint8Array(positions.buffer,positions.byteOffset,positions.byteLength));
  local.set(new Uint8Array(indices.buffer,indices.byteOffset,indices.byteLength),positions.byteLength);
  // Chromium and Node differ by 0.029 nanometres in this one near-zero world
  // horizontal coordinate; no top height, index, or alternate geometry may
  // be substituted. Exact geometry inputs are bound by the build hash.
  new Float32Array(local.buffer,0,enc.positions)[enc.floatIndex]=enc.sourceValue;
  return local;
}
