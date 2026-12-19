import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { Sound } from '../src/audio.js';
import { CLASH, EJECT, gearIds, gears, JURUS, PRESSURE, STEP } from '../src/config.js';
import { Duel, initPhysics } from '../src/game.js';
import { bounceOffWall, isEjected, knockbackSpeed, matchResult, meterGain, ringPressure, ringWall, roundResult } from '../src/rules.js';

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

test('only leaving the ring decides a round', () => {
  assert.equal(roundResult({}, {}, 10), null);
  assert.deepEqual(roundResult({ out: true }, {}, 10), { winner: 'rival', reason: 'ringout' });
  assert.deepEqual(roundResult({}, { out: true }, 10), { winner: 'player', reason: 'ringout' });
  assert.deepEqual(roundResult({ out: true }, { out: true }, 10), { winner: 'draw', reason: 'simultaneous' });
  assert.deepEqual(roundResult({}, {}, 0), { winner: 'draw', reason: 'timeout' });
});

test('the wall weakens as the round goes on', () => {
  assert.equal(ringPressure(0), 0);
  assert.equal(ringPressure(PRESSURE.start), 0);
  assert.equal(ringPressure(PRESSURE.full), 1);
  assert.equal(ringPressure(PRESSURE.full + 10), 1);
  assert.equal(isEjected(EJECT.lateSpeed, 0.1, 0), false);
  assert.equal(isEjected(EJECT.lateSpeed, 0.1, 1), true);
});

test('rounds end by ring-out even when nobody touches the controls', t => {
  const reasons = [];
  for (const player of gearIds) {
    for (const rival of gearIds.filter(id => id !== player)) {
      const duel = new Duel(player, rival, () => {});
      t.after(() => duel.free());
      run(duel, 12000);
      reasons.push(...duel.rounds.map(round => round.reason));
    }
  }
  const ringouts = reasons.filter(reason => reason === 'ringout').length;
  assert.ok(ringouts >= reasons.length * 0.85, reasons.join());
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
  assert.ok(duel.view.player.meter > 0);
  assert.ok(duel.view.rival.meter > 0);
  assert.equal('hp' in duel.view.player, false);
  assert.ok(duel.view.player.energy > 62);
});

test('a live duel can play through every round and produces one finish event', t => {
  const events = [];
  const duel = new Duel('nadi', 'lincah', event => events.push(event));
  t.after(() => duel.free());
  for (let frame = 0; frame < 12000; frame++) duel.tick(STEP);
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
  // 24 frame: sebelum kedua gear sempat bertemu dan terpental balik.
  run(duel, 24);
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
  for (let frame = 0; frame < 12000; frame++) {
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

test('knockback, meter and ejection thresholds', () => {
  assert.ok(Math.abs(knockbackSpeed(14, 1, false) - 11.4 * CLASH.knock) < 0.001);
  assert.equal(knockbackSpeed(2.6, 1, false), 0);
  assert.equal(knockbackSpeed(30, 1, true), 16);
  assert.equal(meterGain(10), CLASH.meter + 10);
  assert.equal(meterGain(100), 40);
  assert.equal(isEjected(EJECT.speed, 0.1), true);
  assert.equal(isEjected(EJECT.speed - 0.1, 0.1), false);
  assert.equal(isEjected(EJECT.speed + 4, 0), false);
});

test('holding the jurus button fires it once, even across a pause in frames', t => {
  const events = [];
  const duel = new Duel('lincah', 'genta', kind => events.push(kind));
  t.after(() => duel.free());
  run(duel, 180);
  const special = { steer: 0, boost: false, special: true };
  run(duel, 1, special);
  assert.equal(events.includes('jurus'), false, 'fired with an empty meter');
  run(duel, 1);
  duel.player.meter = 100;
  run(duel, 3, special);
  assert.equal(events.filter(kind => kind === 'jurus').length, 1);
  assert.equal(duel.player.meter, 0);
  duel.player.meter = 100;
  run(duel, 120, special);
  assert.equal(events.filter(kind => kind === 'jurus').length, 1, 'held button fired again');
});

test('a hard hit into the wall throws the gear out of the ring', t => {
  const duel = new Duel('lincah', 'genta', () => {});
  t.after(() => duel.free());
  run(duel, 180);
  duel.player.body.setTranslation({ x: -8, y: 0.35, z: 0 }, true);
  duel.rival.body.setTranslation({ x: 0, y: 0.35, z: 4.8 }, true);
  duel.rival.yaw = 0;
  duel.rival.body.setLinvel({ x: 0, y: 0, z: EJECT.speed + 2 }, true);
  duel.rival.launched = 0.35;
  run(duel, 1);
  assert.deepEqual(duel.rounds[0], { winner: 'player', reason: 'ringout' });
  assert.ok(duel.view.rival.flingZ > 0.9);
});

test('driving into the wall alone never throws a gear out', t => {
  const duel = new Duel('lincah', 'genta', () => {});
  t.after(() => duel.free());
  run(duel, 180);
  duel.rival.body.setTranslation({ x: 0, y: 0.35, z: 4.8 }, true);
  duel.rival.yaw = 0;
  duel.rival.body.setLinvel({ x: 0, y: 0, z: 12 }, true);
  run(duel, 1);
  assert.equal(duel.rounds.length, 0);
});

test('the gear charging harder into a clash is thrown back less', t => {
  const duel = new Duel('nadi', 'nadi', () => {});
  t.after(() => duel.free());
  run(duel, 180);
  duel.player.body.setTranslation({ x: -2.05, y: 0.35, z: 0 }, true);
  duel.rival.body.setTranslation({ x: 2.05, y: 0.35, z: 0 }, true);
  duel.player.yaw = Math.PI / 2;
  duel.rival.yaw = -Math.PI / 2;
  duel.player.body.setLinvel({ x: 7, y: 0, z: 0 }, true);
  duel.rival.body.setLinvel({ x: -1, y: 0, z: 0 }, true);
  run(duel, 1);
  const speed = car => Math.hypot(car.body.linvel().x, car.body.linvel().z);
  assert.ok(duel.rival.meter > 0, 'no clash happened');
  assert.ok(speed(duel.player) < speed(duel.rival) * 0.7, speed(duel.player) + ' vs ' + speed(duel.rival));
});

const special = { steer: 0, boost: false, special: true };
const place = (car, x, z, yaw) => {
  car.body.setTranslation({ x, y: 0.35, z }, true);
  car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  car.yaw = yaw;
};

test('every gear has its own jurus name', () => {
  assert.equal(new Set(gearIds.map(id => gears[id].jurus)).size, gearIds.length);
});

test('a jurus freezes the duel for its cut-in, then charges at the opponent', t => {
  const events = [];
  const duel = new Duel('lincah', 'genta', (kind, data) => events.push([kind, data]));
  t.after(() => duel.free());
  run(duel, 180);
  place(duel.player, -6, 0, 0);
  place(duel.rival, 6, 0, -Math.PI / 2);
  duel.player.meter = 100;
  run(duel, 1, special);
  assert.deepEqual(events.at(-1), ['jurus', { side: 'player', id: 'lincah' }]);
  assert.deepEqual(duel.view.cutin, { side: 'player', id: 'lincah' });
  const before = { ...duel.view.player };
  const clock = duel.view.remaining;
  run(duel, 30);
  assert.equal(duel.view.player.x, before.x, 'moved during the cut-in');
  assert.equal(duel.view.remaining, clock, 'the clock ran during the cut-in');
  run(duel, Math.ceil(JURUS.cutin / STEP) - 30 + 3);
  assert.equal(duel.view.cutin, null);
  assert.ok(duel.player.body.linvel().x > JURUS.dash * 0.9, 'not charging: ' + duel.player.body.linvel().x);
});

test('a jurus hit blows the victim away while the attacker holds its ground', t => {
  const hits = [];
  const duel = new Duel('nadi', 'nadi', (kind, data) => { if (kind === 'impact') hits.push(data); });
  t.after(() => duel.free());
  run(duel, 180);
  place(duel.player, -3, 0, Math.PI / 2);
  place(duel.rival, 2, 0, -Math.PI / 2);
  duel.player.meter = 100;
  run(duel, 1, special);
  for (let frame = 0; frame < 200 && !hits.length; frame++) run(duel, 1);
  assert.equal(hits[0].jurus, 'player');
  const speed = car => Math.hypot(car.body.linvel().x, car.body.linvel().z);
  assert.ok(speed(duel.rival) > 10, 'victim speed ' + speed(duel.rival));
  assert.ok(speed(duel.player) <= 3.5, 'attacker speed ' + speed(duel.player));
});
