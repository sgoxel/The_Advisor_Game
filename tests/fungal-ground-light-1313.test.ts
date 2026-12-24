import assert from "node:assert/strict";
import test from "node:test";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {tileForPosition} from "../src/world.ts";
import {FUNGAL_BUDGET} from "../src/fungal-biome.ts";
import {EMPTY_FUNGAL_GROUND,FUNGAL_GROUND_GAIN,FUNGAL_GROUND_GLSL,FUNGAL_GROUND_WGSL,FUNGAL_GROUND_GLSL_DECL,FUNGAL_GROUND_WGSL_DECL,applyFungalGround,groundFungalForTile,fungalGroundAttenuation,type FungalGroundSource} from "../src/fungal-ground-light.ts";
import {readFileSync} from "node:fs";
const x=-81955.83854213705,z=-26238.522167819792;
const source:FungalGroundSource={id:"exact Alderwick pilot light",x,z,world:[1,.55/M,2],color:[83,180,248],rangeM:FUNGAL_BUDGET.lightRangeM,intensity:FUNGAL_BUDGET.lightIntensity};
const at=(dx:number,h:number,dz:number)=>[1+dx/M,h/M,2+dz/M] as const;
test("three-source bounded physical light and adjacent native tile scope with unchanged no-light path",()=>{
 const owner=tileForPosition(x,z),m=sourceUnitsPerMetreAt(z);
 assert.equal(groundFungalForTile(owner,[source]).length,1);
 assert.equal(groundFungalForTile(tileForPosition(x+10,z),[source]).length,0);
 assert.equal(groundFungalForTile({...owner,size:128},[source]).length,0);
 const edge={...source,x:owner.minX+.05*m.x};assert.equal(groundFungalForTile(tileForPosition(owner.minX-1,z),[edge]).length,1);
 assert.equal(groundFungalForTile(owner,[source,source]).length,1);
 assert.equal(groundFungalForTile(owner,[source,source,source,source]).length,0);
 assert.equal(groundFungalForTile(owner,[{...source,rangeM:40}]).length,0);
 const near=fungalGroundAttenuation(source,at(0,0,0)),mid=fungalGroundAttenuation(source,at(2,0,0));
 assert(near>mid&&mid>0&&near<FUNGAL_BUDGET.lightIntensity*FUNGAL_GROUND_GAIN);
 assert.equal(FUNGAL_GROUND_GAIN,4.32); // prior measured .72 gave 1.76/255; target ~10.6 before actual night proof
 assert.equal(fungalGroundAttenuation(source,at(3.51,0,0)),0);
 assert.equal(fungalGroundAttenuation(source,at(3.5,0,0)),0);assert.equal(fungalGroundAttenuation(source,at(0,1,0)),0);
 const params=new Map<string,unknown>(),mesh={setParameter(n:string,v:number|number[]){params.set(n,v);}};
 applyFungalGround(mesh,[source]);assert.equal(params.get("fgCount"),1);
 assert.deepEqual(params.get("fgPos0"),[...source.world,(M/source.rangeM)**2]);
 applyFungalGround(mesh,EMPTY_FUNGAL_GROUND);assert.equal(params.get("fgCount"),0);
 assert(!params.has("fgPos1"));
});
test("only near material has guarded shadow-output addition, paired GLSL/WGSL implementations",()=>{
 for(const i of [0,1,2]){assert(FUNGAL_GROUND_GLSL_DECL.includes("fgPos"+i)&&FUNGAL_GROUND_WGSL_DECL.includes("fgPos"+i));}
 assert.match(FUNGAL_GROUND_GLSL,/if\(fgCount>0\.0\)/);assert.match(FUNGAL_GROUND_WGSL,/if\(uniform.fgCount>0\.0\)/);
 assert(FUNGAL_GROUND_GLSL_DECL.includes("dot(d,d)*light.w")&&FUNGAL_GROUND_WGSL_DECL.includes("dot(d,d)*light.w"));
 assert(FUNGAL_GROUND_GLSL.includes("gl_FragColor.rgb+=")&&FUNGAL_GROUND_WGSL.includes("output.color.rgb+"));
 const material=readFileSync(new URL("../src/surface-presentation.ts",import.meta.url),"utf8"),main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8"),scene=readFileSync(new URL("../src/themed-world-scene.ts",import.meta.url),"utf8");
 assert(material.includes("TERRAIN_APPLY_SHADOW_GLSL+FUNGAL_GROUND_GLSL")&&material.includes("TERRAIN_APPLY_SHADOW_WGSL+FUNGAL_GROUND_WGSL"));
 assert.equal(main.match(/installFungalGroundTerrain\(terrainMaterial\)/g)?.length,1);
 assert(main.includes("if(!lights.length&&!fungalGroundMeshes.size)return")&&main.includes("r.tile.size!==2")&&main.includes("mesh.material!==terrainMaterial"));
 assert(scene.includes("active.has(l.propId)")&&scene.includes("e.light?.enabled"));
});
