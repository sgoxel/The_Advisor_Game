import test from 'node:test';
import assert from 'node:assert/strict';
import {createInspectionLock} from '../src/inspection-pointer-lock.ts';

function fixture() {
  let owns = false;
  const events: string[] = [];
  const lock=createInspectionLock({owns:()=>owns,request:()=>{events.push('request');},
    release:()=>{events.push('release');},began:()=>events.push('began'),
    finished:intent=>events.push(intent),failed:()=>events.push('failed')});
  return {events,lock,change:(v:boolean)=>{owns=v;lock.change();}};
}

test('enter only on a real grant, wheel exit returns once to inspection point',()=>{
  const {lock,events,change}=fixture();
  assert(lock.attempt()); assert.equal(lock.phase,'requesting');
  change(false); assert.deepEqual(events,['request']);
  change(true); assert.equal(lock.phase,'immersive');
  lock.leave('inspect-location'); assert.equal(lock.phase,'draining');
  change(false); assert.equal(lock.phase,'map');
  assert.deepEqual(events,['request','began','inspect-location','release']);
});

test('lost lock or Escape restores previous map once',()=>{
  const a=fixture();a.lock.attempt();a.change(true);a.change(false);a.change(false);
  assert.deepEqual(a.events,['request','began','previous-map']);
  const b=fixture();b.lock.attempt();b.change(true);b.lock.leave('previous-map');b.change(false);
  assert.deepEqual(b.events,['request','began','previous-map','release']);
});

test('a delayed grant after cancel does not trap the cursor or enter the view',()=>{
  const {lock,events,change}=fixture();
  lock.attempt();lock.leave('previous-map');
  assert.equal(lock.phase,'draining'); assert(!lock.attempt());
  change(true);assert.equal(lock.phase,'draining');
  change(false);assert.equal(lock.phase,'map');
  assert.deepEqual(events,['request','release']);
  assert(lock.attempt());
});

test('error abandons the request without entering or changing map focus',()=>{
  const a=fixture();a.lock.attempt();a.lock.error();a.change(false);
  assert.deepEqual(a.events,['request','failed']);assert.equal(a.lock.phase,'map');
  const b=fixture();b.lock.attempt();b.lock.leave('previous-map');b.lock.error();
  assert.deepEqual(b.events,['request']);assert.equal(b.lock.phase,'map');
});

test('graphics pause keeps the current view and explicitly resumes only on a real lock grant',()=>{
  const {lock,events,change}=fixture();
  lock.attempt(); change(true);
  assert(lock.pause()); assert.equal(lock.phase,'paused');
  assert(!lock.resume()); // release has not happened yet
  change(false); assert.equal(lock.phase,'paused');
  assert(lock.resume()); change(true); assert.equal(lock.phase,'immersive');
  lock.leave('inspect-location'); change(false);
  assert.deepEqual(events,['request','began','release','request','inspect-location','release']);
});

test('a denied graphics resume returns once to the current inspection location',()=>{
  const {lock,events,change}=fixture();
  lock.attempt(); change(true); lock.pause(); change(false); lock.resume();
  lock.error(); assert.equal(lock.phase,'map');
  assert.deepEqual(events,['request','began','release','request','inspect-location']);
});

test('cancelling pending graphics resume drains a late grant and finishes once',()=>{
  const {lock,events,change}=fixture();
  lock.attempt(); change(true); lock.pause(); change(false); lock.resume();
  lock.leave('previous-map'); change(true); change(false);
  assert.equal(lock.phase,'map');
  assert.deepEqual(events,['request','began','release','request','previous-map','release']);
});
