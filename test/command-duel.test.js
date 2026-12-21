import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandDuel, COST } from '../src/command-duel.js';
import { gamepadCommands } from '../src/input.js';
import { STEP, gearIds } from '../src/config.js';
import { hudSnapshot } from '../src/hud.js';

function advance(duel, stage, limit = 420) {
  while (duel.stageName !== stage && limit-- > 0) duel.tick(STEP);
  assert.equal(duel.stageName, stage);
}

function opening() {
  const events = [];
  const duel = new CommandDuel('lincah', 'tyrex', kind => events.push(kind));
  advance(duel, 'choose');
  return { duel, events };
}

function reply(action) {
  const { duel } = opening();
  duel.command(2);
  advance(duel, 'choose');
  assert.equal(duel.defending, true);
  duel.rival.action = action;
  return duel;
}

test('command attacks consume TP once and damage lands after the moving approach', () => {
  const { duel, events } = opening();
  const old = hudSnapshot(duel.view);
  const x = duel.player.x;
  duel.tick(0.1);
  assert.notEqual(x, duel.player.x);
  assert.equal(duel.command('special'), false);
  assert.equal(duel.command('guard'), false);
  assert.ok(duel.command('spin'));
  assert.ok(duel.command(4));
  assert.equal(duel.command(1), false);
  assert.equal(duel.rival.hp, 100);
  assert.equal(duel.player.energy, old.energy - COST[3]);
  advance(duel, 'recover');
  assert.ok(duel.rival.hp < 100);
  assert.equal(events.filter(k => k === 'impact').length, 1);
  advance(duel, 'choose');
  assert.equal(duel.command(4), false);
  assert.ok(duel.command(1));
});

test('evading Dash separates the gears, Spin catches evasion and guard mitigates Spin', () => {
  const duel = reply('dash');
  duel.command('evade');
  for (let i = 0; i < 150 && duel.stageName !== 'choose'; i++) {
    duel.tick(STEP);
    assert.ok(Math.hypot(duel.player.x - duel.rival.x, duel.player.z - duel.rival.z) > 3);
  }
  assert.equal(duel.player.hp, 100);
  const guard = reply('spin');
  const miss = reply('spin');
  guard.command('guard');
  miss.command('evade');
  advance(guard, 'recover');
  advance(miss, 'recover');
  assert.ok(guard.player.hp > miss.player.hp);
  assert.ok(guard.player.hp < 100);
});

test('clash resolves a single timed press and does not reward repeated taps', () => {
  for (const frames of [3, 67]) {
    const duel = reply('dash');
    duel.command(2);
    advance(duel, 'clash');
    assert.equal(duel.view.inContact, true);
    for (let i = 0; i < frames; i++) duel.tick(STEP);
    assert.ok(duel.command('press'));
    assert.equal(duel.command('press'), false);
    advance(duel, 'recover');
    assert.equal(duel.view.inContact, false);
    assert.equal(duel.loser, frames === 67 ? 'rival' : 'player');
  }
});

test('special attack uses full BT and returns to movement with a single strike', () => {
  const { duel, events } = opening();
  duel.player.meter = 100;
  assert.ok(duel.command('special'));
  assert.equal(duel.player.meter, 0);
  assert.equal(duel.cutin.id, duel.player.id);
  advance(duel, 'recover');
  assert.equal(events.filter(k => k === 'strike').length, 1);
  assert.ok(duel.rival.hp < 70);
  assert.equal(duel.cutin, null);
  advance(duel, 'choose');
  assert.equal(duel.player.meter, 0);
});

test('time runs out in favor of the gear with greater HP', () => {
  const { duel } = opening();
  duel.remaining = STEP;
  duel.rival.hp = 88;
  duel.tick(STEP);
  assert.deepEqual(duel.rounds, [{ winner: 'player', reason: 'hp' }]);
});

test('every gear completes a match with finite poses and one final result', () => {
  for (const [index, id] of gearIds.entries()) {
    let finished = 0;
    const duel = new CommandDuel(id, gearIds[(index + 1) % gearIds.length], kind => {
      if (kind === 'finish') finished++;
    }, { seed: index * 77, level: 'hard' });
    for (let frame = 0; frame < 13000 && !finished; frame++) {
      if (duel.stageName === 'choose' && index > 0) {
        if (duel.player.meter === 100) duel.command('special');
        else if (duel.rival.action === 'special') duel.command('guard');
        else if (!duel.command(3)) duel.command(1);
      }
      if (duel.stageName === 'clash' && duel.age > 1.1) duel.command('press');
      duel.tick(STEP);
      for (const car of [duel.player, duel.rival]) {
        assert.ok(Number.isFinite(car.x + car.z + car.lift + car.yaw + car.roll));
        assert.ok(car.hp >= 0 && car.hp <= 100 && car.energy >= 0);
      }
    }
    duel.tick(0.1);
    assert.equal(finished, 1);
    assert.equal(duel.score.outcome, index === 0 ? 'loss' : 'win');
  }
});

test('standard gamepad maps the directional controls, face buttons and shoulder button', () => {
  for (const [button, key] of [[0, 2], [1, 1], [2, 3], [3, 4], [5, 'special'], [9, 'pause'], [14, 'guard'], [15, 'evade']]) {
    const pad = { axes: [0, -0.8], buttons: { [button]: { pressed: true } } };
    assert.deepEqual([...gamepadCommands(pad)], ['dash', key]);
  }
});

test('Spin accelerates into contact and keeps rotating around a stable contact axis', () => {
  for (const level of [1, 2, 3, 4]) {
    const duel = reply('spin');
    duel.command('spin');
    duel.command(level);
    assert.ok(duel.duration < 0.8);
    while (duel.stageName === 'rush') duel.tick(Math.min(STEP, duel.duration - duel.age));
    assert.equal(duel.stageName, 'clash');
    const turns = (duel.player.yaw - duel.player.heading) / (2 * Math.PI);
    assert.ok(Math.abs(turns - (level >= 3 ? 3 : 2)) < 1e-6);
    const initial = duel.player.yaw;
    const rival = duel.rival.yaw;
    for (let i = 0; i < 30; i++) {
      duel.tick(STEP);
      const { contact, player, rival } = duel.view;
      const gap = Math.hypot(player.x - rival.x, player.z - rival.z);
      assert.ok(gap > 3 && gap < 5);
      assert.ok(Math.hypot(player.x - contact.x, player.z - contact.z) <= 2.3);
    }
    assert.ok(duel.player.yaw - initial > 2 * Math.PI);
    assert.ok(duel.rival.yaw - rival < -2 * Math.PI);
  }
});

test('command orbit covers a wider track and moves between 60 Hz frames', () => {
  const { duel } = opening();
  let distance = 0;
  const xs = [], zs = [];
  for (let i = 0; i < 350; i++) {
    const { x, z } = duel.player;
    duel.tick(STEP / 2);
    const step = Math.hypot(x - duel.player.x, z - duel.player.z);
    assert.ok(step > 0);
    distance += step;
    xs.push(x);
    zs.push(z);
  }
  assert.ok(distance > 36);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 20);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 11);
});

test('a partial Spin leaves the clash without snapping when the landing heading wraps', () => {
  for (let i = 0; i < 48; i++) {
    const duel = reply('dash');
    duel.angle = i * Math.PI / 24;
    duel.circle(0);
    duel.command('spin');
    duel.command(3);
    advance(duel, 'clash');
    for (let step = 0; step < i; step++) duel.tick(STEP);
    duel.command('press');
    advance(duel, 'recover');
    for (let step = 0; step < 60 && duel.stageName === 'recover'; step++) {
      const yaw = duel.player.yaw;
      duel.tick(STEP);
      const delta = duel.player.yaw - yaw;
      assert.ok(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < 0.7);
    }
    assert.equal(duel.stageName, 'choose');
    assert.equal(duel.player.spinTrail, 0);
  }
});
