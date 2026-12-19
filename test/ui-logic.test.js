import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hudSnapshot, sameSnapshot } from '../src/hud.js';
import { readInput } from '../src/input.js';
import { createLoop } from '../src/loop.js';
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
  const view = hp => ({ player: { hp, energy: 61.2 }, rival: { hp: 100 }, remaining: 44.5, round: 1,
    score: { player: 0, rival: 0 }, rounds: [], phase: 'live', countdown: 1 });
  const snapshot = hudSnapshot(view(72.4));
  assert.equal(snapshot.playerHp, 73);
  assert.equal(snapshot.energy, 62);
  assert.equal(snapshot.seconds, 45);
  assert.equal(snapshot.lastWinner, null);
  assert.equal(sameSnapshot(snapshot, hudSnapshot(view(72.9))), true);
  assert.equal(sameSnapshot(snapshot, hudSnapshot(view(71.9))), false);
  assert.equal(sameSnapshot(null, snapshot), false);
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
