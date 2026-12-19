import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hudSnapshot, sameSnapshot } from '../src/hud.js';
import { readInput } from '../src/input.js';
import { createLoop } from '../src/loop.js';
import { flingPose } from '../src/renderer.js';
import { createResultSaver } from '../src/results.js';

const noTouch = { pointer: null, boostPointer: null, x: 0, y: 0 };

test('keyboard and touch map to the same input shape', () => {
  assert.deepEqual(readInput(new Set(['KeyW', 'KeyA']), noTouch), { steer: 1, boost: false, special: false });
  assert.deepEqual(readInput(new Set(), { pointer: 1, boostPointer: 2, x: 0.5, y: -1 }),
    { steer: -0.5, boost: true, special: false });
  assert.equal(readInput(new Set(['KeyE']), noTouch).special, true);
  assert.equal(readInput(new Set(), { ...noTouch, specialPointer: 3 }).special, true);
});

test('the hud snapshot only changes when what is displayed changes', () => {
  const view = energy => ({ player: { energy, meter: 40.5 }, rival: { energy: 100, meter: 12.9 }, remaining: 44.5,
    round: 1, pressure: 0, score: { player: 0, rival: 0 }, rounds: [], phase: 'live', countdown: 1 });
  const snapshot = hudSnapshot(view(61.2));
  assert.equal(snapshot.energy, 62);
  assert.equal(snapshot.meter, 40);
  assert.equal(snapshot.rivalMeter, 12);
  assert.equal(snapshot.seconds, 45);
  assert.equal(snapshot.weakWall, false);
  assert.equal(snapshot.cutinSide, null);
  assert.equal(hudSnapshot({ ...view(50), cutin: { side: 'rival', id: 'genta' } }).cutinId, 'genta');
  assert.equal(snapshot.lastWinner, null);
  assert.equal('playerHp' in snapshot, false);
  assert.equal(sameSnapshot(snapshot, hudSnapshot(view(61.9))), true);
  assert.equal(sameSnapshot(snapshot, hudSnapshot(view(60.9))), false);
  assert.equal(sameSnapshot(null, snapshot), false);
  assert.equal(hudSnapshot({ ...view(50), pressure: 0.6 }).weakWall, true);
});

test('a failed save stays pending and succeeds on retry', async () => {
  let fail = true;
  const saver = createResultSaver(async () => { if (fail) throw new Error('blocked'); });
  assert.equal(await saver.persist({ matchId: 'a' }), false);
  assert.equal(saver.pending.size, 1);
  fail = false;
  await saver.retryAll();
  assert.equal(saver.pending.size, 0);
});

test('queued writes run in order even after one fails', async () => {
  const done = [];
  const saver = createResultSaver(async () => {});
  const first = saver.enqueue(async () => { throw new Error('nope'); });
  const second = saver.enqueue(async () => done.push('second'));
  await assert.rejects(first);
  await second;
  assert.deepEqual(done, ['second']);
});

test('starting the loop twice schedules one frame chain', () => {
  const queued = [];
  const seen = [];
  const loop = createLoop(seconds => seen.push(seconds), next => queued.push(next));
  loop.start();
  loop.start();
  assert.equal(queued.length, 1);
  queued.shift()(1000);
  queued.shift()(1500);
  assert.equal(queued.length, 1);
  assert.deepEqual(seen, [0, 0.1]);
  loop.reset();
  queued.shift()(9000);
  assert.equal(seen.at(-1), 0);
});

test('the hud says when the jurus is ready', () => {
  const car = meter => ({ energy: 100, meter });
  const view = meter => ({ player: car(meter), rival: car(0), remaining: 45, round: 1,
    score: { player: 0, rival: 0 }, rounds: [], phase: 'live', countdown: 1 });
  assert.equal(hudSnapshot(view(99.2)).jurusReady, false);
  assert.equal(hudSnapshot(view(100)).jurusReady, true);
});

test('an ejected gear arcs out over the wall, and stays calm with reduced motion', () => {
  const car = fall => ({ x: 1, z: 6, yaw: 0, fall, flingX: 0, flingZ: 1 });
  assert.deepEqual(flingPose(car(0), false), { x: 1, y: 0, z: 6, rx: 0, ry: 0, rz: 0 });
  const rising = flingPose(car(0.25), false);
  assert.ok(rising.y > 0.5, 'rises over the wall');
  assert.ok(rising.z > 7.5, 'leaves along the wall normal');
  assert.notEqual(rising.ry, 0);
  assert.ok(flingPose(car(1.2), false).y < 0, 'comes down outside');
  const calm = flingPose(car(0.25), true);
  assert.equal(calm.ry, 0);
  assert.equal(calm.z, 6);
  assert.ok(calm.y < 0);
});
