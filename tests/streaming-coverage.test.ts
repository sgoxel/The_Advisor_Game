import assert from 'node:assert/strict';
import test from 'node:test';
import {coverageKey,nextStreamingJob,progressiveDetailKeys,visibleCoverageKeys} from '../src/streaming-coverage.ts';
import {emergencyTerrainRootVisible,nextForegroundTerrainJob} from '../src/inspection-terrain-streaming.ts';
import type {Tile} from '../src/world.ts';
const tile=(key:string)=>({key} as Tile), root=tile('root'), fine=[tile('a'),tile('b')], coarse=[tile('parent')];
test('root then current-view terrain precede fine decoration work',()=>{
  assert.equal(nextStreamingJob(root,fine,coarse,new Set())?.tile.key,'root');
  assert.deepEqual(nextStreamingJob(root,fine,coarse,new Set(['root'])),{tile:coarse[0],kind:'coverage'});
  assert.deepEqual(nextStreamingJob(root,fine,coarse,new Set(['root',coverageKey(coarse[0])])),{tile:fine[0],kind:'detail'});
});
test('warm complete detail needs no preview generation',()=>{
  assert.equal(nextStreamingJob(root,fine,coarse,new Set(['root','a','b'])),undefined);
});
test('desktop FPS still requests its terrain range after fine detail is fully warm',()=>{
  const cached=new Set(['root','a','b']);
  assert.deepEqual(nextForegroundTerrainJob(root,fine,coarse,cached,true),{tile:coarse[0],kind:'coverage'});
  cached.add(coverageKey(coarse[0]));
  assert.equal(nextForegroundTerrainJob(root,fine,coarse,cached,true),undefined);
});
test('all FPS perspective modes never expose the map emergency root while neighboring fine terrain loads',()=>{
  assert.equal(emergencyTerrainRootVisible(false,true),false);
  assert.equal(emergencyTerrainRootVisible(true,true),false);
  assert.equal(emergencyTerrainRootVisible(false,false),true);
  assert.equal(emergencyTerrainRootVisible(true,false),false);
});
test('selection reversal never dispatches the abandoned queue',()=>{
  const cached=new Set(['root',coverageKey(coarse[0])]);
  assert.equal(nextStreamingJob(root,[tile('new-view')],coarse,cached)?.tile.key,'new-view');
});
test('terrain readiness never clears still-visible detail while replacement LOD is incomplete',()=>{
  assert.deepEqual(progressiveDetailKeys(['a','b'],new Set(['a']),['old'],false),['old']);
  assert.deepEqual(progressiveDetailKeys(['a','b'],new Set(['a']),['old'],true),['old']);
});
test('ready current patches appear without waiting for a slow sibling',()=>{
  assert.deepEqual(progressiveDetailKeys(['a','b'],new Set(['a']),[],true),['a']);
  assert.deepEqual(progressiveDetailKeys(['a','b'],new Set(['a','b']),['a'],true),['a','b']);
});
test('preview cache identity never replaces full canonical detail',()=>{
  const cached=new Set(['root',coverageKey(coarse[0]),coverageKey(fine[0])]);
  assert.equal(nextStreamingJob(root,fine,coarse,cached)?.kind,'detail');
  assert.deepEqual(progressiveDetailKeys(['a','b'],cached,[],true),[]);
});
test('terrain background fits alongside both fading detail sets and the root',()=>{
  const keys=['p0','p1','p2'],cached=new Set(keys);
  assert.deepEqual(visibleCoverageKeys(keys,cached,87,89),['p0']);
  assert.deepEqual(visibleCoverageKeys(keys,cached,89,89),[]);
  assert.deepEqual(visibleCoverageKeys(keys,cached,44,89),keys);
});


test('refinement swaps all children of an old patch together; disjoint new areas arrive independently',()=>{
 const hit=(a:string,b:string)=>a===b || (a==='parent'&&['a','b'].includes(b)) || (b==='parent'&&['a','b'].includes(a));
 assert.deepEqual(progressiveDetailKeys(['a','b','new'],new Set(['a','new']),['parent'],true,hit),['parent','new']);
 assert.deepEqual(progressiveDetailKeys(['a','b','new'],new Set(['a','b','new']),['parent'],true,hit),['a','b','new']);
 assert.deepEqual(progressiveDetailKeys(['parent','new'],new Set(['parent']),['a','b'],true,hit),['parent']);
});

test('panning drops only old patches outside the new footprint; retained LOD stays bounded',()=>{
 const hit=(a:string,b:string)=>a===b || (a==='old'&&b==='a');
 assert.deepEqual(progressiveDetailKeys(['a','b'],new Set(['b']),['old','outside'],true,hit),['old','b']);
 assert.deepEqual(progressiveDetailKeys(['a','b'],new Set(['b']),['old'],true,hit,1),['old']);
});
