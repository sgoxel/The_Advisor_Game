import { occupiedWindowGeometry, occupiedWindowTileKey } from "../src/night-lighting.ts";
import { estimateGeometryBytes } from "../src/streaming.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  NIGHT_END_SECOND, NIGHT_START_SECOND, SECONDS_PER_DAY,
  isNightSecond, litBuildingCodes, litSetKey, mergeGlowGeometry, residentLightsBuilding,
  type LitBuilding, type LitResident,
} from "../src/night-lighting.ts";
import { daylightAt } from "../src/daylight.ts";
import { eveningLightWeight } from "../src/street-lighting.ts";
import { residentInsideRenderedService, residentOccupiesBuilding, LazySimulation, residentFoundationAt, beginResidentRouteProbes, endResidentRouteProbes } from "../src/simulation.ts";
import { tickAtLocalTime } from "../src/clock.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { buildTile } from "../src/geometry.ts";
import { villages } from "../src/geography.ts";
import { tileForPosition } from "../src/world.ts";
import { convertTileGeometryToEnu } from "../src/render-frame.ts";

const H = 3600;
const at = (hour: number) => Math.round(hour * H);
const localLightsVisible = (hour: number) => eveningLightWeight(daylightAt(at(hour)).daylight) > 1e-4;

test("canonical darkness is exactly 22:00-04:59 local and never earlier", () => {
  assert.equal(NIGHT_START_SECOND, at(22));
  assert.equal(NIGHT_END_SECOND, at(5));
  assert.equal(isNightSecond(at(21.99)), false, "21:59 is still cosmetic dusk");
  assert.equal(isNightSecond(at(22)), true, "22:00 begins authoritative darkness");
  assert.equal(isNightSecond(at(23.5)), true);
  assert.equal(isNightSecond(0), true);
  assert.equal(isNightSecond(at(4.99)), true, "04:59 is still night");
  assert.equal(isNightSecond(at(5)), false, "05:00 is dawn");
  assert.equal(isNightSecond(at(12)), false);
  assert.equal(isNightSecond(at(20.5)), false, "the old 20:30 night label is gone");
  // Wrap-safe: the same second on another day and negative ticks agree.
  assert.equal(isNightSecond(at(22) + SECONDS_PER_DAY), true);
  assert.equal(isNightSecond(at(22) - SECONDS_PER_DAY), true);
  assert.equal(isNightSecond(Number.NaN), false);
});

test("daylight reports the canonical night flag and an honest phase label", () => {
  assert.equal(daylightAt(at(21.99)).night, false);
  assert.equal(daylightAt(at(22)).night, true);
  assert.equal(daylightAt(at(4.99)).night, true);
  assert.equal(daylightAt(at(5)).night, false);
  // Phase may be artistically "dusk" before 22:00, but "night" only inside the window.
  assert.equal(daylightAt(at(20.5)).phase, "dusk");
  assert.equal(daylightAt(at(22)).phase, "night");
  assert.equal(daylightAt(at(12)).phase, "day");
  assert.equal(daylightAt(at(5.5)).phase, "dawn");
});

const home: LitBuilding = {
  code: "W/P/RESIDENCE/7", kind: "residence", x: 100, z: 50,
  widthM: 6, depthM: 8, yawRad: 0,
};
const neighbour: LitBuilding = { ...home, code: "W/P/RESIDENCE/8" };

const resident = (over: Partial<LitResident> = {}): LitResident => ({
  indoors: true, route: "P/RESIDENCE/7/ENTRANCE", homeBuilding: "P/RESIDENCE/7",
  homeEntrance: "P/RESIDENCE/7/ENTRANCE", workplace: "P/SERVICE/FARMSTEAD",
  x: 100, z: 50, ...over,
});

test("an empty house stays dark when local lighting is active", () => {
  for (const hour of [21 + 50 / 60, 22, 23, 0, 3, 4.99])
    assert.equal(litBuildingCodes([], [home], localLightsVisible(hour)).size, 0, `empty house lit at ${hour}`);
});

test("an occupied house lights at dusk and night while an empty neighbour stays dark", () => {
  const people = [resident()];
  for (const hour of [21 + 50 / 60, 22, 23, 0, 3, 4.99]) {
    const lit = litBuildingCodes(people, [home, neighbour], localLightsVisible(hour));
    assert.deepEqual([...lit], [home.code], `house light wrong at ${hour}:00`);
  }
  for (const hour of [9, 12, 16])
    assert.equal(litBuildingCodes(people, [home, neighbour], localLightsVisible(hour)).size, 0,
      `occupancy light leaked in full daylight at ${hour}`);
});

test("the absent owner, a doorstep resident and a blocked route do not light a house", () => {
  assert.equal(litBuildingCodes([resident({ indoors: false })], [home], localLightsVisible(23)).size, 0, "outdoors owner lit the house");
  assert.equal(litBuildingCodes([resident({ route: "P/RESIDENCE/8/ENTRANCE" })], [home], localLightsVisible(23)).size, 0, "wrong house lit");
  assert.equal(litBuildingCodes([resident({ route: "BLOCKED:P/RESIDENCE/7/ENTRANCE" })], [home], localLightsVisible(23)).size, 0, "blocked route lit");
  // An empty settlement with an unresolved resident list is dark, never glowing.
  assert.equal(litBuildingCodes([], [home, neighbour], localLightsVisible(23)).size, 0);
});

test("house lighting resolves its indoor owner even when the actor list is empty", () => {
  const ownedHome = { ...home, ownerId: "P/RESIDENT/7" };
  const resolve = (code: string) => code === ownedHome.ownerId ? resident() : undefined;
  assert.deepEqual([...litBuildingCodes([], [ownedHome, neighbour], localLightsVisible(23), resolve)], [home.code]);
  assert.equal(litBuildingCodes([], [ownedHome], localLightsVisible(12), resolve).size, 0);
  assert.equal(litBuildingCodes([resident()], [ownedHome], localLightsVisible(23),
    () => resident({ indoors: false })).size, 0, "a stale actor snapshot must not light an empty house");
});

test("an indoor service worker lights only the plot they actually occupy", () => {
  const metric = sourceUnitsPerMetreAt(80);
  const service: LitBuilding = {
    code: "W/P/PLOT/INN", kind: "service", service: "inn",
    x: 300, z: 80, widthM: 10, depthM: 9, yawRad: 0,
  };
  const worker = resident({
    homeBuilding: "P/RESIDENCE/3", route: "P/INN", workplace: "P/SERVICE/INN",
    x: 300, z: 80,
  });
  assert.ok(residentLightsBuilding(worker, service), "an inn worker inside the inn should light it");
  const elsewhere = resident({
    homeBuilding: "P/RESIDENCE/3", route: "P/INN", workplace: "P/SERVICE/INN",
    x: 300 + metric.x * 40, z: 80,
  });
  assert.equal(residentLightsBuilding(elsewhere, service), false, "a distant indoor worker lit the inn");
  assert.equal(litBuildingCodes([worker], [home, service], localLightsVisible(23)).size, 1);
});

test("the light rule matches Simulation's own occupancy verdicts", () => {
  const cases: { resident: LitResident; building: LitBuilding }[] = [
    { resident: resident(), building: home },
    { resident: resident({ indoors: false }), building: home },
    { resident: resident(), building: neighbour },
    {
      resident: resident({
        homeBuilding: "P/RESIDENCE/3", route: "P/INN", workplace: "P/SERVICE/INN", x: 300, z: 80,
      }),
      building: { code: "W/P/PLOT/INN", kind: "service", service: "inn", x: 300, z: 80, widthM: 10, depthM: 9, yawRad: 0 },
    },
    {
      resident: resident({
        homeBuilding: "P/RESIDENCE/3", route: "P/INN", workplace: "P/SERVICE/INN", x: 9000, z: 80,
      }),
      building: { code: "W/P/PLOT/INN", kind: "service", service: "inn", x: 300, z: 80, widthM: 10, depthM: 9, yawRad: 0 },
    },
  ];
  for (const { resident: person, building } of cases) {
    const simulationSays =
      residentOccupiesBuilding(person as never, building as never) &&
      (building.kind !== "service" || residentInsideRenderedService(person as never, building as never));
    assert.equal(residentLightsBuilding(person, building), simulationSays,
      `night lighting drifted from Simulation for ${building.code}`);
  }
});

test("the lit-set key is order independent so callers only rebuild on real change", () => {
  assert.equal(litSetKey([]), "");
  assert.equal(litSetKey(["b", "a"]), litSetKey(["a", "b"]));
  assert.notEqual(litSetKey(["a"]), litSetKey(["a", "b"]));
});

const quad = (offset: number) => ({
  positions: new Float32Array([offset, 0, 0, offset + 1, 0, 0, offset, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  colors: new Uint8Array([255, 186, 82, 255, 255, 186, 82, 255, 255, 186, 82, 255]),
  indices: new Uint32Array([0, 1, 2]),
});

test("merged glow concatenates only the lit buildings and offsets their indices", () => {
  assert.equal(mergeGlowGeometry([]), undefined);
  assert.equal(mergeGlowGeometry([{ ...quad(0), positions: new Float32Array(0), normals: new Float32Array(0), colors: new Uint8Array(0), indices: new Uint32Array(0) }]), undefined);
  const merged = mergeGlowGeometry([quad(0), quad(10)]);
  assert.ok(merged);
  assert.equal(merged.positions.length, 18);
  assert.equal(merged.colors.length, 24);
  assert.deepEqual([...merged.indices], [0, 1, 2, 3, 4, 5]);
  assert.equal(merged.positions[9], 10, "second quad keeps its own offsets");
});

test("close LOD emits per-building window glow and keeps only lamps in the shared layer", () => {
  const place = villages[0],
    close = buildTile(tileForPosition(place.x, place.z, 15)),
    far = buildTile(tileForPosition(place.x, place.z, 12)),
    buildings = close.nightGlowByBuilding ?? [];
  assert.ok(buildings.length > 0, "close LOD must expose per-building glow");
  for (const building of buildings) {
    assert.ok(building.code.length > 0);
    if (building.kind === "residence") assert.ok(building.ownerId?.includes("/RESIDENT/"));
    assert.ok(["residence", "service", "keep", "guard-post"].includes(building.kind), building.kind);
    assert.ok(building.widthM > 0 && building.depthM > 0);
    assert.ok(building.geometry.positions.length > 0, "empty glow entry shipped");
  }
  // Windows left the shared tile glow, which now only holds street lamps.
  const shared = close.nightGlow?.indices.length ?? 0,
    perBuilding = buildings.reduce((sum, building) => sum + building.geometry.indices.length, 0);
  assert.ok(perBuilding > shared, "window glow still dominates the ungated layer");
  assert.equal(far.nightGlowByBuilding, undefined, "coarse LOD must not ship close-only glow");
});

test("window glow uses the same worker coordinates as facade geometry", () => {
  const place = villages[0], tile = tileForPosition(place.x, place.z, 15);
  const glass = quad(1), glow = quad(1), interiorGeometry = quad(1);
  const data = {
    terrain: quad(0),
    closeDetail: glass,
    nightGlowByBuilding: [{ code: home.code, kind: home.kind, x: home.x, z: home.z,
      widthM: 6, depthM: 8, yawRad: 0, geometry: glow, interiorGeometry }],
  } as ReturnType<typeof buildTile>;
  assert.equal(estimateGeometryBytes(data), 4 * (glow.positions.byteLength + glow.normals.byteLength + glow.colors.byteLength + glow.indices.byteLength));
  convertTileGeometryToEnu(tile, data);
  assert.notDeepEqual(glass.positions, quad(1).positions);
  assert.deepEqual(glow.positions, glass.positions);
  assert.deepEqual(glow.normals, glass.normals);
  assert.deepEqual(interiorGeometry.positions, glass.positions);
  assert.deepEqual(interiorGeometry.normals, glass.normals);
});

test("night window mode distinguishes active interior, fallback and unoccupied houses",()=>{
  const a={code:"a",geometry:quad(0),interiorGeometry:quad(7)};
  const b={code:"b",geometry:quad(8),interiorGeometry:quad(9)};
  const active=new Set(["a","b"]);
  assert.equal(occupiedWindowGeometry(a,active),a.geometry);
  assert.equal(occupiedWindowGeometry(a,active,"a"),a.interiorGeometry);
  assert.equal(occupiedWindowGeometry(b,active,"a"),b.geometry);
  assert.equal(occupiedWindowGeometry(a,new Set(["b"]),"a"),undefined);
  assert.equal(occupiedWindowGeometry(a,active,"b"),a.geometry);
  const uncut={...a,interiorGeometry:undefined};
  assert.equal(occupiedWindowGeometry(uncut,active,"a"),uncut.geometry);
});

test("stable occupancy invalidates only the tile whose house gains or loses a built interior",()=>{
  const a={code:"a",interiorGeometry:quad(7)},b={code:"b",interiorGeometry:quad(10)};
  const lit=new Set(["a","b"]);
  const aBefore=occupiedWindowTileKey([a],lit),bBefore=occupiedWindowTileKey([b],lit);
  assert.notEqual(occupiedWindowTileKey([a],lit,"a"),aBefore);
  assert.equal(occupiedWindowTileKey([b],lit,"a"),bBefore);
  assert.equal(occupiedWindowTileKey([a],lit),aBefore);
});

test("WP-S010-005-068 exact Edaston owner home-light parity at real daily boundaries and home workshop", () => {
  const place=villages[0];
  assert.equal(place.name,"Alderwick");
  assert.equal(residentFoundationAt(place,1).name,"Edaston Moss");
  // Day 1 canonical daily plan: merchant #1 returns from inn at 80698;
  // night watch #7, service blacksmith #2, home artisan #17.
  const cases=[
    {index:1,second:2*H,skip:false,label:"sleep at own home"},
    {index:1,second:26614-1,skip:false,label:"one tick before work departure"},
    {index:1,second:26614,skip:true,label:"exact outdoor work boundary"},
    {index:2,second:12*H,skip:true,label:"indoors in nonhome service"},
    {index:17,second:10*H,skip:false,label:"possible own home workshop"},
    {index:1,second:21*H+50*60,skip:true,label:"twilight inn social activity"},
    {index:7,second:23*H,skip:true,label:"night watch away from home"},
    {index:1,second:80698-1,skip:true,label:"before homeward commute"},
    {index:1,second:80698,skip:false,label:"homeward commute may arrive indoors"},
    {index:1,second:83260,skip:false,label:"planned sleep still requires actual arrival"},
  ];
  const sim=new LazySimulation();
  const project=sim.projectedResidentByCode.bind(sim);
  let delegated=0, negatives=0, positives=0, blocked=0;
  sim.projectedResidentByCode=(code,tick)=>{delegated++;return project(code,tick);};
  for(const c of cases){
    const tick=tickAtLocalTime(1,c.second,place.canonicalPosition.lon);
    sim.tick=tick;
    const f=residentFoundationAt(place,c.index),building:LitBuilding={
      code:`WORLD/PLOT/${f.homeBuilding}`,ownerId:f.code,kind:"residence",x:place.x,z:place.z
    };
    const probes=beginResidentRouteProbes();
    let optimized;
    delegated=0;
    try{optimized=sim.projectedResidentForHomeLight(f.code,tick);}finally{endResidentRouteProbes();}
    const full=project(f.code,tick);
    assert.ok(full,c.label);
    const expected=residentLightsBuilding(full,building);
    // Compare original exact window decision independently of full geometry
    // lookup. Daytime visibility remains controlled by litBuildingCodes.
    assert.equal(optimized?residentLightsBuilding(optimized,building):false,expected,c.label);
    if(c.skip){
      assert.equal(delegated,0,c.label+" must not invoke full projection");
      assert.equal(optimized,undefined,c.label);
      assert.equal(probes.streetPathSearches,0,c.label);
      assert.equal(probes.segmentRequests,0,c.label);
      negatives++;
    }else{
      assert.equal(delegated,1,c.label+" must preserve full projection");
      assert.deepEqual(optimized,full,c.label+" exact authority");
    }
    if(expected)positives++;
    if(c.index===2){
      // The old blocked witness was the blacksmith's absent home door. Its
      // repair restores the lawful service occupancy, not an own-home light.
      assert.equal(full.grounded,true);assert.equal(full.indoors,true);
      assert.equal(full.route,`${place.code}/SERVICE/BLACKSMITH`);
      assert.equal(expected,false);
    }
    if(full.route.startsWith("BLOCKED:"))blocked++;
    const hour=c.second/H;
    assert.deepEqual(litBuildingCodes([], [building], localLightsVisible(hour),()=>optimized),
      litBuildingCodes([], [building], localLightsVisible(hour),()=>full),c.label+" actual light gate");
    assert.equal(litBuildingCodes([], [building], false,()=>optimized).size,0,c.label+" hidden remains dark");
  }
  assert.equal(negatives,5);
  assert.ok(positives>0,"must preserve an actual occupied home");
  assert.equal(blocked,0,"the repaired Alderwick daily fixtures now have lawful native routes");
  // The actual unresolved Kerran /4 blocked/dark projection is checked in
  // fps-resident-focus-1410.test.ts, reusing that existing SEED worker.
  console.log("native 1392 parity:",{cases:cases.length,negatives,positives,blocked});
});

test("WP-S010-005-068 actual-override, historical and unknown cases delegate unchanged",()=>{
  const place=villages[0],f=residentFoundationAt(place,1),tick=tickAtLocalTime(1,12*H,place.canonicalPosition.lon);
  const sim=new LazySimulation();sim.tick=tick;
  const original=sim.projectedResidentByCode(f.code,tick);assert.ok(original);
  assert.equal(sim.projectedResidentForHomeLight(f.code,tick),undefined,"ordinary native negative");
  // Test the override dispatch boundary, not fabricated native travel:
  // replace only the full projection method with its observed native result and
  // inject an event-presence/route-presence marker; do not create a false light.
  let calls: {code:string;tick:number|undefined}[]=[];
  sim.projectedResidentByCode=(code,atTick)=>{calls.push({code,tick:atTick});return original;};
  const privateState=sim as unknown as {
    focusedRoutineWalks:Map<string,unknown>;siteVisitJournal?:{eventFor:(code:string)=>unknown}
  };
  const savedWalks=privateState.focusedRoutineWalks,savedJournal=privateState.siteVisitJournal;
  try{
    privateState.focusedRoutineWalks=new Map([[f.code,{}]]);
    assert.equal(sim.projectedResidentForHomeLight(f.code,tick),original);
    privateState.focusedRoutineWalks=savedWalks;
    privateState.siteVisitJournal={eventFor:code=>code===f.code?{}:undefined};
    assert.equal(sim.projectedResidentForHomeLight(f.code,tick),original);
    privateState.siteVisitJournal=savedJournal;
    assert.equal(sim.projectedResidentForHomeLight(f.code,tick-1),original);
    assert.equal(sim.projectedResidentForHomeLight("unknown-resident",tick),original);
  }finally{
    privateState.focusedRoutineWalks=savedWalks;privateState.siteVisitJournal=savedJournal;
  }
  assert.deepEqual(calls,[{code:f.code,tick},{code:f.code,tick},{code:f.code,tick:tick-1},{code:"unknown-resident",tick}]);
});