import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { atlasProof } from "../src/eagle-native-atlas.generated.ts";
import { kerranEagleCertificate as proof } from "../src/eagle-kerran-certificate.ts";
import { selectedEagleCertificate, eagleSupportCertificateBytes, eagleSupportHashMatches } from "../src/eagle-native-support-packet.ts";

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
test("Kerran can be withdrawn independently, unknown SEEDs receive neither certificate, Alderwick is unchanged", () => {
  assert.equal(selectedEagleCertificate(proof.seed, false), null);
  assert.equal(selectedEagleCertificate(proof.seed, true), proof);
  assert.equal(selectedEagleCertificate(atlasProof.seed, false), atlasProof);
  assert.equal(selectedEagleCertificate(atlasProof.seed, true), atlasProof);
  assert.equal(selectedEagleCertificate("OTHER", true), null);
});
test("Kerran support expects exact geometry and exactly its own two preflight digests", () => {
  const packet = {
    kind: "detail", tile: {key: proof.supportTile, size: proof.size, level: proof.level, minX: proof.minX, minZ: proof.minZ},
    natural: {replaced: true, leaves: proof.leaves, samples: proof.samples},
    data: {terrain: {positions: new Float32Array(proof.positions), indices: new Uint32Array(proof.indices)}},
  };
  packet.data.terrain.positions[51] = .000001;
  const bytes = eagleSupportCertificateBytes(packet, proof);
  assert.ok(bytes);
  assert.equal(new Float32Array(bytes.buffer, 0, proof.positions)[51], packet.data.terrain.positions[51]);
  assert.equal(eagleSupportHashMatches(proof, digest(bytes)), false);
  for (const hash of [proof.supportHash, proof.browserSupportHash]) {
    assert.ok(eagleSupportHashMatches(proof, hash));
    assert.ok(!eagleSupportHashMatches(atlasProof, hash));
  }
  assert.ok(!eagleSupportHashMatches(proof, atlasProof.supportHash));
  assert.equal(eagleSupportCertificateBytes({...packet,tile:{...packet.tile,minX:proof.minX-2}}, proof),null);
  assert.equal(eagleSupportCertificateBytes({...packet,kind:"coverage"}, proof),null);
  assert.equal(eagleSupportCertificateBytes({...packet,natural:{...packet.natural,replaced:false}}, proof),null);
  assert.equal(eagleSupportCertificateBytes(packet, atlasProof), null);
  assert.equal(eagleSupportCertificateBytes({...packet,data:{terrain:{...packet.data.terrain,indices:new Uint32Array(proof.indices-3)}}},proof),null);
});
if (process.env.ADVISOR_KERRAN_BROWSER_PACKET) {
  test("real Kerran browser packet accepted as recorded, vertex and index modifications rejected", () => {
    const recorded = JSON.parse(readFileSync(process.env.ADVISOR_KERRAN_BROWSER_PACKET!, "utf8"));
    const bytes = (s: string) => Uint8Array.from(Buffer.from(s, "base64")).buffer;
    const positions = new Float32Array(bytes(recorded.positions)), indices = new Uint32Array(bytes(recorded.indices));
    const packet = {...recorded, data: {terrain: {positions, indices}}};
    const matches = () => {
      const copy = eagleSupportCertificateBytes(packet, proof);
      return copy !== null && eagleSupportHashMatches(proof, digest(copy));
    };
    assert.equal(recorded.host.seed, proof.seed);
    assert.ok(matches());
    positions[51] += .000000000001;
    assert.ok(!matches());
    positions[51] = new Float32Array(bytes(recorded.positions))[51];
    indices[0] ^= 1;
    assert.ok(!matches());
  });
}
