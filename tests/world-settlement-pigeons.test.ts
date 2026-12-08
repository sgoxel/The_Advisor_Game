import assert from "node:assert/strict";
import {test} from "node:test";
import {tickAtLocalTime} from "../src/clock.ts";
import {cities,villages} from "../src/geography.ts";
import {buildPropForTest} from "../src/geometry.ts";
import {outsideIntercityWildlifeExclusion} from "../src/world-core.ts";
import {INN_ROOF} from "../src/inn-roof-layout.ts";
import {positionToEnu,lonLatToSource} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {featuresFor,finalSurfaceAt,tileForPosition} from "../src/world.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {pigeonsAt} from "../src/settlement-pigeons.ts";
import {compilePigeonObstacleColumns,seededPigeonFlockForSettlement,worldPigeonFlockForSettlement} from "../src/world-settlement-pigeons.ts";

const place=villages.find(v=>v.name==="Deep Sablewell")!;

test("fixed village keeps a lawful flock by moving it from the well to the real inn",()=>{
  const f=worldPigeonFlockForSettlement(place);
  assert.ok(f);
  assert.equal(f.members.length,3);
  const plan=settlementExteriorFor(place),plot=plan.plots.find(p=>p.service==="inn")!;
  const emitted=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(p=>p.kind==="service"&&p.service==="inn"&&p.code.endsWith("/"+plot.id));
  assert.ok(emitted);
  assert.equal(f.roost.featureCode,emitted.code);
  assert.ok(Math.abs(f.roost.origin.elevation-(emitted.y+INN_ROOF.bottomM+INN_ROOF.thicknessM))<.001);
  const fromCache=seededPigeonFlockForSettlement(place);
  assert.deepEqual(fromCache,f);
  assert.equal(seededPigeonFlockForSettlement(place),fromCache);
  const start=tickAtLocalTime(3,43200,f.roost.origin.lon);
  const observations=[0,20,45,122,80,49].map(t=>pigeonsAt(f,start+t));
  for(const i of [5,2,0,4,1,3])assert.deepEqual(pigeonsAt(fromCache!,start+[0,20,45,122,80,49][i]),observations[i]);
});

test("a real well inside the safe road margin is rejected even though its roof exists",()=>{
  const plot=settlementExteriorFor(place).plots.find(p=>p.kind==="well")!;
  const well=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(p=>p.kind==="well"&&p.code.endsWith("/"+plot.id));
  assert.ok(well);
  assert.equal(outsideIntercityWildlifeExclusion(well.x,well.z,.75),false);
  assert.notEqual(seededPigeonFlockForSettlement(place)?.roost?.featureCode,well.code);
  const alde=villages.find(v=>v.name==="Alderwick")!, alderFlock=seededPigeonFlockForSettlement(alde);
  assert.ok(alderFlock?.roost.featureCode.endsWith("/PLOT/BUTCHER"));
  const src=lonLatToSource(alderFlock.roost.origin.lon,alderFlock.roost.origin.lat);
  assert.equal(outsideIntercityWildlifeExclusion(src.x,src.z,.75),true);
});

test("columns include building height and tree crown margins and exclude the chosen roof from broad phase",()=>{
  const tree={kind:"tree",code:"controlled-tree",x:0,z:0,y:2,variant:0} as const;
  const scale=sourceUnitsPerMetreAt(tree.z);
  const house={kind:"residence",code:"controlled-house",x:20*scale.x,z:0,y:10,variant:0,
    widthM:8,depthM:10,yawRad:Math.PI/2} as const;
  const roof={kind:"well",code:"chosen-roof",x:50*scale.x,z:0,y:12,variant:0} as const;
  const top=compilePigeonObstacleColumns([tree,house,roof],roof.code);
  assert.ok(top);
  assert.equal(top(4.5*scale.x,0),14,"wing buffer includes the crown edge");
  assert.equal(top(5*scale.x,0),-Infinity);
  assert.equal(top(house.x+4.8*scale.x,0),14.3);
  assert.equal(top(house.x+7*scale.x,0),-Infinity);
  assert.equal(top(roof.x,roof.z),-Infinity);
  assert.equal(compilePigeonObstacleColumns([{...tree,y:NaN}],roof.code),null);
  assert.equal(compilePigeonObstacleColumns(Array.from({length:321},(_,i)=>({...tree,code:String(i)})),roof.code),null);
});

test("the presentation's focus only looks up nearby stock and does not reroll a flock",async()=>{
  const {pigeonFlockInView,pigeonSettlementNear}=await import("../src/pigeon-focus.ts");
  const {enuToPosition}=await import("../src/planet.ts");
  const f=seededPigeonFlockForSettlement(place)!;
  const {x,z}=lonLatToSource(f.roost.origin.lon,f.roost.origin.lat);
  const away=enuToPosition({east:200,north:0,up:0},f.roost.origin),a=lonLatToSource(away.lon,away.lat);
  assert.equal(pigeonSettlementNear(x,z),place.code);
  assert.equal(pigeonFlockInView(f,x,z,4),f);
  assert.equal(pigeonFlockInView(f,x,z,20),f);
  assert.equal(pigeonFlockInView(f,x,z,38),null);
  assert.equal(pigeonFlockInView(f,a.x,a.z,4),null);
  assert.equal(pigeonFlockInView(f,x,z,4),f);
});

test("Ashcrest picks the real butcher roof rather than the inn inside the road margin",async()=>{
  const city=cities[0];
  const f=seededPigeonFlockForSettlement(city);
  assert.ok(f,city.name);
  assert.ok(f.members.length>=3);
  const plot=settlementExteriorFor(city).plots.find(p=>p.service==="butcher")!;
  const emitted=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(p=>p.kind==="service"&&p.service==="butcher"&&p.code===f.roost.featureCode);
  assert.ok(emitted);
  const {pigeonFlockInView,pigeonSettlementNear}=await import("../src/pigeon-focus.ts");
  assert.equal(outsideIntercityWildlifeExclusion(emitted.x,emitted.z,.75),true);
  assert.equal(pigeonSettlementNear(emitted.x,emitted.z),city.code);
  assert.equal(pigeonFlockInView(f,emitted.x,emitted.z,20),f);
  const night=tickAtLocalTime(3,10800,f.roost.origin.lon);
  const members=pigeonsAt(f,night);
  assert.deepEqual(members,pigeonsAt(seededPigeonFlockForSettlement(city)!,night));
  for(const lod of [8,16]){
    const geo=buildPropForTest(emitted,lod).structures, pos=geo.positions, ids=geo.indices;
    for(const bird of members) {
      assert.equal(bird.action,"perch");
      const {east:x,north}=positionToEnu(bird.position,f.roost.origin), z=-north;
      let top=-Infinity;
      for(let i=0;i<ids.length;i+=3){
        const v0=ids[i]*3,v1=ids[i+1]*3,v2=ids[i+2]*3;
        const ax=pos[v0],az=pos[v0+2],bx=pos[v1],bz=pos[v1+2],cx=pos[v2],cz=pos[v2+2];
        const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
        if(Math.abs(det)<1e-8)continue;
        const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/det,
          v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/det,w=1-u-v;
        if(Math.min(u,v,w)>=-1e-6)top=Math.max(top,u*pos[v0+1]+v*pos[v1+1]+w*pos[v2+1]);
      }
      assert.ok(Math.abs(top+emitted.y-bird.position.elevation)<.001,"actual roof triangle under each bird");
    }
  }
  assert.ok(Array.from({length:150},(_,i)=>pigeonsAt(f,
    tickAtLocalTime(3,43200,f.roost.origin.lon)+i)).flat().some(a=>a.action==="fly"));
  console.log(JSON.stringify({city:city.name,code:city.code,flock:f.members.length,position:f.roost.origin}));
});
