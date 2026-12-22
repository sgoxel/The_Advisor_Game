import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_SEED } from "../src/config.ts";
import type { Geometry, TileGeometry } from "../src/geometry-core.ts";
import { MEDIEVAL_POI_DRESSING_ART } from "../src/medieval-poi-dressing-art.ts";
import { planNativePoiDressing, type NativePoiDressingInput } from "../src/poi-dressing-native-adapter.ts";
import { appendCriticalSiteGeometry, mergeGeometry } from "../src/site-geometry.ts";
import { criticalSites, siteAccessRoads } from "../src/sites.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, tileForPosition } from "../src/world-core.ts";

const empty=():Geometry=>({positions:new Float32Array(0),normals:new Float32Array(0),colors:new Uint8Array(0),indices:new Uint32Array(0)});

function installed(kind:"ruin"|"way-shrine"){
  const site=criticalSites.find(s=>kind==="ruin"?s.kind==="ruin":s.archetype==="way-shrine")!;
  const accessRoad=siteAccessRoads.find(r=>r.code===site.access.branchCode)!;
  const tile=tileForPosition(site.x,site.z);
  const mesh:TileGeometry={terrain:empty(),structures:empty(),detail:empty(),nature:empty()};
  const built=appendCriticalSiteGeometry(tile,mesh);
  assert.deepEqual(built.codes,[site.code]);
  const input:NativePoiDressingInput={seed:WORLD_SEED,tile,site,accessRoad,
    structures:{mesh:mesh.structures,start:0,count:mesh.structures.indices.length},
    detail:{mesh:mesh.detail,start:0,count:mesh.detail.indices.length},
    readSurface(x,z){return {...finalSurfaceAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)};}};
  return {mesh,input};
}
const ruin=installed("ruin"),shrine=installed("way-shrine");

test("capture consumes actual emitted POI ranges without touching native geometry or leaking occupied boxes into stream receipts",()=>{
 for(const {mesh,input} of [ruin,shrine]){
  const structures=mesh.structures.positions.slice(),detail=mesh.detail.positions.slice();
  const props=planNativePoiDressing(input),shifted=planNativePoiDressing({...input,
    structures:{...input.structures,start:mesh.structures.indices.length,mesh:mergeGeometry(mesh.structures,mesh.structures)},
    detail:{...input.detail,start:mesh.detail.indices.length,mesh:mergeGeometry(mesh.detail,mesh.detail)},
  });
  assert.ok(props.length>0&&props.length<=5);
  assert.deepEqual(props,shifted,"owner window inside a shared SiteBuilder is enough");
  assert.deepEqual(mesh.structures.positions,structures);assert.deepEqual(mesh.detail.positions,detail);
  assert.ok(props.every(p=>p.owner===input.site.code&&Object.keys(p).length===9));
  assert.ok(Buffer.byteLength(JSON.stringify(props))<2400);
 }
});

test("tagged offering uses the actual shrine plinth top, and missing, misaligned or wrong-level witnesses cannot invent art",()=>{
 const {input}=shrine,normal=planNativePoiDressing(input),n=5+input.site.variant%2;
 // Existing SiteBuilder emits two boxes per upright stone, then the dais.
 const tagged=planNativePoiDressing({...input,offeringSurfaceStart:n*2*30});
 assert.deepEqual(shrine.mesh.poiDressing,tagged,"production range capture preserves the actual tagged support");
 assert.deepEqual(ruin.mesh.poiDressing,planNativePoiDressing(ruin.input),"production decoration uses the same owner receipts");
 const unphysical=planNativePoiDressing({...input,offeringSurfaceStart:n*2*30+1});
 assert.ok(normal.length>0&&normal.every(p=>MEDIEVAL_POI_DRESSING_ART[p.model].anchor==="ground-foot"));
 assert.ok(tagged.some(p=>p.model==="offering-vessel"||p.model==="votive-incense-dish"));
 assert.ok(tagged.every(p=>p.model!=="hanging-lantern"));
 assert.deepEqual(unphysical,normal);
 assert.deepEqual(planNativePoiDressing({...input,tile:{...input.tile,level:16,size:4}}),[]);
 assert.deepEqual(planNativePoiDressing({...input,structures:{...input.structures,count:input.structures.count-1}}),[]);
 const broken={...input.structures.mesh,indices:input.structures.mesh.indices.slice()};
 [broken.indices[0],broken.indices[1]]=[broken.indices[1],broken.indices[0]];
 assert.deepEqual(planNativePoiDressing({...input,structures:{...input.structures,mesh:broken}}),[]);
 assert.deepEqual(planNativePoiDressing({...input,site:ruin.input.site}),[]);
});
