import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry} from "../src/geometry-core.ts";

test("Millwell's emitted recessed leaf is a real stock FPS obstacle, not the structural jamb",async t=>{
  Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"), fetchBefore=globalThis.fetch;
  let packet: {data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:typeof packet){packet=p;}}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);
  };
  t.after(()=>{
    globalThis.fetch=fetchBefore;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {WORLD_SEED,featuresFor}=await import("../src/world.ts");
  const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
  const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
  const {inspectionCollision}=await import("../src/inspection-contact.ts");
  const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
  const {placeResidenceEntry}=await import("../src/residence-entry-placement.ts");
  const {buildResidenceEntryPlan}=await import("../src/residence-entry-plan.ts");
  const {buildResidenceEntryFloor}=await import("../src/residence-entry-floor.ts");
  const {chooseResidenceSupport}=await import("../src/residence-support-owner.ts");
  const {inspectionTile}=await import("../src/inspection-view.ts");
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const {LocalRenderFrame}=await import("../src/render-frame.ts");
  const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await import("../src/planet.ts");
  assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
  const x=-30818.430299504722,z=14953.6824095376,tile=inspectionTile(x,z);
  assert.ok(tile);
  const house=featuresFor(tile).find(f=>f.kind==="residence"&&Math.abs(f.x-x)<1e-6&&Math.abs(f.z-z)<1e-6);
  assert.equal(house?.name,"Millwell House");
  await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
  const {data,natural,error}=packet??{};
  assert.ok(data&&natural,error);
  const src=data.residenceInteriorSources?.find(s=>s.interiorId===house?.code);
  assert.ok(src);
  const plan=buildResidenceEntryPlan(WORLD_SEED,src);
  assert.ok(plan);
  const placement=placeResidenceEntry(WORLD_SEED,src,plan,src.centreY);
  assert.ok(placement);
  const receipt=captureInspectionTileSource(natural.surfaceVertices,data);
  assert.ok(receipt);
  const [ground,top,layers,scale]=receipt.layerArgs;
  assert.ok(layers.length>=2&&layers[1].indices.length);
  const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
  const at=(across:number,inward:number)=>{
    const p=placement.toWorld(across,inward);
    const r=frame.sourceToRender(p.x,p.z,p.y);
    return {x:r.x*SCALE,z:r.z*SCALE,y:r.y*SCALE};
  };
  const a=at(0,-.85), approach=at(0,-1.15), b=at(0,.85);
  const make=(selected:typeof layers)=>{
    const index=buildInspectionNativeIndex(ground,top,selected,scale);
    assert.ok(index);
    return inspectionCollision({supports:index.support,solids:index.obstacles});
  };
  const all=make(layers);
  const supported=all.ground(a.x,a.z,INSPECTION_BODY.radiusM);
  assert.ok(supported?.walkable,"the actual worker gives support just outside the doorway");
  assert.ok(Math.abs(supported.heightM-src.centreY)<.10,"record stock approach delta; do not flatten it");
  const atHeight=(p:typeof a)=>({...p,y:supported.heightM});
  assert.equal(all.clear(atHeight(approach),atHeight(a),INSPECTION_BODY),true,"unobstructed approach");
  assert.equal(all.clear(atHeight(a),atHeight(b),INSPECTION_BODY),false,"closed stock path");
  assert.equal(make([layers[1]]).clear(atHeight(a),atHeight(b),INSPECTION_BODY),false,"stock detail layer contains a closed blocker");
  const range=src.closedLeafDetailRange;
  assert.ok(range,"worker reports the exact emitted leaf");
  const [start,end]=range;
  assert.ok(Number.isInteger(start) && start>=0 && end<=layers[1].indices.length && start%3===0,
    `range [${start},${end}) in ${layers[1].indices.length} emitted detail indices`);
  assert.ok(layers[1].indices.length>end-start,"tile has additional detail geometry");
  assert.equal(end-start,30,"boxYaw emits four sides and a top; range must omit adjacent trim");
  assert.strictEqual(data.detail.indices,layers[1].indices);
  const original=layers[1].indices;
  const leaf=original.slice(start,end);
  assert.deepEqual(layers[1].residenceLeaves?.find(q=>q[2]===src.interiorId),[start,end,src.interiorId]);
  assert.equal(make([{...layers[1],indices:leaf,residenceLeaves:undefined}]).clear(atHeight(a),atHeight(b),INSPECTION_BODY),false);
  const preserved=original.slice();
  // Degenerate those triangles in the diagnostic copy so other range offsets stay unchanged.
  for(let i=start;i<end;i+=3)preserved.fill(preserved[i],i+1,i+3);
  // Diagnostic only: a temporary index copy; gameplay continues using the sealed stock leaf.
  const withoutLeaf=make(layers.map((layer,i)=>i!==1?layer:{...layer,indices:preserved}));
  assert.equal(withoutLeaf.clear(atHeight(a),atHeight(b),INSPECTION_BODY),true,
    "only the exact emitted leaf range blocks the centered sweep");
  assert.equal(withoutLeaf.clear(atHeight(at(1.1,-.85)),atHeight(at(1.1,.85)),INSPECTION_BODY),false,
    "the adjoining wall still blocks the side sweep");
  const marked=buildInspectionNativeIndex(ground,top,layers,scale);
  assert.ok(marked);
  // Exercise the actual native-world projection and collision provider. The
  // loaded Millwell worker owns the leaf. Eight empty neighbouring indexes
  // isolate this sweep from unrelated city features.
  const {createInspectionNativeWorld}=await import("../src/inspection-native-world.ts");
  const ring=[tile,...Array.from({length:8},(_,i)=>({...tile,key:"fixture-empty-"+i}))];
  const empty={...marked,hasTreads:false,hasDecks:false,obstacles:()=>[]};
  const native=(owner:string|undefined,key=tile.key)=>createInspectionNativeWorld({
    frame,index:t=>t.key===tile.key?marked:empty,tileAtSource:()=>tile,neighbourhood:()=>ring,
    isDryWalkable:()=>true,openResidenceLeaf:(t,id)=>t.key===key&&id===owner,
  });
  assert.equal(native(undefined).clear(atHeight(a),atHeight(b),INSPECTION_BODY),false);
  assert.equal(native(src.interiorId,"wrong-tile").clear(atHeight(a),atHeight(b),INSPECTION_BODY),false);
  assert.equal(native("wrong-owner").clear(atHeight(a),atHeight(b),INSPECTION_BODY),false);
  assert.equal(native(src.interiorId).clear(atHeight(a),atHeight(b),INSPECTION_BODY),true);
  assert.equal(native(src.interiorId).clear(atHeight(at(1.1,-.85)),atHeight(at(1.1,.85)),INSPECTION_BODY),false);
  // WP-S010-005-040: exercise the actual emitted leaf, its rigid pose and
  // the live native-world collision replacement together. No synthetic door.
  const {retainResidenceLeaf,prepareExteriorLeaf}=await import("../src/residence-detail-leaf.ts");
  const {startRoomHinge,advanceRoomHinge}=await import("../src/residence-door-hinge.ts");
  const retained=retainResidenceLeaf(data.detail,range);
  assert.ok(retained);
  assert.equal(retained.indices.length,leaf.length);
  for(let i=0;i<leaf.length;i++){
    const vi=retained.indices[i],original=leaf[i];
    assert.deepEqual(retained.positions.slice(vi*3,vi*3+3),data.detail.positions.slice(original*3,original*3+3));
    assert.deepEqual(retained.colors.slice(vi*4,vi*4+4),data.detail.colors.slice(original*4,original*4+4));
  }
  assert.equal(retainResidenceLeaf(data.detail,[start+1,end]),undefined);
  const pivotWorld=placement.toWorld(-placement.closedLeaf.widthM/2,.34,0);
  const pivot=frame.sourceToRender(pivotWorld.x,pivotWorld.z,pivotWorld.y);
  const pose=prepareExteriorLeaf(retained,pivot,frame.patchTransform(tile));
  let hinge=startRoomHinge(-.85,.34),ownerCurrent=true;
  const installed=createInspectionNativeWorld({
    frame,index:t=>t.key===tile.key?marked:empty,tileAtSource:()=>tile,neighbourhood:()=>ring,
    isDryWalkable:()=>true,
    openResidenceLeaf:(t,id)=>ownerCurrent&&t.key===tile.key&&id===src.interiorId,
    activeResidenceLeaf:bounds=>ownerCurrent?pose.solidsAt(hinge.angle,bounds):[],
  });
  const near=atHeight(at(0,-.85)),inside=atHeight(at(0,1.5));
  assert.equal(installed.clear(near,inside,INSPECTION_BODY),false,"angle 0 is still the real closed leaf");
  const player={across:placement.closedLeaf.widthM*.5,depth:-1.19,dx:0,dz:0,radius:INSPECTION_BODY.radiusM*Math.SQRT2};
  for(let i=0;i<9;i++)hinge=advanceRoomHinge(hinge,1/60,player,placement.closedLeaf.widthM);
  assert.ok(Math.abs(hinge.angle-43)<1e-8);
  assert.equal(installed.clear(near,inside,INSPECTION_BODY),false,"mid-swing still blocks centered sweep");
  for(let i=0;i<9;i++)hinge=advanceRoomHinge(hinge,1/60,player,placement.closedLeaf.widthM);
  assert.ok(Math.abs(hinge.angle-86)<1e-8);
  assert.equal(installed.clear(near,inside,INSPECTION_BODY),true,"86 degrees permits ordinary inbound crossing");
  assert.equal(installed.clear(inside,near,INSPECTION_BODY),true,"86 degrees permits return");
  // The rotated panel occupies the hinge-side lane beyond the jamb (not just
  // the doorway); a thin body cannot ghost through the visible open door.
  assert.equal(installed.clear(atHeight(at(-1,.95)),atHeight(at(-.30,.95)),{...INSPECTION_BODY,radiusM:.035}),false);
  assert.equal(installed.clear(atHeight(at(1.1,-.85)),atHeight(at(1.1,.85)),INSPECTION_BODY),false,"adjoining wall remains solid");
  ownerCurrent=false;
  assert.equal(installed.clear(near,inside,INSPECTION_BODY),false,"withdrawn owner restores original native leaf");

  const filtering=(owner:string)=>inspectionCollision({supports:marked.support,solids:q=>
    marked.obstacles(q)?.filter(s=>s.residenceLeafId!==owner)});
  assert.equal(filtering("other-residence").clear(atHeight(a),atHeight(b),INSPECTION_BODY),false);
  assert.equal(filtering(src.interiorId).clear(atHeight(a),atHeight(b),INSPECTION_BODY),true);
  assert.equal(filtering(src.interiorId).clear(atHeight(at(1.1,-.85)),atHeight(at(1.1,.85)),INSPECTION_BODY),false);
  // This is stock ground underneath the threshold, not a furnished interior floor
  // and not a permission check. Sample each footprint independently at its real height.
  const crossing = [-.85,-.45,-.20,0,.20,.45,.85,1.20].map(inwardM=>{
    const point=at(0,inwardM);
    const floor=all.ground(point.x,point.z,INSPECTION_BODY.radiusM);
    assert.ok(floor?.walkable,`known native terrain support at ${inwardM}m`);
    assert.ok(floor.slope<=Math.tan(INSPECTION_BODY.maxSlopeDeg*Math.PI/180));
    assert.deepEqual(withoutLeaf.ground(point.x,point.z,INSPECTION_BODY.radiusM),floor,
      "diagnostic leaf exclusion must not become a support provider");
    return {inwardM,feet:{...point,y:floor.heightM},slope:floor.slope};
  });
  for(let i=1;i<crossing.length;i++){
    const a=crossing[i-1].feet,b=crossing[i].feet;
    assert.ok(Math.abs(b.y-a.y)<=INSPECTION_BODY.maxStepM,"no height jump along the loaded threshold");
    assert.equal(withoutLeaf.clear(a,b,INSPECTION_BODY),true,"diagnostic inward sweep at true native heights");
    assert.equal(withoutLeaf.clear(b,a,INSPECTION_BODY),true,"diagnostic outward sweep at true native heights");
  }
  assert.equal(all.clear(crossing[0].feet,crossing.at(-1)!.feet,INSPECTION_BODY),false,"stock inbound remains sealed");
  assert.equal(all.clear(crossing.at(-1)!.feet,crossing[0].feet,INSPECTION_BODY),false,"stock outbound remains sealed");
  // Feed independently sampled stock heights through exactly the worker's tile frame.
  // Keep room and stock receipts separate; equal-height geometry does not convey
  // ownership, visual precedence, or permission. This test installs neither.
  const outsideY=crossing[0].feet.y,insideY=crossing.at(-1)!.feet.y;
  if(process.env.ADVISOR_TRACE_MILLWELL_ROAD==="1"){
    const overlay=data.inspectionGroundOverlays??[];
    const g=data.structures;
    const {clipResidenceRoadGeometry}=await import("../src/residence-road-overlay-geometry.ts");
    const cut=clipResidenceRoadGeometry(g,overlay,(x,z)=>{
      const p=placement.fromWorld({...frame.renderToSource(x,z),y:0});
      return {x:p.acrossM,z:p.inwardM};
    },{minX:-plan.floor.halfWidthM,maxX:plan.floor.halfWidthM,minZ:0,maxZ:plan.floor.depthM});
    assert.ok(cut?.changedTriangles);
    assert.deepEqual(cut.geometry.positions.slice(0,g.positions.length),g.positions);
    function roadTop(x:number,z:number,geometry=g,ranges=overlay){
      const g=geometry;
      let hit:number|undefined;
      for(const [start,end] of ranges)for(let i=start;i<end;i+=3){
        const [a,b,c]=[g.indices[i]*3,g.indices[i+1]*3,g.indices[i+2]*3];
        const [ax,az,bx,bz,cx,cz]=[g.positions[a],g.positions[a+2],g.positions[b],g.positions[b+2],g.positions[c],g.positions[c+2]].map(v=>v*SCALE);
        const d=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
        if(Math.abs(d)<1e-7)continue;
        const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/d;
        const v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/d;
        const w=1-u-v;
        if(Math.min(u,v,w)<0)continue;
        const y=(u*g.positions[a+1]+v*g.positions[b+1]+w*g.positions[c+1])*SCALE;
        // Reject facade/deck tops outside the tested centimetre-level band.
        if(Math.abs(y-outsideY)>.23)continue;
        hit=hit===undefined?y:Math.max(hit,y);
      }
      return hit;
    }
    const hits=[];
    const clippedRange=[[0,cut.geometry.indices.length]] as const;
    let removed=0,exteriorMatches=0;
    for(let inward=-3;inward<=-.25;inward+=.25)
      for(let across=-3;across<=3;across+=.25){
        const p=at(across,inward),before=roadTop(p.x,p.z);
        if(before===undefined)continue;
        const after=roadTop(p.x,p.z,cut.geometry,clippedRange);
        if(after!==undefined&&Math.abs(before-after)<.0005)exteriorMatches++;
      }
    for(let inward=.25;inward<plan.floor.depthM;inward+=.25)
      for(let across=-plan.floor.halfWidthM+.05;across<plan.floor.halfWidthM;across+=.25){
        const pos=at(across,inward),h=roadTop(pos.x,pos.z);
        if(h!==undefined) hits.push(h-outsideY);
        if(h!==undefined&&h-outsideY>.035){
          const after=roadTop(pos.x,pos.z,cut.geometry,clippedRange);
          if(after===undefined||after-outsideY<=.035)removed++;
        }
      }
    assert.ok(exteriorMatches>=4,"on-stock road samples at the approach remain unchanged");
    assert.equal(removed,hits.filter(h=>h>.035).length,"all reproduced raised marks disappear inside");
    console.log(JSON.stringify({millwellGroundOverlayRanges:overlay.length,clippedTriangles:cut.changedTriangles,removed,exteriorMatches,
      interiorTopHits:hits.length,aboveWoodAt035:hits.filter(h=>h>.035).length,maxRelativeM:hits.length?Math.max(...hits):null}));
  }

  const slab=buildResidenceEntryFloor(WORLD_SEED,src,{outsideY,insideY},
    p=>frame.sourceToRender(p.x,p.z,p.y));
  assert.ok(slab);
  const room=buildInspectionNativeIndex(slab,slab.topVertexCount,[],scale);
  assert.ok(room);
  const stockIndex=buildInspectionNativeIndex(ground,top,layers,scale);
  assert.ok(stockIndex);
  const probeRoom=(across:number,inward:number)=>{
    const point=at(across,inward);
    return room.support(point.x,point.z);
  };
  for(const inward of [-.85,-.15])assert.equal(probeRoom(0,inward),undefined,
    "room floor cannot provide exterior support");
  assert.equal(probeRoom(plan.floor.halfWidthM+.15,1.20),undefined,"no floor past the side");
  assert.equal(probeRoom(0,plan.floor.depthM+.15),undefined,"no floor past the back");
  const roomOnly=inspectionCollision({supports:room.support,solids:room.obstacles});
  const interiorPoints=[.85,1.20,plan.floor.depthM-.85].map(inward=>{
    const point=at(0,inward);
    const indoors=roomOnly.ground(point.x,point.z,INSPECTION_BODY.radiusM);
    const stock=stockIndex.support(point.x,point.z);
    assert.ok(indoors?.walkable&&stock?.walkable);
    assert.ok(Math.abs(indoors.heightM-stock.heightM)<=.012,"distinct slabs overlap at effectively the same level");
    return {inward,interiorM:indoors.heightM,stockM:stock.heightM};
  });
  const ownedFootprint={portalKey:slab.portalKey,halfWidthM:plan.floor.halfWidthM,depthM:plan.floor.depthM};
  const resolveOwned=(active:string|undefined,across:number,inward:number)=>{
    const point=at(across,inward);
    const terrainHit=stockIndex.support(point.x,point.z);
    const roomHit=room.support(point.x,point.z);
    const selected=chooseResidenceSupport(active,ownedFootprint,across,inward,
      terrainHit===undefined?undefined:{owner:"terrain",hit:terrainHit},
      ()=>roomHit===undefined?undefined:{owner:"room",hit:roomHit});
    return {selected,terrainHit,roomHit};
  };
  for(const {inward} of interiorPoints){
    const {selected,roomHit}=resolveOwned(slab.portalKey,0,inward);
    assert.equal(selected?.owner,"room");
    assert.strictEqual(selected?.hit,roomHit);
    for(const active of [undefined, "different key"]){
      const sealed=resolveOwned(active,0,inward);
      assert.equal(sealed.selected?.owner,"terrain");
      assert.strictEqual(sealed.selected?.hit,sealed.terrainHit);
    }
  }
  for(const inward of [-.85,0]){
    const seam=resolveOwned(slab.portalKey,0,inward);
    assert.equal(seam.selected?.owner,"terrain");
    assert.strictEqual(seam.selected?.hit,seam.terrainHit);
  }
  // A raw merged native support result has no owner. Do not use it as
  // permission to render two coplanar surfaces or to select one implicitly.
  assert.strictEqual(roomOnly.ground(a.x,a.z,INSPECTION_BODY.radiusM),undefined);
  assert.equal(all.clear(atHeight(a),atHeight(b),INSPECTION_BODY),false);
  console.log(JSON.stringify({roomFloorOwner:slab.portalKey,interiorPoints}));
  console.log(JSON.stringify({tile:tile.key,portal:src.interiorId,ground:supported.heightM,authoredY:src.centreY,
    crossing:crossing.map(({inwardM,feet,slope})=>({inwardM,y:feet.y,slope})),
    detailIndexRange:range,closedLeafRecessM:placement.fromWorld(placement.closedLeaf.centerBottom).inwardM}));
});
