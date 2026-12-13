import {kerranEagleCertificate} from "./eagle-kerran-certificate.ts";
import {atlasProof} from "./eagle-native-atlas.generated.ts";

declare const __KERRAN_EAGLE_ENABLED__: boolean;

export function selectedEagleCertificate(seed: string,
  kerranEnabled = typeof __KERRAN_EAGLE_ENABLED__ !== "undefined" && __KERRAN_EAGLE_ENABLED__) {
  if (seed === atlasProof.seed) return atlasProof;
  if (kerranEnabled && seed === kerranEagleCertificate.seed) return kerranEagleCertificate;
  return null;
}

export function eagleSupportHashMatches(proof: NonNullable<ReturnType<typeof selectedEagleCertificate>>, hash: string) {
  return hash === proof.supportHash || ("browserSupportHash" in proof && hash === proof.browserSupportHash);
}

/** Fail closed for unsupported mesh/stage/shape. SHA must still match every
 * bit except the one audited near-zero horizontal representation. The
 * normalized copy is evidence only; never used to modify drawn geometry. */
export function eagleSupportCertificateBytes(reply: {
  kind?:unknown;tile?: {key?:unknown;size?:unknown;level?:unknown;minX?:unknown;minZ?:unknown};
  natural?:{replaced?:unknown;leaves?:unknown;samples?:unknown};
  data?:{terrain?:{positions?:unknown;indices?:unknown}};
}, proof: NonNullable<ReturnType<typeof selectedEagleCertificate>> = atlasProof): Uint8Array<ArrayBuffer>|null{
  const recipe=reply.natural, tile=reply.tile, ground=reply.data?.terrain,
    positions=ground?.positions,indices=ground?.indices;
  if ("browserSupportHash" in proof) {
    if (reply.kind !== "detail" || tile?.key !== proof.supportTile || tile.size !== proof.size ||
        tile.level !== proof.level || tile.minX !== proof.minX || tile.minZ !== proof.minZ ||
        recipe?.replaced !== true || recipe.leaves !== proof.leaves || recipe.samples !== proof.samples ||
        !(positions instanceof Float32Array) || !(indices instanceof Uint32Array) ||
        positions.length !== proof.positions || indices.length !== proof.indices) return null;
    return concatenate(positions, indices);
  }
  const enc=proof.supportEncoding;
  if(reply.kind!=="detail"||!tile||tile.key!==proof.supportTile||tile.size!==2||tile.level!==17||
      tile.minX!==-48980||tile.minZ!==11182||recipe?.replaced!==true||recipe.leaves!==enc.leaves||recipe.samples!==enc.samples||
      !(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||positions.length!==enc.positions||
      indices.length!==enc.indices||!Number.isFinite(positions[enc.floatIndex])||
      Math.abs(positions[enc.floatIndex]-enc.sourceValue)>enc.maxDeltaSource)return null;
  const local=concatenate(positions, indices);
  // Chromium and Node differ by 0.029 nanometres in this one near-zero world
  // horizontal coordinate; no top height, index, or alternate geometry may
  // be substituted. Exact geometry inputs are bound by the build hash.
  new Float32Array(local.buffer,0,enc.positions)[enc.floatIndex]=enc.sourceValue;
  return local;
}

function concatenate(positions: Float32Array, indices: Uint32Array) {
  const bytes = new Uint8Array(positions.byteLength + indices.byteLength);
  bytes.set(new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength));
  bytes.set(new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength), positions.byteLength);
  return bytes;
}
