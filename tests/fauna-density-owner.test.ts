import assert from "node:assert/strict";
import test from "node:test";
import { CANONICAL_PLANET_RADIUS, canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat } from "../src/planet.ts";
import {
  FAUNA_DENSITY_CELL_LEVEL, FAUNA_GROUPS_PER_KM2, faunaDensityCellAreaM2,
  faunaDensityCellsNear, faunaDensityTarget, resolveFaunaDensityCell,
  type LegacyFaunaGroup,
} from "../src/fauna-density-owner.ts";

const seed="ADVISOR-0126-ALDERWICK", foundation="v5", L=FAUNA_DENSITY_CELL_LEVEL, n=2**L;
const center=canonicalCell(Math.PI/2,0,L,seed,foundation);
const corner={...center,u:0,v:0,id:"corner"};
const at=(c:typeof center,u=.5,v=.5)=>unitToLonLat(cubeFaceToUnit(c.face,2*(c.u+u)/n-1,2*(c.v+v)/n-1));

test("quota uses actual cube-sphere area; small high-angle corners are not assigned equatorial population",()=>{
  assert.equal(FAUNA_GROUPS_PER_KM2,50);
  assert.ok(Math.abs(6*faunaDensityCellAreaM2({face:0,u:0,v:0,level:0})-4*Math.PI*CANONICAL_PLANET_RADIUS**2)<.01);
  assert.ok(faunaDensityCellAreaM2(center) > 5 * faunaDensityCellAreaM2(corner));
  for(const cell of [center,corner]) {
    const exact = faunaDensityCellAreaM2(cell)*50/1e6;
    assert.ok(Math.abs(faunaDensityTarget(cell)-exact)<1);
    const children=[0,1].flatMap(dy=>[0,1].map(dx=>faunaDensityCellAreaM2({face:cell.face,level:L+1,u:2*cell.u+dx,v:2*cell.v+dy})));
    assert.ok(Math.abs(children.reduce((a,b)=>a+b,0)-faunaDensityCellAreaM2(cell))<.0002);
  }
});

test("mixed groups share one area-normalized budget; changing herd sizes doesn't buy new slots",()=>{
  const build = (count:number) => resolveFaunaDensityCell(seed,foundation,center,[],slot=>({
    species:slot.slot%2?"rabbit":"gazelle",footprintM:10,memberCount:count,group:{ id:slot.id }
  }));
  const result=build(3), larger=build(8);
  assert.ok(Math.abs(result.target - 50*result.areaM2/1e6)<1);
  assert.equal(result.added.length,result.target);
  assert.equal(result.actualGroups,result.target);
  assert.ok(Math.abs(result.actualGroupsPerKm2!-50)<1e6/result.areaM2);
  assert.deepEqual(build(3),result);
  assert.deepEqual(larger.added.map(g=>g.id),result.added.map(g=>g.id));
  assert.equal(new Set(result.added.map(g=>g.species)).size,2);
  assert.equal(new Set(result.added.map(g=>g.id)).size,result.added.length);
  assert.ok(result.added.every((a,i)=>result.added.slice(i+1).every(b=>greatCircleDistance(a.anchor,b.anchor)>=24)));
});

test("old identities count only in their own cell; overlap is excluded, and no old group moves or is deleted",()=>{
  const old=(id:string,anchor: ReturnType<typeof at>, radiusM:number):LegacyFaunaGroup=>
    ({id,anchor,footprints:[{position:anchor,radiusM}]});
  const neighbor={...center,v:center.v+1};
  const legacy=[old("existing",at(center),35),old("near-boundary",at(neighbor,.5,.001),20)];
  const before=JSON.stringify(legacy);
  const trial=(list:readonly LegacyFaunaGroup[])=>resolveFaunaDensityCell(seed,foundation,center,list,
    c=>({species:"rabbit",footprintM:12,memberCount:3,group:c.id}));
  const result=trial(legacy);
  assert.equal(result.existingGroups,1);
  assert.equal(result.actualGroups,result.target);
  for(const c of result.added) for(const g of legacy) {
    assert.ok(g.footprints.every(f=>greatCircleDistance(c.anchor,f.position)>=c.footprintM+f.radiusM+4));
  }
  assert.equal(JSON.stringify(legacy),before);
  assert.deepEqual(trial([...legacy, legacy[0]].reverse()),result);
  const conflicting=trial([...legacy,old("existing",at(center,.1,.1),10)]);
  assert.equal(conflicting.status,"invalid-legacy");
  assert.equal(conflicting.actualGroups,null);
  assert.equal(conflicting.attempts,0);
  const many=Array.from({length:result.target+3},(_,i)=>old("old-"+i,at(center,.01+.01*i,.1),3));
  const crowded=trial(many);
  assert.equal(crowded.added.length,0);
  assert.equal(crowded.actualGroups,many.length);
});

test("never fills unsuitable anchors, accepts simulated individual placeholders, or multiplies predators",()=>{
  const unsuitable=resolveFaunaDensityCell(seed,foundation,center,[],()=>null);
  assert.equal(unsuitable.attempts,49);
  assert.equal(unsuitable.actualGroups,0);
  const unproven=resolveFaunaDensityCell(seed,foundation,corner,[],c=>({
    species:(c.slot%2?"wolf":"duck") as "duck",footprintM:2,memberCount:c.slot%2?3:1,group:c.id
  }));
  assert.equal(unproven.actualGroups,0);
});

test("bounded interest enumerates seam neighbours without affecting owning-cell results",()=>{
  const seam={lon:Math.PI/4,lat:0}, query=faunaDensityCellsNear(seam,145,seed,foundation);
  assert.ok(query.length>1 && query.length<20);
  assert.equal(new Set(query.map(c=>c.face)).size,2);
  assert.equal(new Set(query.map(c=>c.id)).size,query.length);
  const onDateline=faunaDensityCellsNear({lon:Math.PI,lat:0},145,seed,foundation);
  assert.deepEqual(onDateline,faunaDensityCellsNear({lon:-Math.PI,lat:0},145,seed,foundation));
  assert.throws(()=>faunaDensityCellsNear(seam,1e6,seed,foundation));
  const groups=query.flatMap(cell=>resolveFaunaDensityCell(seed,foundation,cell,[],s=>({
    species:"rabbit",footprintM:14,memberCount:3,group:s.id,
  })).added);
  assert.ok(groups.some(g=>g.cell.face===query[0].face)&&groups.some(g=>g.cell.face!==query[0].face));
  for(const [i,a] of groups.entries()) for(const b of groups.slice(i+1)) {
    assert.ok(greatCircleDistance(a.anchor,b.anchor)>=32);
  }
});

test("exact 1 km² physical survey across multiple cells reports actual groups, not candidate slots",()=>{
  const r=CANONICAL_PLANET_RADIUS, west=-500/r, east=500/r, north=Math.asin(500/r), south=-north;
  const exactArea=r**2*(east-west)*(Math.sin(north)-Math.sin(south));
  assert.ok(Math.abs(exactArea-1e6)<1e-6);
  const edges=[west,east].flatMap(lon=>[south,north].map(lat=>canonicalCell(lon,lat,L,seed,foundation)));
  const a=(k:"u"|"v")=>Math.min(...edges.map(c=>c[k]))-1, b=(k:"u"|"v")=>Math.max(...edges.map(c=>c[k]))+1;
  let mixedCount=0, dryUnsuitableCount=0, candidates=0;
  for(let u=a("u");u<=b("u");u++) for(let v=a("v");v<=b("v");v++) {
    const index={face:edges[0].face,level:L,u,v};
    const suitable=resolveFaunaDensityCell(seed,foundation,index,[],({id,slot})=>({
      species:slot%2?"rabbit":"gazelle",memberCount:3,footprintM:10,group:id,
    }));
    const countInside=(list: typeof suitable.added)=>list.filter(g=>
      g.anchor.lon>=west && g.anchor.lon<east && g.anchor.lat>=south && g.anchor.lat<north).length;
    mixedCount+=countInside(suitable.added);
    candidates+=suitable.attempts;
    dryUnsuitableCount+=countInside(resolveFaunaDensityCell<string>(seed,foundation,index,[],()=>null).added);
  }
  assert.equal(mixedCount,50);
  assert.ok(candidates > mixedCount);
  assert.equal(dryUnsuitableCount,0);
});
