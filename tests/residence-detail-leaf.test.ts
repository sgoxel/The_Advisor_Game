import {test} from 'node:test';
import assert from 'node:assert/strict';
import {splitResidenceDetailLeaf} from '../src/residence-detail-leaf.ts';
const indices=new Uint32Array([10,11,12, 20,21,22, 30,31,32, 40,41,42]);
test('only the selected leaf leaves the facade draw; nearby doors and all other faces are preserved',()=>{
  const p=splitResidenceDetailLeaf(indices,[[3,6,'A'],[9,12,'B']],'A')!;
  assert.deepEqual([...p.leaf],[20,21,22]);
  assert.deepEqual([...p.remainder],[10,11,12,30,31,32,40,41,42]);
  assert.equal(indices[3],20);
});
test('do not construct a visual aperture from stale or ambiguous metadata',()=>{
  assert.equal(splitResidenceDetailLeaf(indices,[[3,6,'A']],'B'),undefined);
  assert.equal(splitResidenceDetailLeaf(indices,[[3,6,'A'],[6,9,'A']],'A'),undefined);
  assert.equal(splitResidenceDetailLeaf(indices,[[3,9,'A'],[6,12,'B']],'A'),undefined);
  assert.equal(splitResidenceDetailLeaf(indices,[[4,6,'A']],'A'),undefined);
  assert.equal(splitResidenceDetailLeaf(indices,[[9,15,'A']],'A'),undefined);
});
