import assert from 'node:assert/strict';
import { test } from 'node:test';
import { announcement, hudSnapshot, sameSnapshot, stepGear } from '../src/hud.js';
import { readInput } from '../src/input.js';
import { createLoop } from '../src/loop.js';
import { battleFrame, flingPose, trimAbove } from '../src/renderer.js';
import { BufferAttribute, BufferGeometry } from 'three';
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

test('announcements follow the round: count, go, ring out, draw', () => {
  const hud = extra => ({ phase: 'countdown', countdown: 3, round: 1, lastWinner: null, lastReason: null, ...extra });
  assert.deepEqual(announcement(hud()), { key: 'count-1-3', title: '3', subtitle: 'Atur sudut luncur', tone: 'count' });
  assert.equal(announcement(hud({ phase: 'live' })), null);
  assert.equal(announcement(hud({ phase: 'live' }), true).title, 'Mulai!');
  const won = announcement(hud({ phase: 'break', lastWinner: 'player', lastReason: 'ringout' }));
  assert.deepEqual([won.title, won.subtitle, won.tone], ['Keluar ring!', 'Ronde ini milikmu', 'player']);
  assert.equal(announcement(hud({ phase: 'break', lastWinner: 'rival', lastReason: 'ringout' })).subtitle, 'Ronde ini milik lawan');
  const draw = announcement(hud({ phase: 'break', lastWinner: 'draw', lastReason: 'timeout' }));
  assert.deepEqual([draw.title, draw.subtitle], ['Seri', 'Waktu habis']);
  assert.equal(announcement(null), null);
});

test('stepping through the gears wraps both ways', () => {
  const ids = ['lincah', 'genta', 'nadi'];
  assert.equal(stepGear(ids, 'lincah', 1), 'genta');
  assert.equal(stepGear(ids, 'lincah', -1), 'nadi');
  assert.equal(stepGear(ids, 'nadi', 1), 'lincah');
});

test('the battle camera follows the gears and pulls back to show the whole ring', () => {
  const near = battleFrame({ x: 4, z: 1 }, { x: 6, z: 1 }, 16 / 9, false);
  const apart = battleFrame({ x: -10, z: 0 }, { x: 10, z: 0 }, 16 / 9, false);
  assert.ok(near.distance < apart.distance);
  assert.ok(near.x > 0 && near.x < 5, 'leans toward the clash without leaving the ring behind');
  // Pandangan vertikal 36 derajat: saat berjauhan, seluruh lebar ring (11,3 dari tengah) terlihat.
  assert.ok(apart.distance * Math.tan(18 * Math.PI / 180) * (16 / 9) >= 11.8);
  assert.deepEqual(battleFrame({ x: 4, z: 1 }, { x: 6, z: 1 }, 16 / 9, true), { x: 0, z: 0, distance: apart.distance });
  assert.ok(battleFrame({ x: -10, z: 0 }, { x: 10, z: 0 }, 1, false).distance > apart.distance);
});

test('tall posts are trimmed off the arena wall, the rim stays', () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([
    0, 0, 0, 1, 0.5, 0, 0, 0.6, 1, 0, 2.1, 0,
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 1, 3]);
  assert.deepEqual([...trimAbove(geometry, 0.75).index.array], [0, 1, 2]);
});
