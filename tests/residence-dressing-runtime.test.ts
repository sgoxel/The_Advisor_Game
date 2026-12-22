import assert from "node:assert/strict";
import test from "node:test";
import {residenceDressingRuntime,residenceDressingRuntimeCurrent,type ResidenceDressingRuntimeOwner} from "../src/residence-dressing-runtime.ts";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";
import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED} from "../src/residence-lived-in-plan.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import type {Tile} from "../src/world.ts";

const measured={kind:"residence",code:MILLWELL_PILOT_ID,x:-30818.430299504722,z:14953.6824095376,y:22.172753280550335,
 yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3,storeys:1,roomCount:3},
 entranceX:-30818.717943948617,entranceZ:14953.562893101353};
const source=residenceInteriorSource(measured,8);
assert(source);
const tile={key:"documented-millwell",minX:Math.floor(measured.x/2)*2,minZ:Math.floor(measured.z/2)*2,size:2} as Tile;
const seam={outsideY:measured.y,insideY:measured.y};
function packet(lift:number){
 const p=buildResidenceTileShell(tile,MILLWELL_PILOT_SEED,source!,seam,{groundFloorRenderLiftM:lift,preparePhysicsProps:true});
 assert(p);
 return p;
}
const owner:ResidenceDressingRuntimeOwner={tileKey:tile.key,serial:42,seed:MILLWELL_PILOT_SEED,interiorId:MILLWELL_PILOT_ID};
const almost=(a:number,b:number)=>assert(Math.abs(a-b)<.00002,[a,b].join(" vs "));
test("exact Millwell packet grants only middle-room trunk and shelf, on the actual display floor and solid partition",()=>{
 const p=packet(.035),ret=residenceDressingRuntime(p,owner,{...owner});
 assert.deepEqual(ret.map(x=>x.recipe.key),["simple-shelf","travel-trunk"]);
 const [shelf,trunk]=ret;
 assert(shelf.roomKey.endsWith("/ROOM/1")&&trunk.roomKey===shelf.roomKey);
 assert.deepEqual(ret,residenceDressingRuntime(packet(.035),owner,owner));
 almost(shelf.bounds.z1,5.74);almost(shelf.sceneCenterM[1],1.365);almost(shelf.yawRad,Math.PI);
 almost(trunk.sceneCenterM[1]-trunk.centerM[1],.035);
 almost(p.placement.fromWorld(trunk.worldCenter).aboveFloorM,trunk.sceneCenterM[1]);
 almost(p.placement.fromWorld(shelf.worldFront).inwardM,shelf.centerM[2]-1);
 for(const item of ret)assert(item.bounds.x0>.85||item.bounds.x1<-.85,"center egress remains clear");
 const flat=residenceDressingRuntime(packet(0),owner,owner);
 assert.deepEqual(flat.map(r=>r.id),ret.map(r=>r.id));
 almost(flat[1].sceneCenterM[1],flat[1].centerM[1]);almost(flat[0].sceneCenterM[1],shelf.sceneCenterM[1]);
 assert.deepEqual(p.mesh,packet(.035).mesh,"dressing leaves existing indices, leaf ranges and support buffers unchanged");
});

test("wrong/closed/stale tile and unevidenced homes emit no receipt; owner replacement does not renumber props",()=>{
 const p=packet(.035),old=residenceDressingRuntime(p,owner,owner);
 for(const w of [undefined,{...owner,serial:41},{...owner,serial:NaN},{...owner,tileKey:"somewhere-else"},
    {...owner,seed:"other"},{...owner,interiorId:"some-other-house"}]){
  assert.deepEqual(residenceDressingRuntime(p,owner,w),[]);
 }
 assert.deepEqual(residenceDressingRuntime({...p,tileKey:"old"},owner,owner),[]);
 assert.deepEqual(residenceDressingRuntime({...p,portalKey:"bad"},owner,owner),[]);
 assert(residenceDressingRuntimeCurrent(old[0],owner,owner));
 const next={...owner,serial:43};
 assert(!residenceDressingRuntimeCurrent(old[0],next,next));
 const fresh=residenceDressingRuntime(p,next,next);
 assert.deepEqual(fresh.map(x=>x.id),old.map(x=>x.id));
 assert(fresh.every(x=>x.owner.serial===43));
});

test("widened door/route, missing roof or changed ground support fails closed",()=>{
 const p=packet(.035),base=p.shell.roomPlan!;
 const partitions=base.partitions.map((q,i)=>i===1?{...q,opening:{...q.opening,left:-1.6,right:1.7}}:q);
 const widened={...p,shell:{...p.shell,roomPlan:{...base,partitions}}};
 assert.deepEqual(residenceDressingRuntime(widened,owner,owner),[]);
 assert.deepEqual(residenceDressingRuntime({...p,shell:{...p.shell,ceiling:{...p.shell.ceiling,panels:[]}}},owner,owner),[]);
 assert.deepEqual(residenceDressingRuntime({...p,shell:{...p.shell,ceiling:{...p.shell.ceiling,yM:1.6}}},owner,owner),[]);
 assert.deepEqual(residenceDressingRuntime({...p,mesh:{...p.mesh,supports:[]}},owner,owner),[]);
 const positions=p.mesh.geometry.positions.slice();
 positions[0]+=.1;
 assert.deepEqual(residenceDressingRuntime({...p,mesh:{...p.mesh,geometry:{...p.mesh.geometry,positions}}},owner,owner),[]);
});
