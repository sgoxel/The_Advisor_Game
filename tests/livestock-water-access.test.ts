import assert from "node:assert/strict";
import { test } from "node:test";
import { enuToPosition, lonLatToSource, positionToEnu, sourceToLonLat, wrapSourceX, greatCircleDistance, type CanonicalPosition } from "../src/planet.ts";
import { villages } from "../src/geography.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";
import { featuresFor, finalSurfaceAt, resolvedHorsePaddocksFor, tileForPosition } from "../src/world.ts";
import { drainageRecipes, freshwaterAccessAt } from "../src/hydrology.ts";
import { livestockWaterDistance, resolveLivestockWaterAccess } from "../src/livestock-water-access.ts";
import { seededLakeDrinkingPoint, seededRiverDrinkingPoint, suppliedVillageWellPoint } from "../src/world-livestock-water.ts";
import { livestockClearsCanonicalRiver } from "../src/livestock-river-sweep.ts";
import { livestockCorridorCertificate, type LivestockGroundSurvey } from "../src/livestock-route-corridor.ts";
import { emittedTerrainGradeCells, withLivestockTerrainGrades, withLivestockTerrainWitnesses } from "../src/livestock-terrain-evidence.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { horseSiteAt } from "../src/domestic-horses.ts";

const term=(centre:CanonicalPosition,east:number,north=0)=>enuToPosition({east,north,up:0},centre);
const dryPosition=(p:CanonicalPosition)=> {
  const {x,z}=lonLatToSource(p.lon,p.lat), s=finalSurfaceAt(x,z);
  assert.ok(s.walkable && s.water.kind==="none" && s.deckHeight===null);
  return {...p,elevation:s.surfaceHeight};
};

test("fixed emitted well authorizes a point only with matching explicit potable service",()=>{
  const place=villages.find(v=>v.name==="Deep Sablewell")!, plot=settlementExteriorFor(place).plots.find(p=>p.kind==="well")!;
  const well=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(p=>p.kind==="well"&&p.code.endsWith("/"+plot.id))!;
  assert.ok(well);
  const centre={...sourceToLonLat(well.x,well.z),elevation:well.y}, east=term(centre,3.2);
  const svc={wellId:well.code,placeCode:place.code,potable:true,openForStock:true};
  assert.equal(suppliedVillageWellPoint(place,well.code,east,null),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,east,{...svc,openForStock:false}),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,east,{...svc,potable:false}),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,east,{...svc,placeCode:"other"}),null);
  assert.equal(suppliedVillageWellPoint(place,"trough",east,{...svc,wellId:"trough"}),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,centre,svc),null);
  const source=suppliedVillageWellPoint(place,well.code,east,svc);
  assert.ok(source);
  const start=dryPosition(term(centre,10)), mid=dryPosition(term(centre,7));
  const route={source,path:[start,mid,source.approach]};
  // Independent controlled whole-cell assertions, not an inferred world route
  // or a service grant. Ground coordinates remain the real pinned well fixture.
  const clear = { access:"public" as const, dry:true, clear:true, maxGrade:.10 };
  const survey: LivestockGroundSurvey = {
    origin:start,minX:-8,minZ:-3,width:10,depth:6,solids:[],
    cells:Array.from({length:60},()=>clear),
  };
  const at=lonLatToSource(start.lon,start.lat), tile=tileForPosition(at.x,at.z,13);
  const grounded=withLivestockTerrainGrades(survey,[tile]);
  assert.ok(grounded);
  assert.equal(grounded.cells.filter(c=>c!==null).length,52);
  const worldCorridor=livestockCorridorCertificate("fixture-owner",.26,grounded)!;
  // The emitted ground has actual incomplete coverage near the fixed start.
  // Do not invent supporting surface from point samples or ease the tolerances.
  assert.equal(resolveLivestockWaterAccess("horse",start,[route],worldCorridor),null);
  const shortened={source,path:[mid,source.approach]};
  assert.ok(resolveLivestockWaterAccess("horse",mid,[shortened],worldCorridor));
  const noRight=[...survey.cells];
  noRight[3*survey.width+3]=null;
  const denied=withLivestockTerrainGrades({...survey,cells:noRight},[tile])!;
  assert.equal(denied.cells[3*survey.width+3],null);
  assert.equal(resolveLivestockWaterAccess("horse",mid,[shortened],
    livestockCorridorCertificate("fixture-owner",.26,denied)),null);
  // The full positive remains only a controlled whole-cell fixture.
  const corridor=livestockCorridorCertificate("fixture-owner",.26,survey)!;
  const access=resolveLivestockWaterAccess("horse",start,[route],corridor);
  assert.ok(access && access.sourceId===well.code && access.distanceM>6.7 && access.distanceM<6.9);
  assert.equal(livestockWaterDistance(start,access),access.distanceM);
  assert.equal(livestockWaterDistance(mid,access),Infinity);
  assert.equal(resolveLivestockWaterAccess("horse",start,[route],null),null);
  const eastOf=(p:CanonicalPosition)=>positionToEnu(p,start).east;
  assert.ok(eastOf(mid)>-4.9 && eastOf(source.approach)<-5.1);
  const fence=livestockCorridorCertificate("fixture-owner",.26,{...survey,solids:[
    {minX:-5.1,maxX:-4.9,minZ:-1,maxZ:1},
  ]})!;
  assert.ok(fence(start,mid,.8));
  assert.equal(resolveLivestockWaterAccess("horse",start,[route],fence),null);
  // A sub-cell post outside the centreline clears the goat/sheep radius only.
  const post=livestockCorridorCertificate("fixture-owner",.26,{...survey,solids:[
    {minX:-5.1,maxX:-4.9,minZ:.6,maxZ:.65},
  ]})!;
  assert.equal(resolveLivestockWaterAccess("horse",start,[route],post),null);
  assert.ok(resolveLivestockWaterAccess("goat",start,[route],post));
  assert.ok(resolveLivestockWaterAccess("sheep",start,[route],post));
  for(const unsafe of [null,{...clear,dry:false},{...clear,clear:false},
    {...clear,maxGrade:.30},{...clear,access:"owned" as const,ownerId:"other"}]){
    const cells=[...survey.cells];
    cells[3*survey.width+3]=unsafe; // swept interior, not an endpoint
    const restricted=livestockCorridorCertificate("fixture-owner",.26,{...survey,cells})!;
    assert.equal(resolveLivestockWaterAccess("horse",start,[route],restricted),null);
    cells[3*survey.width+3]=clear; // cannot retroactively mutate a certificate
    assert.equal(resolveLivestockWaterAccess("horse",start,[route],restricted),null);
  }
  assert.equal(corridor(start,term(start,-7.5),.8),false); // footprint leaves surveyed frame
  assert.equal(livestockCorridorCertificate("fixture-owner",.26,{...survey,cells:[]}),null);
  assert.equal(resolveLivestockWaterAccess("horse",start,[route,route],corridor),null);
  assert.equal(resolveLivestockWaterAccess("horse",start,[{source,path:[mid,source.approach]}],corridor),null);
});

test("species limits use travelled route rather than a source at its straight-line distance",()=>{
  const origin={lon:0,lat:0,elevation:5};
  const via=[origin,...Array.from({length:8},(_,i)=>term(origin,10*(i+1),0)),
    ...Array.from({length:9},(_,i)=>term(origin,80,10*(i+1)))];
  const source={id:"controlled-well",kind:"well" as const,approach:via.at(-1)!};
  const routes=[{source,path:via}], certified=()=>true;
  assert.ok(resolveLivestockWaterAccess("goat",origin,routes,certified));
  assert.ok(resolveLivestockWaterAccess("horse",origin,routes,certified));
  assert.equal(resolveLivestockWaterAccess("sheep",origin,routes,certified),null);
  assert.equal(resolveLivestockWaterAccess("horse",origin,[{source,path:[origin,source.approach]}],certified),null);
});

test("the fixed lake 2 steep edge is not drinkable and the original Deep Sablewell paddock remains dry",()=>{
  // Same cross-section as the existing SEED lake 2 duck scene, not a new bank search.
  const shore={lon:-2.8400487471802043,lat:.6294588763837693,elevation:0}, bearing=-2.120993564433206;
  const offset=(m:number)=>term(shore,m*Math.sin(bearing),m*Math.cos(bearing));
  const bank=offset(3.25), wet=offset(4.65), survey=[bank,wet].map(q=>{const p=lonLatToSource(q.lon,q.lat);return finalSurfaceAt(p.x,p.z);});
  assert.equal(survey[0].water.kind,"none");
  assert.equal(survey[1].water.kind,"lake");
  assert.ok(survey[0].surfaceHeight-survey[1].water.level>10);
  assert.equal(seededLakeDrinkingPoint("ADVISOR-0126-ALDERWICK/v4/MACRO/LAKE/2",bank,wet),null);
  assert.equal(seededLakeDrinkingPoint("unrecognized",bank,wet),null);
  const place=villages.find(v=>v.name==="Deep Sablewell")!;
  const p=resolvedHorsePaddocksFor(place).find(p=>p.id.endsWith("/PLOT/FIELD/0"))!;
  assert.ok(freshwaterAccessAt(sourceToLonLat(p.centre.x,p.centre.z)).distanceM>200);
  assert.equal(horseSiteAt(p,p.centre.x,p.centre.z).waterM,Infinity);
});

test("the existing pinned inland river gives only a reachable dry stance for the actual drainage", () => {
  // Same default-SEED middle station used by the existing dry-frontage river fixture.
  const river = drainageRecipes[0], i = Math.floor(river.points.length / 2), a = river.points[i - 1], b = river.points[i];
  const dx = wrapSourceX(b.x - a.x), dz = b.z - a.z, length = Math.hypot(dx, dz);
  const x = wrapSourceX(a.x + dx / 2), z = (a.z + b.z) / 2;
  const cross = (d: number) => sourceToLonLat(wrapSourceX(x - dz / length * d), z + dx / length * d);
  const bank = cross(river.width + .08), wet = cross(river.width - .015);
  const source = seededRiverDrinkingPoint(river.code, bank, wet);
  assert.ok(source);
  assert.equal(source.kind, "river");
  assert.equal(source.id, river.code);
  assert.ok(greatCircleDistance(bank, wet) < 1.6);
  assert.equal(seededRiverDrinkingPoint(river.code, cross(river.width + .05), wet), null, "steep stance");
  assert.equal(seededRiverDrinkingPoint(river.code, cross(river.width + .12), wet), null, "out of reach");
  assert.equal(seededRiverDrinkingPoint(river.code, wet, bank), null, "reversed samples");
  assert.equal(seededRiverDrinkingPoint("another-drainage", bank, wet), null);
  assert.equal(seededRiverDrinkingPoint(river.code, bank, cross(river.width + .10)), null, "dry probe");
  const origin = { ...cross(river.width + .24), elevation: source.approach.elevation };
  const routes = [{ source, path: [origin, source.approach] }];
  assert.equal(resolveLivestockWaterAccess("horse", origin, routes, () => false), null, "not a route authority");
  assert.equal(resolveLivestockWaterAccess("goat", origin, routes, () => true)?.kind, "river");
  assert.equal(resolveLivestockWaterAccess("sheep", origin, routes, () => true)?.kind, "river");
});

test("real river footprint veto distinguishes body widths without blocking the certified bank stance", () => {
  // Same published test witness: default SEED, first drainage, middle station.
  const river = drainageRecipes[0], i = Math.floor(river.points.length / 2), a = river.points[i-1], b = river.points[i];
  const dx = wrapSourceX(b.x-a.x), dz = b.z-a.z, length = Math.hypot(dx,dz);
  const x = wrapSourceX(a.x+dx/2), z = (a.z+b.z)/2;
  const point = (normal: number, along = 0) => sourceToLonLat(
    wrapSourceX(x-dz/length*normal+dx/length*along), z+dx/length*normal+dz/length*along);
  const stance = point(river.width+.08), inland = point(river.width+.24);
  assert.ok(livestockClearsCanonicalRiver(inland,stance,.8));
  assert.ok(livestockClearsCanonicalRiver(stance,inland,.8));
  assert.ok(!livestockClearsCanonicalRiver(inland,point(river.width-.015),.45), "endpoint crossing the bank");
  const p = point(river.width+.042,-.085), q = point(river.width+.042,.085);
  for (const candidate of [p,q]) {
    const w = lonLatToSource(candidate.lon,candidate.lat);
    assert.equal(finalSurfaceAt(w.x,w.z).water.kind,"none", "both witness centers are on dry land");
  }
  assert.ok(livestockClearsCanonicalRiver(p,q,.45));
  assert.ok(!livestockClearsCanonicalRiver(p,q,.8));
  assert.ok(!livestockClearsCanonicalRiver(q,p,.8));
  assert.ok(!livestockClearsCanonicalRiver(p,q,NaN));
  assert.ok(!livestockClearsCanonicalRiver(p,point(river.width+.042,5),.45));
  // Even erroneously optimistic controlled dry flags cannot override real river water.
  // These flags are deliberately supplied; the test does not grant public/farm access.
  const cell = { access: "public" as const, dry: true, clear: true, maxGrade: 0 };
  const lookup = livestockCorridorCertificate("fixture-owner",.27,{
    origin:stance,minX:-8,minZ:-8,width:16,depth:16,cells:Array(256).fill(cell),solids:[],
  })!;
  assert.ok(lookup(inland,stance,.8));
  assert.ok(lookup(p,q,.45));
  assert.ok(!lookup(p,q,.8), "river veto is wired to the shared corridor");
});

test("diagonal swept-cell test rejects touching corners, not the whole bounding box",()=>{
  const origin={lon:0,lat:0,elevation:0};
  const valid={access:"owned" as const,ownerId:"owner",dry:true,clear:true,maxGrade:0};
  const cells=Array.from({length:64},()=>valid as typeof valid | null);
  const frame: LivestockGroundSurvey={origin,minX:-4,minZ:-4,width:8,depth:8,cells,solids:[]};
  const a=term(origin,-2,2), b=term(origin,2,-2);
  // From (-2,-2) to (2,2) in south-increasing source coordinates.
  cells[2*8+5]=null; // x=[1,2], z=[-2,-1]: never swept
  const open=livestockCorridorCertificate("owner",.26,frame)!;
  assert.equal(open(a,b,.45),true);
  assert.equal(open(a,b,NaN),false);
  assert.equal(livestockCorridorCertificate("other",.26,frame)!(a,b,.45),false);
  cells[3*8+4]=null; // x=[0,1], z=[-1,0]: touches near the origin
  assert.equal(livestockCorridorCertificate("owner",.26,frame)!(a,b,.45),false);
});

test("only continuously covered top triangles authorize actual terrain grades",()=>{
  const origin={x:0,z:0}, u=sourceUnitsPerMetreAt(0);
  const tile={minX:-1,minZ:-1,size:2}, grid={minX:-1,minZ:-1,width:2,depth:2};
  const positions=new Float32Array([-2,2].flatMap(z=>[-2,2].flatMap(x=>[u.x*x,8+.4*x,u.z*z])).concat([0,0,0]));
  const grade=(tri:number[])=>emittedTerrainGradeCells(origin,grid,[{tile,terrain:{
    positions,indices:Uint32Array.from(tri),surfaceVertices:4,
  }}]);
  const full=grade([0,1,2,1,3,2])!;
  assert.ok(full.every(g=>g!==null && Math.abs(g-.4)<1e-5));
  assert.equal(grade([0,1,2])![3],null);
  assert.equal(grade([0,1,2,1,3,2,0,1,2])![0],null);
  assert.deepEqual(grade([0,1,2,1,3,2,4,1,2]),full); // skirt does not count
  assert.equal(grade([0,1,9]),null);
});

test("a swept corridor crossing a detail seam needs both ground halves and independent access",()=>{
  const origin={lon:0,lat:0,elevation:0}, u=sourceUnitsPerMetreAt(0);
  // The emitted tile uses a dyadic source size, exactly represented by its Float32 vertices.
  const size=2**Math.ceil(Math.log2(4*u.z));
  const leftEdge=.5*u.x;
  const tileAtX=(minX:number)=>({minX,minZ:-size/2,size});
  const tileMesh=(minX:number)=>({tile:tileAtX(minX),terrain:{
    positions:new Float32Array([-size/2,size/2].flatMap(z=>[-size/2,size/2].flatMap(x=>[x,8,z]))),
    indices:Uint32Array.from([0,1,2,1,3,2]),surfaceVertices:4,
  }});
  const left=tileMesh(leftEdge-size),right=tileMesh(leftEdge);
  const a=term(origin,-.5),b=term(origin,1.35);
  const clear={access:"public" as const,dry:true,clear:true,maxGrade:0};
  const cells:(typeof clear|null)[]=Array.from({length:8},()=>clear);
  const survey:LivestockGroundSurvey={origin,minX:-2,minZ:-1,width:4,depth:2,cells,solids:[]};
  const verified=(parts:Parameters<typeof withLivestockTerrainWitnesses>[1],snapshot=survey)=>
    livestockCorridorCertificate("fixture-owner",.26,withLivestockTerrainWitnesses(snapshot,parts))?.(a,b,.45) ?? false;
  assert.ok(verified([left,right]));
  assert.ok(verified([right,left]));
  const raised={...right,terrain:{...right.terrain,positions:right.terrain.positions.map((v,i)=>i%3===1?v+1:v)}};
  assert.equal(verified([left,raised]),false);
  assert.equal(verified([raised,left]),false);
  // Put exactly the same tile seam on the border between two grid cells.
  const edgeLeft=tileMesh(-size),edgeRight=tileMesh(0);
  const edgeRaised={...edgeRight,terrain:{...edgeRight.terrain,positions:raised.terrain.positions}};
  assert.ok(verified([edgeLeft,edgeRight]));
  assert.ok(verified([edgeRight,edgeLeft]));
  assert.equal(verified([edgeLeft,edgeRaised]),false);
  assert.equal(verified([edgeRaised,edgeLeft]),false);
  assert.equal(verified([left]),false);
  assert.equal(verified([right]),false);
  assert.equal(verified([left,right,left]),false);
  const overlapping=tileMesh(leftEdge-.2*u.x);
  assert.equal(verified([left,overlapping]),false);
  cells[2]=null; // lawful access removed on a cell split by the seam
  assert.equal(verified([left,right]),false);
});
