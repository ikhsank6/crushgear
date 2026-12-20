import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { gears, levels, SPIN, STEP } from '../src/config.js';
import { Duel, initPhysics } from '../src/game.js';
import { MOVES, pickMove } from '../src/moves.js';

before(initPhysics);

const idle = { steer: 0, boost: false };
const run = (duel, frames, input = idle) => { for (let frame = 0; frame < frames; frame++) duel.tick(STEP, input); };

function live(t, options) {
  const events = [];
  const duel = new Duel('nadi', 'genta', kind => events.push(kind), options);
  t.after(() => duel.free());
  run(duel, 181);
  return { duel, events };
}

// Taruh gear pemain menghadap dinding atas dan lawan jauh di bawah.
function aimAtWall(duel, speed) {
  duel.player.body.setTranslation({ x: 0, y: 0.35, z: 4.4 }, true);
  duel.rival.body.setTranslation({ x: -7, y: 0.35, z: -3 }, true);
  duel.player.yaw = 0;
  duel.player.launched = 0;
  duel.player.body.setLinvel({ x: 0, y: 0, z: speed }, true);
}

test('the three levels only change the computer side and normal is the ordinary game', () => {
  assert.deepEqual(Object.keys(levels), ['easy', 'normal', 'hard']);
  assert.deepEqual([levels.normal.power, levels.normal.weight, levels.normal.meter], [1, 1, 1]);
  for (const key of ['power', 'weight', 'meter']) {
    assert.ok(levels.easy[key] < 1 && levels.hard[key] > 1, key);
  }
  // Ambang lebih rendah berarti lebih sering mendorong dan menahan.
  for (const key of ['eager', 'guard']) {
    assert.ok(levels.easy[key] > levels.normal[key] && levels.normal[key] > levels.hard[key], key);
  }
});

test('a harder level hits the player harder and takes less back', t => {
  const clash = level => {
    const { duel } = live(t, { level });
    duel.player.body.setTranslation({ x: -2, y: 0.35, z: 0 }, true);
    duel.rival.body.setTranslation({ x: 2, y: 0.35, z: 0 }, true);
    duel.player.yaw = Math.PI / 2;
    duel.rival.yaw = -Math.PI / 2;
    for (const car of [duel.player, duel.rival]) {
      car.launched = 0;
      car.body.setRotation({ x: 0, y: Math.sin(car.yaw / 2), z: 0, w: Math.cos(car.yaw / 2) }, true);
    }
    duel.player.body.setLinvel({ x: 7, y: 0, z: 0 }, true);
    duel.rival.body.setLinvel({ x: -7, y: 0, z: 0 }, true);
    const meter = duel.rival.meter;
    for (let frame = 0; frame < 20 && !duel.player.hit; frame++) run(duel, 1);
    assert.ok(duel.player.hit > 0, 'no clash');
    const speed = car => Math.hypot(car.body.linvel().x, car.body.linvel().z);
    return { player: speed(duel.player), rival: speed(duel.rival), meter: duel.rival.meter - meter };
  };
  const easy = clash('easy');
  const hard = clash('hard');
  assert.ok(hard.player > easy.player, 'player ' + easy.player + ' -> ' + hard.player);
  assert.ok(hard.rival < easy.rival, 'rival ' + easy.rival + ' -> ' + hard.rival);
  assert.ok(hard.meter > easy.meter);
});

test('bumping the wall spins the gear a full turn without input', t => {
  const { duel, events } = live(t);
  aimAtWall(duel, 7);
  let turned = 0;
  let last = duel.player.yaw;
  let spun = false;
  for (let frame = 0; frame < 120; frame++) {
    run(duel, 1);
    const { yaw, spinning } = duel.view.player;
    spun ||= spinning;
    turned += Math.abs(Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last)));
    last = yaw;
    if (spun && !spinning) break;
  }
  assert.ok(spun, 'never spun');
  assert.ok(turned > 5, 'turned only ' + turned);
  assert.equal(duel.view.player.spinning, false);
  assert.ok(events.includes('spin'));
  assert.ok(SPIN.seconds <= 1.2, 'a spin must not stall the duel');
});

test('brushing the wall does not spin the gear', t => {
  const { duel, events } = live(t);
  aimAtWall(duel, SPIN.speed - 1);
  // Cukup untuk menyentuh dinding, belum cukup untuk menambah laju sampai berputar.
  run(duel, 6);
  assert.equal(events.includes('spin'), false);
});

test('gears open with a straight charge and then vary how they move', () => {
  const seen = new Set();
  for (let time = 0; time < 12; time += 0.1) {
    const move = pickMove(0, 0, 0, time);
    if (time < MOVES.opening) assert.equal(move, 'charge');
    seen.add(move);
  }
  assert.ok(seen.size >= 4, [...seen].join());
});

test('a different match seed plays out differently with nobody touching it', t => {
  const places = seed => {
    const { duel } = live(t, { seed });
    run(duel, 360);
    return duel.view.player.x + ',' + duel.view.player.z + ',' + duel.view.rival.x;
  };
  assert.equal(places(3), places(3));
  assert.notEqual(places(3), places(4));
  assert.ok(gears.nadi);
});
