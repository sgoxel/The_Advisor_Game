import assert from "node:assert/strict";
import test from "node:test";

Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
const { villages }=await import("../src/geography.ts"),
  { featuresFor,tileForPosition,finalSurfaceAt }=await import("../src/world.ts"),
  { buildPropForTest, buildTile }=await import("../src/geometry.ts"),
  { sourceUnitsPerMetreAt, metresToSource }=await import("../src/physical-scale.ts"),
  { serviceEntranceOnFacade }=await import("../src/settlement-service-entrance.ts");

function exactFeatures(x: number,z: number,filter: (f: ReturnType<typeof featuresFor>[number])=>boolean) {
  const out = new Map<string, ReturnType<typeof featuresFor>[number]>();
  for(const dx of [-8,0,8])for(const dz of [-8,0,8]){
    for(const f of featuresFor(tileForPosition(x+dx,z+dz,15)))if(filter(f))out.set(f.code,f);
  }
  return [...out.values()];
}
function paintedGeometry(g: ReturnType<typeof buildPropForTest>["detail"],rgb: [number,number,number]) {
  const vertices: [number,number,number][] = [];
  for(let i=0;i<g.positions.length/3;i++){
    if(g.colors[i*4]===rgb[0]&&g.colors[i*4+1]===rgb[1]&&g.colors[i*4+2]===rgb[2])
      vertices.push([g.positions[i*3],g.positions[i*3+1],g.positions[i*3+2]]);
  }
  return vertices;
}

test("Kerran Alderwick inn and forge draw one closed door where their real gravel connector reaches the wall",()=>{
  assert.equal(villages[0].name,"Alderwick");
  const fixtures = [
    [-30825.313776469873,14947.398455454206,"INN","The Prancing Kettle",-Math.PI/2],
    [-30821.82810162534,14958.884912676287,"BLACKSMITH","Stoneford Forge",0],
  ] as const;
  for(const [x,z,id,name,wallYaw] of fixtures){
    const [building]=exactFeatures(x,z,f=>f.kind==="service"&&f.code.endsWith(`/PLOT/${id}`));
    const [path]=exactFeatures(x,z,f=>f.kind==="path"&&f.code.endsWith(`/PLOT/${id}`));
    assert.equal(building.name,name);
    assert.ok(path?.serviceEntrancePath,`${name} missing approach`);
    const e=building.serviceEntrance!;
    assert.ok(e,`${name} missing physical facade locator`);
    assert.equal(e.wallYaw,wallYaw);
    const width=building.widthM!,depth=building.depthM!,yaw=building.yawRad!,c=Math.cos(yaw),s=Math.sin(yaw),
      widthZ=wallYaw===0?depth:width, facade=wallYaw===0?e.z:-e.x;
    assert.ok(Math.abs(facade-widthZ/2)<1e-6,"door is on the real wall, never a floating street target");
    const surface=finalSurfaceAt(building.entranceX!,building.entranceZ!);
    assert.equal(surface.water.kind,"none");
    for(const size of [2,8,16]){
      const rendered=buildPropForTest(building,size),doorMesh=paintedGeometry(rendered.detail,[81,53,36]);
      assert.equal(doorMesh.length,30,`${name}: exactly one closed leaf at size ${size}`);
      const dir={x:Math.sin(yaw+wallYaw),z:Math.cos(yaw+wallYaw)}, normalYaw=yaw+wallYaw, angle=Math.cos(normalYaw),delta=Math.sin(normalYaw);
      const dx=e.x*c+e.z*s,dz=-e.x*s+e.z*c;
      assert.ok(doorMesh.every(([u,v,w])=>Math.abs((u-dx)*angle-(w-dz)*delta)<e.width/2+.00001&&
        (u-dx)*dir.x+(w-dz)*dir.z>.02&&v>-.03),"closed leaf is fully aligned to the opaque facade");
      const paving=paintedGeometry(buildPropForTest(path,size).structures,[137,116,79]);
      const mc=sourceUnitsPerMetreAt(path.z), bearing=path.yawRad!,
        ex=(building.entranceX!-path.x)/mc.x,ez=(building.entranceZ!-path.z)/mc.z;
      const authoredEnd=Math.min(...paving.map(([u,,w])=>u*dir.x+w*dir.z)),expectedEnd=ex*dir.x+ez*dir.z;
      // The path cap crosses the approach midpoint, not a wall-parallel
      // edge: compare along the actual road/door axis at eye-level LODs.
      const project=(u: number,w:number)=>u*Math.sin(bearing)+w*Math.cos(bearing);
      const expected=project(ex,ez);
      assert.ok(Math.abs(Math.min(...paving.map(([u,,w])=>project(u,w)))-expected)<.015,
        `${name} path misses its portal at size ${size}`);
      assert.ok(authoredEnd>expectedEnd-.6,"the approach cannot penetrate the shell beyond its half-width");
    }
    console.log(name,`building ${building.x},${building.z}; door ${building.entranceX},${building.entranceZ}; width ${e.width}m`);
  }
  const nearby=exactFeatures(fixtures[0][0],fixtures[0][1], f=>f.kind==="residence").find(f=>f.widthM&&f.depthM);
  assert.ok(nearby,"neighboring residential control");
  const rz=sourceUnitsPerMetreAt(nearby.z),yaw=nearby.yawRad!,
    nx=(nearby.entranceX!-nearby.x)/rz.x,nz=(nearby.entranceZ!-nearby.z)/rz.z;
  assert.ok(Math.hypot(nx-Math.sin(yaw)*nearby.depthM!/2,nz-Math.cos(yaw)*nearby.depthM!/2)<.001,
    "service entrance work preserves residential owner coordinates");
  console.log("Adjacent residential control", nearby.name, nearby.x, nearby.z, nearby.entranceX, nearby.entranceZ);
  const homeTile=tileForPosition(nearby.x,nearby.z),g=buildTile(homeTile);
  assert.ok(g.inspectionGroundOverlays?.some(([a,b])=>b-a===6&&
    Array.from(g.structures.indices.slice(a,b)).every(i=>g.structures.colors[i*4]===163&&g.structures.colors[i*4+1]===145)),
    "native emitted threshold is explicitly tagged as ground skin, not a new obstacle");
});

test("the service entrance follows the outer attached wing rather than a hidden wall",()=>{
  const origin={x:-130,z:30},metric=sourceUnitsPerMetreAt(origin.z),
    plot={width:metresToSource(12),depth:metresToSource(10),widthM:12,depthM:10,yawRad:0};
  const side={x:origin.x+18*metric.x,z:origin.z-7*metric.z},
    front={x:origin.x,z:origin.z+18*metric.z};
  const guard=serviceEntranceOnFacade(origin,plot,side,"guard-office").entrance;
  const headman=serviceEntranceOnFacade(origin,plot,side,"headman").entrance;
  assert.ok(Math.abs(guard.x-12*.51)<1e-9);
  assert.ok(Math.abs(headman.x-12*.61)<1e-9);
  assert.equal(guard.wallYaw,Math.PI/2);
  assert.equal(headman.wallYaw,Math.PI/2);
  assert.equal(serviceEntranceOnFacade(origin,plot,front,"headman").entrance.z,5);
});
