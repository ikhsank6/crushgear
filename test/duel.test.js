import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { gears, STEP } from '../src/config.js';
import { Duel, initPhysics } from '../src/game.js';
import { matchResult, outsideArena, roundResult } from '../src/rules.js';

before(initPhysics);

test('ring-out requires the entire oriented body to leave the arena', () => {
  const car = { halfWidth: 0.98, rear: 1.24, front: 1.72 };
  assert.equal(outsideArena({ x: 0, z: 11.5 }, 0, car), false);
  assert.equal(outsideArena({ x: 0, z: 12.1 }, 0, car), true);
  assert.equal(outsideArena({ x: 0, z: 11.9 }, Math.PI / 2, car), true);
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
  duel.tick(STEP, { drive: 1, steer: 0, boost: true });
  assert.equal(duel.view.player.energy, 62);
  for (let frame = 0; frame < 100; frame++) duel.tick(STEP, { drive: 1, steer: 0, boost: true });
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
