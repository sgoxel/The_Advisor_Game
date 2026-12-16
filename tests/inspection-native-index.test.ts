import assert from 'node:assert/strict';
import test from 'node:test';
import {buildInspectionNativeIndex} from '../src/inspection-native-index.ts';
import {inspectionCollision} from '../src/inspection-contact.ts';
import {beginInspection,INSPECTION_BODY} from '../src/inspection-locomotion.ts';

const mesh=(p:number[],i:number[])=>({positions:new Float32Array(p),indices:new Uint32Array(i)});
const terrain=mesh([-2,0,-2,2,1,-2,-2,0,2,2,1,2,3,8,-2,4,8,2,5,8,-2],[0,1,2,1,3,2,4,5,6]);
const wall=mesh([1,0,-1,1,2,-1,1,2,1],[0,1,2]);

test('interpolates actual native top faces, but excludes post-top vertices and missing ground',()=>{
  const t=buildInspectionNativeIndex(terrain,4,[],2)!;
  assert.deepEqual(t.support(0,0),{heightM:1,slope:.25,walkable:true});
  assert.equal(t.support(8,0),undefined);
  assert.equal(t.support(-4.1,0),undefined);
});

test('a native wall blocks a swept body and duplicate grid bins do not duplicate obstacles',()=>{
  const t=buildInspectionNativeIndex(terrain,4,[wall],1)!;
  const c=inspectionCollision({supports:t.support,solids:t.obstacles});
  const p=beginInspection(0,0,0,c)!.feet;
  assert.equal(c.clear(p,{...p,x:1.3},INSPECTION_BODY),false);
  assert.equal(c.clear(p,{...p,z:-.6},INSPECTION_BODY),true);
  assert.equal(t.obstacles({minX:.1,maxX:1.2,minY:0,maxY:2,minZ:-1,maxZ:1})?.length,1);
});

test('reject malformed topology or invalid query bounds and conflicting intersecting floors',()=>{
  assert.equal(buildInspectionNativeIndex(mesh([0,0,0],[0,1,0]),1,[],1),undefined);
  const t=buildInspectionNativeIndex(mesh([0,0,0,2,0,0,0,0,2,0,1,0,2,1,0,0,1,2],[0,1,2,3,4,5]),6,[],1)!;
  assert.equal(t.support(.5,.5),undefined);
  assert.equal(t.obstacles({minX:0,maxX:1e40,minY:0,maxY:1,minZ:0,maxZ:1}),undefined);
});

test('only marked overlay triangles are nonblocking, with malformed metadata rejected',()=>{
  const pad=mesh([-1,.08,-1,2,.08,-1,-1,.08,1],[0,1,2]);
  const area={minX:-.1,maxX:.1,minZ:-.1,maxZ:.1,minY:0,maxY:.2};
  const ignored=buildInspectionNativeIndex(terrain,4,[{...pad,groundOverlays:[[0,3]]}],1)!;
  const original=buildInspectionNativeIndex(terrain,4,[pad],1)!;
  assert.equal(ignored.obstacles(area)?.length,0);
  assert.equal(original.obstacles(area)?.length,1);
  for(const range of [[0,2],[0,6],[-3,3],[3,3]] as const)
    assert.equal(buildInspectionNativeIndex(terrain,4,[{...pad,groundOverlays:[range]}],1),undefined);
});

test('bridge support comes only from tagged native top faces of the matching owner',()=>{
  const layer=mesh([-1,.1,-1,-1,.1,1,1,.1,-1,1,.1,1,1,1,1,1,1,-1],[0,1,2,2,1,3,2,3,4,2,4,5]);
  const deck=buildInspectionNativeIndex(terrain,4,[{...layer,bridgeTops:[[0,6,'road/a']]}],1)!;
  assert.equal(deck.hasDecks,true);
  assert.ok(Math.abs(deck.deck(.2,.1,['road/a'])!.heightM-.1)<1e-6);
  assert.equal(deck.deck(.2,.1,['road/b']),undefined);
  assert.equal(deck.deck(1.01,.1,['road/a']),undefined);
  assert.equal(deck.obstacles({minX:-.4,maxX:.4,minY:0,maxY:1,minZ:-.4,maxZ:.4})?.length,0);
  assert.equal(deck.obstacles({minX:.95,maxX:1.05,minY:.15,maxY:.9,minZ:-.2,maxZ:.2})?.length,2);
  assert.equal(buildInspectionNativeIndex(terrain,4,[{...layer,bridgeTops:[[0,6,'']]}],1),undefined);
  assert.equal(buildInspectionNativeIndex(terrain,4,[{...layer,bridgeTops:[[0,6,'road/a']],groundOverlays:[[0,3]]}],1),undefined);
});

test('a dry graded landing may use loaded terrain before the owned deck starts, never the wet bed', async()=>{
  const {createInspectionNativeWorld}=await import('../src/inspection-native-world.ts');
  const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await import('../src/planet.ts');
  type Input=Parameters<typeof createInspectionNativeWorld>[0];
  const limit=2/SCALE, h=.1/SCALE;
  const levelBed=mesh([-limit,0,-limit,limit,0,-limit,-limit,0,limit,limit,0,limit],[0,2,1,1,2,3]);
  const deck=mesh([0,h,-limit,limit,h,-limit,0,h,limit,limit,h,limit],[0,2,1,1,2,3]);
  const wetIndex=buildInspectionNativeIndex(levelBed,4,[],SCALE)!;
  const deckIndex=buildInspectionNativeIndex(levelBed,4,[{...deck,bridgeTops:[[0,6,'road/a']]}],SCALE)!;
  const ring=Array.from({length:9},(_,i)=>({key:String(i),level:21})) as ReturnType<NonNullable<Input["neighbourhood"]>>;
  assert.ok(ring);
  const frame={renderToSource:(x:number,z:number)=>({x,z}),patchTransform:()=>({x:0,z:0,yawDegrees:0})} as Input['frame'];
  let dryLanding=true, missing=false, owner='road/a';
  const world=createInspectionNativeWorld({frame,tileAtSource:()=>ring[0],neighbourhood:()=>ring,
    index:t=>t.key==='8'?(missing?undefined:deckIndex):wetIndex,
    classifySupport:()=>({kind:'bridge',heightM:0,owners:[owner],dryLanding})});
  assert.equal(world.ground(-.35,0,.26)?.heightM,0);
  dryLanding=false;
  assert.equal(world.ground(-.35,0,.26),undefined);
  assert.ok(Math.abs(world.ground(.35,0,.26)!.heightM-.1)<1e-6);
  owner='road/b';
  assert.equal(world.ground(.35,0,.26),undefined);
  owner='road/a';
  missing=true;
  assert.equal(world.ground(.35,0,.26),undefined);
});


test('the owned dry bridge landing still requires loaded low-grade physical floor and ordinary clearance', async()=>{
  const {createInspectionNativeWorld}=await import('../src/inspection-native-world.ts');
  const {CANONICAL_METRES_PER_SOURCE_UNIT:S}=await import('../src/planet.ts');
  type I=Parameters<typeof createInspectionNativeWorld>[0];
  const l=2/S;
  const flat=mesh([-l,0,-l,l,0,-l,-l,0,l,l,0,l],[0,2,1,1,2,3]);
  const steep=mesh([-l,0,-l,l,1/S,-l,-l,0,l,l,1/S,l],[0,2,1,1,2,3]);
  const rail=mesh([.55/S,0,-l,.55/S,1/S,-l,.55/S,1/S,l],[0,1,2]);
  const plain=buildInspectionNativeIndex(flat,4,[rail],S)!;
  const sloped=buildInspectionNativeIndex(steep,4,[],S)!;
  const ring=Array.from({length:9},(_,i)=>({key:String(i),level:21})) as NonNullable<ReturnType<I['neighbourhood']>>;
  const frame={renderToSource:(x:number,z:number)=>({x,z}),patchTransform:()=>({x:0,z:0,yawDegrees:0})} as I['frame'];
  let source:ReturnType<NonNullable<I['classifySupport']>>={kind:'dryBridgeLanding',heightM:0};
  let idx:typeof plain|undefined=plain;
  const world=createInspectionNativeWorld({frame,tileAtSource:()=>ring[0],neighbourhood:()=>ring,index:t=>t.key==='0'?idx:plain,classifySupport:()=>source});
  assert.equal(world.ground(0,0,.26)?.heightM,0);
  const foot={x:0,y:0,z:0};
  assert.notEqual(world.clear(foot,{...foot,x:.8},INSPECTION_BODY),true);
  source={kind:'dryBridgeLanding',heightM:.21}; assert.equal(world.ground(0,0,.26),undefined);
  source={kind:'dryBridgeLanding',heightM:.5}; idx=sloped; assert.equal(world.ground(0,0,.26),undefined);
  source={kind:'dryBridgeLanding',heightM:0}; idx=undefined; assert.equal(world.ground(0,0,.26),undefined);
  idx=plain; source=undefined; assert.equal(world.ground(0,0,.26),undefined);
});
