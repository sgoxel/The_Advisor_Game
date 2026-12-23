import assert from "node:assert/strict";
import test from "node:test";
import {marketDressingReceipts} from "../src/bazaar-themed-dressing.ts";
import {nativeMarketShadePocket} from "../src/bazaar-shade-pocket.ts";
import {buildTile,type Geometry} from "../src/geometry.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "../src/planet.ts";
import {featuresFor,finalSurfaceAt,tileForPosition,WORLD_SEED} from "../src/world.ts";

const x=-45264.6013945726,z=14767.118646199917,tile=tileForPosition(x,z);
const owner=featuresFor(tile).find(f=>f.kind==="service"&&f.service==="market"&&f.name==="The Corn Market");
assert(owner?.widthM&&owner.depthM&&owner.yawRad!==undefined);
const packet=buildTile(tile,{skipBaseTerrain:true});
const baseline=marketDressingReceipts(WORLD_SEED,{...owner,widthM:owner.widthM,depthM:owner.depthM});
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),indices:new Uint32Array(),colors:new Uint8Array()});
const nativeMesh=packet.structures,close=packet.closeDetail,treads=packet.inspectionStairTreads;
assert(close&&treads?.length===3);
const range=[treads[0][0]-6,treads[0][0]] as const;
const neighbours=(x:number,z:number)=>{
 const tiles=new Map<string,typeof tile>();
 for(const dx of [-2,2])for(const dz of [-2,2]){
  const t=tileForPosition(x+dx,z+dz,15);tiles.set(t.key,t);
 }
 return [...tiles.values()].flatMap(t=>featuresFor(t));
};
const stock=[nativeMesh,packet.detail,close,packet.nature,empty(),empty(),empty()];
const input={seed:WORLD_SEED,owner,tile,deck:{mesh:nativeMesh,range},stock,
 utilities:baseline,nearby:neighbours,ground:finalSurfaceAt};
const shade=nativeMarketShadePocket(input);
const toSource=(lx:number,lz:number)=>{
 const {x,z,yawRad}=owner,u=sourceUnitsPerMetreAt(z),c=Math.cos(yawRad!),s=Math.sin(yawRad!);
 return {x:wrapSourceX(x+(lx*c+lz*s)*u.x),z:z+(-lx*s+lz*c)*u.z};
};

test("Corn Market worker appends one rear cloth umbrella on the real deck without changing the original fourteen rows",()=>{
 assert.equal(baseline.length,14);
 assert(shade);
 assert.deepEqual(packet.marketDressing,[...baseline,shade]);
 assert.deepEqual(buildTile(tile,{skipBaseTerrain:true}).marketDressing,packet.marketDressing);
 assert.deepEqual(shade,{...toSource(0,7.8),y:owner.y+.18,yaw:owner.yawRad!+Math.PI,
  id:JSON.stringify([WORLD_SEED,owner.code,"theme-prop-v1","bazaar/verified-rear-shade/v1"]),kind:"market-umbrella",variant:1});
 assert.equal(packet.marketDressing?.filter(r=>r.kind==="market-umbrella").length,1);
 assert(buildTile(tileForPosition(x,z,16),{skipBaseTerrain:true}).marketDressing?.every(p=>p.kind!=="market-umbrella"));
 assert.equal(treads.length,3,"keep existing aisle top and both walkable aprons");
});

test("missing/shifted deck, unsupported village dimensions, hollow/rotated top or incomplete market survey cannot add shade",()=>{
 assert.equal(nativeMarketShadePocket({...input,owner:{...owner,widthM:18,depthM:13}}),undefined);
 assert.equal(nativeMarketShadePocket({...input,deck:{mesh:nativeMesh,range:[0,0]}}),undefined);
 assert.equal(nativeMarketShadePocket({...input,deck:{mesh:nativeMesh,range:treads[0]}}),undefined,"no support on the aisle");
 const badPositions=nativeMesh.positions.slice(),bad={...nativeMesh,positions:badPositions};
 badPositions[nativeMesh.indices[range[0]]*3+1]+=.20/M;
 assert.equal(nativeMarketShadePocket({...input,deck:{mesh:bad,range},stock:[bad,...stock.slice(1)]}),undefined);
 assert.equal(nativeMarketShadePocket({...input,nearby:()=>undefined}),undefined);
 assert.equal(nativeMarketShadePocket({...input,ground:(x,z)=>({...finalSurfaceAt(x,z),walkable:false})}),undefined);
 assert.equal(nativeMarketShadePocket({...input,owner:{...owner,...{entranceX:shade!.x,entranceZ:shade!.z}}}),undefined);
});

test("authored awning geometry, resting fixture, existing receipt and neighbouring route each veto the shade cell",()=>{
 const roof=empty(),q=toSource(0,7.8),ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2;
 const awning={...roof,positions:new Float32Array([
  q.x-ox,(owner.y+1.95)/M,q.z-oz,q.x-ox+.020,(owner.y+1.95)/M,q.z-oz,q.x-ox,(owner.y+1.95)/M,q.z-oz+.020,
 ]),indices:Uint32Array.from([0,1,2])};
 assert.equal(nativeMarketShadePocket({...input,stock:[...stock.slice(0,6),awning]}),undefined);
 const cargo={...baseline[0],...q};
 assert.equal(nativeMarketShadePocket({...input,utilities:[...baseline,cargo]}),undefined);
 assert.equal(nativeMarketShadePocket({...input,utilities:[...baseline,shade!]}),undefined);
 const path={...owner,code:owner.code+"/existing-route",kind:"path" as const,...q,widthM:1.2,depthM:4};
 assert.equal(nativeMarketShadePocket({...input,nearby:(x,z)=>[...neighbours(x,z),path]}),undefined);
 const obstacle={...owner,code:owner.code+"/neighbor-bench",kind:"bench" as const,...toSource(0,12),widthM:1.8,depthM:.65};
 assert.equal(nativeMarketShadePocket({...input,nearby:(x,z)=>[...neighbours(x,z),obstacle]}),undefined);
});
