import test from "node:test";
import assert from "node:assert/strict";
import { resolveCertifiedWoodlandCrow, type CertifiedCrowAirspace } from "../src/certified-woodland-crow.ts";
import { crowMeshBounds, type CrowObstacleBounds } from "../src/crow-clearance.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "../src/config.ts";
import type { ForestCover } from "../src/forest-cover.ts";
import { forestPerchLimb } from "../src/forest-perch-limb.ts";
import { buildTile } from "../src/geometry.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, positionToEnu, sourceToLonLat } from "../src/planet.ts";
import { elevationToRenderY } from "../src/render-frame.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { seededCrowWoodlandForCell, type CrowWoodland } from "../src/world-crow-woodland.ts";

const p=(east:number,north:number,up:number)=>({east,north,up});
const bound={min:p(-48,-48,-3),max:p(48,48,26)};
const pilot = (woodland:CrowWoodland,evidence:CertifiedCrowAirspace|null)=>
  resolveCertifiedWoodlandCrow(woodland,evidence,WORLD_SEED,WORLD_FOUNDATION_VERSION);
const branchIds=(trees:readonly ForestCover[])=>new Set(trees.flatMap(tree=>{
  const limb=forestPerchLimb(tree); return limb ? [limb.support.branchCode] : [];
}));

test("the composed adapter permits a full clear controlled flight, but rejects unverified support and a blocked leg", () => {
  const y=25, m=sourceUnitsPerMetreAt(0);
  const tree=(code:string,east:number): ForestCover=>({
    code,x:east*m.x,z:0,y,radiusM:4,heightM:10,family:"warm-dry-woodland",variant:0,
  });
  const habitat:CrowWoodland={edge:{code:"CONTROLLED/CROW/EDGE",origin:{lon:0,lat:0,elevation:y}},
    trees:[tree("fixture-a",-12),tree("fixture-b",12)],openBearing:0};
  const evidence:CertifiedCrowAirspace={edgeCode:habitat.edge.code,origin:habitat.edge.origin,emittedBranchCodes:branchIds(habitat.trees),
    staticAirspace:{coverage:bound,obstacles:[]}};
  const crow=pilot(habitat,evidence); assert.ok(crow);
  assert.equal(crow.path.length,25);
  assert.equal(pilot(habitat,null),null);
  assert.equal(pilot(habitat,{...evidence,edgeCode:"wrong"}),null);
  assert.equal(pilot(habitat,{...evidence,origin:{...evidence.origin,elevation:0}}),null);
  assert.equal(pilot(habitat,{...evidence,emittedBranchCodes:new Set([crow.a.branchCode])}),null);
  assert.equal(pilot(habitat,{...evidence,staticAirspace:{
    coverage:bound,obstacles:[{min:p(-.2,-2,0),max:p(.2,2,18)}],
  }}),null);
});

test("Alderwick admits further limb candidates without relaxing spacing or treating obstructed space as clear", () => {
  const tx=-6112,tz=1451, area=seededCrowWoodlandForCell(tx,tz);
  assert.ok(area);
  const supports=area.trees.flatMap(tree=>forestPerchLimb(tree)?.support??[]);
  assert.equal(supports.length,5);
  const prior=supports.filter(s=>s.treeCode.endsWith("/23223/410089")||s.treeCode.endsWith("/23221/410093"));
  const [a,b]=prior.map(s=>positionToEnu(s.contact,area.edge.origin));
  const spacing=Math.hypot(b.east-a.east,b.north-a.north);
  assert.ok(spacing>=11.83 && spacing<=11.85);

  const evidence:CertifiedCrowAirspace={edgeCode:area.edge.code,origin:area.edge.origin,
    emittedBranchCodes: new Set(supports.map(s=>s.branchCode)),
    staticAirspace:{coverage:bound,obstacles:[]}};
  // Control: the rejection is intrinsic to spacing, even with no obstacles.
  assert.equal(pilot(area,{...evidence,emittedBranchCodes:new Set(prior.map(s=>s.branchCode))}),null);
  // More real contact sites now meet the spacing rule in the geometry-free comparison.
  assert.ok(pilot(area,evidence));

  const all:CrowObstacleBounds[]=[];
  let terrainLayers=0, treeLayers=0, taggedFaces=0;
  // Actual terrain and vegetation of the fixed tile and its eight immediate
  // neighbours. This negative test does not claim every runtime layer is
  // covered or a production flight is safe.
  for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++) {
    const cellX=tx+dx,cellZ=tz+dz,x=cellX*8,z=cellZ*8;
    const tile={x:cellX,z:cellZ,minX:x,minZ:z,size:8,level:0,key:`controlled-crow/${cellX}/${cellZ}`};
    const toEnu=(a:number,y:number,b:number)=>positionToEnu({
      ...sourceToLonLat(x+4+a,z+4+b),elevation:y,
    },area.edge.origin);
    const render=buildVegetationGeometry(tile).geometry;
    const trees=crowMeshBounds(render,
      (a,y,b)=>toEnu(a,y*CANONICAL_METRES_PER_SOURCE_UNIT,b));
    const terrain=crowMeshBounds(buildTile(tile,{terrainOnly:true}).terrain,toEnu);
    assert.ok(trees && terrain && terrain.length);
    if(trees.length) treeLayers++;
    terrainLayers++;
    if (dx===0 && dz===0) {
      const exact = new Map<string,string>();
      for (const tree of area.trees) {
        const limb=forestPerchLimb(tree);
        if (!limb) continue;
        const m=sourceUnitsPerMetreAt(tree.z);
        for (const triangle of limb.triangles) {
          const key=triangle.flatMap(([east,up,south])=>[
            Math.fround(tree.x-(x+4)+east*m.x),
            Math.fround(elevationToRenderY(tree.y)+up*m.z),
            Math.fround(tree.z-(z+4)+south*m.z),
          ]).join(",");
          exact.set(key,limb.support.branchCode);
        }
      }
      for(let n=0;n<render.indices.length;n+=3) {
        const coordinates=[render.indices[n],render.indices[n+1],render.indices[n+2]]
          .flatMap(i=>Array.from(render.positions.slice(i*3,i*3+3)));
        const branchCode=exact.get(coordinates.join(","));
        if (branchCode) {
          trees[n/3]={...trees[n/3],branchCode};
          taggedFaces++;
        }
      }
    }
    all.push(...trees,...terrain.map(face=>({...face,min:{...face.min,up:Math.min(face.min.up,bound.min.up)}})));
  }
  assert.equal(terrainLayers,9);
  assert.equal(taggedFaces,40);
  assert.ok(treeLayers>1);
  assert.equal(pilot(area,{...evidence,staticAirspace:{coverage:bound,obstacles:all}}),null);
});
