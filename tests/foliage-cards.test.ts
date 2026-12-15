import test from "node:test";
import assert from "node:assert/strict";
import {FOLIAGE_ALPHA_CUTOFF, FOLIAGE_ATLAS_WIDTH, FOLIAGE_CARD_ANGLES, FOLIAGE_MASK_SIZE, FOLIAGE_SOLID_UV,
  foliageCardUV, foliageMaskAlpha, foliagePilotTree,makeFoliageMask} from "../src/foliage-cards.ts";
import {nearSkyCelestial} from "../src/near-sky-celestial.ts";

test("diagnostic accepts only an existing-seed tree namespace and fixed X+ axes",()=>{
  const seed="ADVISOR-0126-KERRAN",code=`${seed}/FOREST/TREE/-124/735`;
  assert.equal(foliagePilotTree(code,seed),code);
  for(const value of [null,"", "1", "abc", `${seed}/FOREST/TREE/1/2/more`, `${seed}/forest/tree/0/4`,
    "ADVISOR-0126-ALDERWICK/FOREST/TREE/-124/735"]) assert.equal(foliagePilotTree(value,seed),undefined);
  assert.deepEqual(FOLIAGE_CARD_ANGLES.map(rad=>rad*180/Math.PI),[0,45,90,135]);
});

test("leaf texture and sampling are deterministic; reserved opaque sample never masks stock meshes",()=>{
  const size=FOLIAGE_MASK_SIZE,mask=makeFoliageMask();
  assert.deepEqual(mask,makeFoliageMask());
  assert.equal(mask.length,FOLIAGE_ATLAS_WIDTH*size*4);
  assert.equal(foliageMaskAlpha(mask,...FOLIAGE_SOLID_UV),1);
  for(const [s,t] of [[0,0],[0,.5],[0,1],[1,0],[1,.5],[1,1],[.5,0],[.5,1]])
    assert.ok(foliageMaskAlpha(mask,...foliageCardUV(s,t))<FOLIAGE_ALPHA_CUTOFF);
  let covered=0, holes=0, leaf=0;
  for(let i=0;i<size;i++)for(let j=0;j<size;j++){
    const alpha=foliageMaskAlpha(mask,...foliageCardUV((i+.5)/size,(j+.5)/size));
    if(alpha>=FOLIAGE_ALPHA_CUTOFF)covered++;
    if(i>=32&&i<96&&j>=32&&j<96){
      if(alpha<.1)holes++;
      if(alpha>.9)leaf++;
    }
  }
  assert.ok(covered/size**2>.36&&covered/size**2<.46, `coverage ${covered}/${size**2}`);
  assert.ok(holes>600&&leaf>2400,`core strong holes/leafs ${holes}/${leaf}`);
});

test("four crossed cards transmit a direct ray beside an intercepted ray at both sun poses and one moon pose",()=>{
  const alpha=makeFoliageMask(), z = 14.5, radius=4.1; // representative physical radius and tree height
  // Brute-force a small ground patch. Compare against the same cards with a
  // fully opaque alpha, so only real gaps count, not points outside all quads.
  function rays(hour:number){
    const p=nearSkyCelestial(hour*3600,.63);
    const yaw=p.yawDeg*Math.PI/180, elev=(90-p.pitchDeg)*Math.PI/180;
    const light=[Math.sin(yaw)*Math.cos(elev),Math.sin(elev),Math.cos(yaw)*Math.cos(elev)];
    const shadowOffset=[-light[0]/light[1]*z*.65,-light[2]/light[1]*z*.65];
    const result=new Map<string,string>();
    for(let gx=-25;gx<=25;gx++)for(let gz=-25;gz<=25;gz++){
      const x=shadowOffset[0]+gx*.25,w=shadowOffset[1]+gz*.25;
      let intercepts=false,solid=false;
      for(const [index,angle] of FOLIAGE_CARD_ANGLES.entries()){
        const dX=Math.cos(angle+.2),dZ=Math.sin(angle+.2),dot=(-dZ*light[0]+dX*light[2]);
        if(Math.abs(dot)<1e-8)continue;
        const distance=-(-dZ*x+dX*w)/dot;
        if(distance<0)continue;
        const u=.5+((x+distance*light[0])*dX+(w+distance*light[2])*dZ)/(2*radius);
        const v=(distance*light[1]/z-.4)/.53;
        if(u<0||u>1||v<0||v>1)continue;
        intercepts=true;
        if(foliageMaskAlpha(alpha,...foliageCardUV(index%2?1-u:u,v))>=FOLIAGE_ALPHA_CUTOFF)solid=true;
      }
      if(intercepts)result.set(`${gx}/${gz}`,solid?"intercepted":"transmitted");
    }
    const gaps=[...result].filter(([,value])=>value==="transmitted");
    assert.ok(gaps.length>25);
    assert.ok(gaps.some(([key])=> {
      const [x,z]=key.split("/").map(Number);
      return [[0,1],[1,0],[-1,0],[0,-1]].some(([dx,dz])=>result.get(`${x+dx}/${z+dz}`)==="intercepted");
    }),"adjacent intercepted and genuinely transmitted ray within 25cm");
    return {pose:p.kind,shadowOffset,gaps:gaps.length};
  }
  const am=rays(9),pm=rays(15),night=rays(24);
  assert.equal(am.pose,"sun");
  assert.equal(pm.pose,"sun");
  assert.equal(night.pose,"moon");
  assert.ok(Math.hypot(am.shadowOffset[0]-pm.shadowOffset[0],am.shadowOffset[1]-pm.shadowOffset[1])>4);
  const neither=nearSkyCelestial(20*3600,.63);
  assert.equal(neither.kind,"none");
  assert.equal(neither.strength,0);
});

test("actual Kerran native crown is replaced once, with zero new draws and exact neighboring buffers",async()=>{
  const {readFile}=await import("node:fs/promises");
  const witness=JSON.parse(await readFile(new URL("./fixtures/foliage/kerran-witness.json",import.meta.url),"utf8"));
  const {tree,near,detail}=witness, seed=tree.code.split("/")[0];
  globalThis.__ADVISOR_SEED__=seed;
  const {applyFoliagePilot,foliagePilotTarget}=await import("../src/foliage-pilot-presentation.ts");
  const {buildVegetationGeometry}=await import("../src/vegetation-render.ts");
  const {forestCoverForTile}=await import("../src/forest-cover.ts");
  const {convertTileGeometryToEnu}=await import("../src/render-frame.ts");
  const {tileForPosition}=await import("../src/world.ts");
  const tile=foliagePilotTarget(tree.code);
  assert.deepEqual(tile,detail);
  const stock=buildVegetationGeometry(tile);
  convertTileGeometryToEnu(tile,{nature:stock.geometry});
  const result=applyFoliagePilot(tile,stock.geometry,tree.code);
  assert.deepEqual(result.tree,tree);
  const before=stock.geometry, after=result.geometry;
  assert.equal(stock.telemetry.drawCalls,1);
  assert.equal(before.indices.length/3-after.indices.length/3,11);
  assert.equal(before.uvs,undefined);
  const first=after.uvs.findIndex((u,i)=>i%2===0&&u<.5)/2;
  assert.ok(first>=30);
  const cards=Array.from({length:after.indices.length},(_,i)=>after.uvs[i*2]<.5).filter(Boolean);
  assert.equal(cards.length,24);
  const same=(p,q,stride)=>{
    assert.deepEqual(p.subarray(0,first*stride),q.subarray(0,first*stride));
    assert.deepEqual(p.subarray((first+57)*stride),q.subarray((first+24)*stride));
  };
  same(before.positions,after.positions,3);
  same(before.colors,after.colors,4);
  same(before.normals,after.normals,3);
  assert.ok(forestCoverForTile(tile).patches.some(q=>q.code===near[0].code),"unmodified sibling crown shares the same draw");
  const coarser=tileForPosition(tree.x,tree.z,tile.level-1);
  const coarse=buildVegetationGeometry(coarser);
  assert.equal(applyFoliagePilot(coarser,coarse.geometry,tree.code),undefined);
  const corrupted={...before,positions:before.positions.slice()};
  corrupted.positions[first*3]+=1; // Position witness refuses unrelated/corrupt crown range.
  assert.equal(applyFoliagePilot(tile,corrupted,tree.code),undefined);
});
