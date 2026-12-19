import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { Sound } from '../src/audio.js';
import { gearIds, STEP } from '../src/config.js';
import { Duel, initPhysics } from '../src/game.js';
import { bounceOffWall, matchResult, ringWall, roundResult } from '../src/rules.js';

before(initPhysics);

const idle = { steer: 0, boost: false };
const run = (duel, frames, input = idle) => { for (let frame = 0; frame < frames; frame++) duel.tick(STEP, input); };

const wallSpec = { halfWidth: 1, rear: 1, front: 2 };

test('the oval wall reports how deep a gear pushes into it', () => {
  assert.equal(ringWall({ x: 0, z: 0 }, 0, wallSpec), null);
  const side = ringWall({ x: 0, z: 6 }, 0, wallSpec);
  assert.ok(Math.abs(side.depth - 1.2) < 0.001);
  assert.ok(Math.abs(side.nz - 1) < 0.001);
  const end = ringWall({ x: 10, z: 0 }, Math.PI / 2, wallSpec);
  assert.ok(Math.abs(end.depth - 0.766) < 0.01);
  assert.ok(end.nx > 0.98);
});

test('walls reflect outward velocity only', () => {
  assert.deepEqual(bounceOffWall({ x: 0, z: 10 }, { nx: 0, nz: 1 }), { x: 0, z: -5.5 });
  assert.deepEqual(bounceOffWall({ x: 0, z: -3 }, { nx: 0, nz: 1 }), { x: 0, z: -3 });
});

test('a sound without a recipe is ignored', () => {
  const sound = new Sound();
  sound.context = { state: 'running', currentTime: 0 };
  assert.doesNotThrow(() => sound.play('unknown'));
});

test('round decisions prioritize KO and ring-out over remaining HP', () => {
  assert.deepEqual(roundResult({ hp: 72 }, { hp: 65 }, 0), { winner: 'player', reason: 'timeout' });
  assert.deepEqual(roundResult({ hp: 65 }, { hp: 65 }, 0), { winner: 'draw', reason: 'timeout' });
  assert.deepEqual(roundResult({ hp: 99, out: true }, { hp: 25 }, 0), { winner: 'rival', reason: 'ringout' });
  assert.deepEqual(roundResult({ hp: 9 }, { hp: 0 }, 5), { winner: 'player', reason: 'knockout' });
  assert.deepEqual(roundResult({ hp: 0 }, { hp: 25, out: true }, 2), { winner: 'draw', reason: 'simultaneous' });
});

test('a match ends at two wins or after three rounds including ties', () => {
  const player = { winner: 'player' };
  const rival = { winner: 'rival' };
  const draw = { winner: 'draw' };
  assert.deepEqual(matchResult([player, player]), { player: 2, rival: 0, finished: true, outcome: 'win' });
  assert.deepEqual(matchResult([player, draw]), { player: 1, rival: 0, finished: false, outcome: 'win' });
  assert.deepEqual(matchResult([player, rival, draw]), { player: 1, rival: 1, finished: true, outcome: 'draw' });
});

test('a live duel drains boost energy on press and registers Rapier collisions', t => {
  const events = [];
  const duel = new Duel('lincah', 'genta', event => events.push(event));
  t.after(() => duel.free());
  for (let frame = 0; frame < 180; frame++) duel.tick(STEP);
  assert.equal(duel.view.phase, 'live');
  assert.equal(events.filter(event => event === 'count').length, 3);
  duel.tick(STEP, { steer: 0, boost: true });
  assert.equal(duel.view.player.energy, 62);
  for (let frame = 0; frame < 100; frame++) duel.tick(STEP, { steer: 0, boost: true });
  assert.ok(events.includes('impact'));
  assert.ok(duel.view.player.hp < 100);
  assert.ok(duel.view.rival.hp < 100);
  assert.ok(duel.view.player.energy > 62);
});

test('a live duel can play through every round and produces one finish event', t => {
  const events = [];
  const duel = new Duel('nadi', 'lincah', event => events.push(event));
  t.after(() => duel.free());
  for (let frame = 0; frame < 9250; frame++) duel.tick(STEP);
  assert.equal(duel.view.phase, 'finished');
  assert.equal(duel.view.score.finished, true);
  assert.equal(events.filter(event => event === 'finish').length, 1);
});

test('the launch angle stays inside the arc', t => {
  const duel = new Duel('lincah', 'genta', () => {});
  t.after(() => duel.free());
  run(duel, 170, { steer: 1, boost: false });
  assert.ok(Math.abs(duel.player.yaw - duel.player.baseYaw - 0.61) < 0.001);
});

test('a gear drives forward without any input', t => {
  const duel = new Duel('lincah', 'genta', () => {});
  t.after(() => duel.free());
  run(duel, 180);
  const start = duel.view.player.x;
  run(duel, 30);
  assert.ok(Math.abs(duel.view.player.x - start) > 2);
});

test('a nudge changes where the gear goes', t => {
  const straight = new Duel('lincah', 'genta', () => {});
  const nudged = new Duel('lincah', 'genta', () => {});
  t.after(() => { straight.free(); nudged.free(); });
  run(straight, 180);
  run(nudged, 180);
  run(straight, 40);
  run(nudged, 40, { steer: 1, boost: false });
  const a = straight.view.player;
  const b = nudged.view.player;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.3);
});

for (const player of gearIds) {
  for (const rival of gearIds.filter(id => id !== player)) {
    test(player + ' and ' + rival + ' keep clashing without any input', t => {
      const events = [];
      const duel = new Duel(player, rival, kind => events.push(kind));
      t.after(() => duel.free());
      run(duel, 660);
      assert.ok(events.includes('impact'), 'no clash in the first 8 seconds');
      run(duel, 1200);
      const clashes = events.filter(kind => kind === 'impact').length;
      assert.ok(clashes >= 4 || duel.rounds.length > 0, 'gears lock up instead of clashing again');
    });
  }
}

test('gears stay inside the ring for a whole match', t => {
  const duel = new Duel('genta', 'lincah', () => {});
  t.after(() => duel.free());
  for (let frame = 0; frame < 9250; frame++) {
    duel.tick(STEP, { steer: 1, boost: frame % 120 === 0 });
    if (duel.view.phase !== 'live') continue;
    for (const car of [duel.player, duel.rival]) {
      if (car.out) continue;
      const position = car.body.translation();
      assert.ok(Number.isFinite(position.x) && Number.isFinite(position.z));
      assert.ok((ringWall(position, car.yaw, car.spec)?.depth ?? 0) < 0.5);
    }
  }
});
