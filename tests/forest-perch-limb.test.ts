import test from "node:test";
import assert from "node:assert/strict";
import { forestPerchLimb } from "../src/forest-perch-limb.ts";
import { forestCoverForTile } from "../src/forest-cover.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { lonLatToSource } from "../src/planet.ts";
import { elevationToRenderY } from "../src/render-frame.ts";
import { seededCrowWoodlandForCell } from "../src/world-crow-woodland.ts";

const tile = { x:-6112,z:1451,minX:-6112*8,minZ:1451*8,size:8,level:0,key:"crow-limb-fixture" };

test("two real Alderwick edge candidates offer a reproducible timber top below the canopy", () => {
  const area = seededCrowWoodlandForCell(tile.x,tile.z);
  assert.ok(area);
  const limbs = area.trees.flatMap(tree => {
    const limb = forestPerchLimb(tree);
    return limb ? [{tree,limb}] : [];
  });
  assert.equal(limbs.length,2);
  for (const {tree,limb} of limbs) {
    assert.deepEqual(forestPerchLimb({...tree}),limb);
    assert.equal(limb.support.treeCode,tree.code);
    assert.equal(limb.triangles.length,8);
    const m = sourceUnitsPerMetreAt(tree.z);
    const {x,z} = lonLatToSource(limb.support.contact.lon,limb.support.contact.lat);
    const [a,b,d] = limb.triangles[0];
    const [ta,,c]=limb.triangles[1];
    assert.equal(ta,a);
    const top = a.map((coord,index) => (coord+b[index])*.1 + (c[index]+d[index])*.4);
    assert.ok(Math.abs((x-tree.x)/m.x-top[0])<1e-5);
    assert.ok(Math.abs((z-tree.z)/m.z-top[2])<1e-5);
    assert.ok(Math.abs(limb.support.contact.elevation-tree.y-top[1])<1e-9);
    assert.ok(tree.heightM*.4-top[1]>.6);
    assert.ok((b[2]-a[2])*(d[0]-a[0])-(b[0]-a[0])*(d[2]-a[2])>0,"top normal points upward");
  }
});

test("the real tree renderer emits both exact support faces in its normal vegetation batch", () => {
  const patches = forestCoverForTile(tile).patches;
  const {geometry,telemetry} = buildVegetationGeometry(tile);
  const exactTriangles = new Set<string>();
  for (let i=0;i<geometry.positions.length;i+=9)
    exactTriangles.add(geometry.positions.slice(i,i+9).join(","));
  let limbs = 0;
  for (const tree of patches) {
    const limb = forestPerchLimb(tree);
    if (!limb) continue;
    limbs++;
    const m=sourceUnitsPerMetreAt(tree.z), tx=tree.x-(tile.minX+4), tz=tree.z-(tile.minZ+4),
      ty=elevationToRenderY(tree.y);
    for (const triangle of limb.triangles) {
      const rendered=triangle.flatMap(([east,up,south])=>[
        Math.fround(tx+east*m.x),Math.fround(ty+up*m.z),Math.fround(tz+south*m.z)]);
      assert.ok(exactTriangles.has(rendered.join(",")),"renderer uses exact shared metre-space limb");
    }
  }
  assert.ok(limbs>=2);
  assert.equal(telemetry.drawCalls,1);
  assert.ok(telemetry.triangles<=telemetry.maxTriangles);
});
