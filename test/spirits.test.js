import assert from 'node:assert/strict';
import './spirit-library.js';
import { test } from 'node:test';
import { Scene, Vector3 } from 'three';
import { spirits, SUMMON } from '../src/jurus.js';
import { SPIRIT_FADE, Spirits } from '../src/spirits.js';
import { gears } from '../src/config.js';

const total = SUMMON.rise + SUMMON.strike;

test('Skyfang calls a knight who carries a sword and a shield', () => {
  assert.equal(spirits.lincah.kind, 'sword');
  assert.match(spirits.lincah.name, /^Ksatria/);
  assert.match(spirits.lincah.effect, /perisai.*pedang|pedang.*perisai/i);

  const scene = new Scene();
  const summon = new Spirits(scene);
  summon.summon(spirits.lincah.kind, '#61b5ff', { x: -2, z: 0 }, { x: 4, z: 0 });
  const [sword, tip, shield] = ['sword', 'sword-tip', 'shield'].map(name => scene.getObjectByName(name));
  assert.ok(sword && tip && shield);
  const world = object => {
    scene.updateMatrixWorld(true);
    return object.getWorldPosition(new Vector3());
  };

  // Saat bersiap: pedang terangkat tinggi, perisai tegak menghadap lawan di depan badan.
  summon.pose(SUMMON.rise);
  const raised = world(tip).y;
  const facing = new Vector3(0, 0, 1).applyQuaternion(shield.getWorldQuaternion(shield.quaternion.clone()));
  assert.ok(facing.x > 0.9 && Math.abs(facing.y) < 0.3, 'shield faces ' + facing.toArray());
  assert.ok(world(shield).x > summon.knight.root.position.x);

  // Saat menyerang: pedang menebas turun.
  summon.pose(total);
  assert.ok(raised - world(tip).y > 3, 'sword drop ' + (raised - world(tip).y));
});

test('Black Skyfang calls a knight with two swords that cross at the strike', () => {
  const id = 'black-skyfang';
  const summon = new Spirits(new Scene());
  summon.summon(spirits[id].kind, gears[id].color, { x: 0, z: 0 }, { x: 0, z: 6 });
  const { offhand, sword } = summon.knight;
  const tip = blade => blade.getObjectByName('sword-tip').getWorldPosition(new Vector3());
  summon.pose(SUMMON.rise);
  assert.ok(tip(offhand).x < 0 && tip(sword).x > 0);
  summon.pose(total);
  assert.ok(tip(offhand).x > 0 && tip(sword).x < 0);
  assert.equal(summon.impact.getObjectByName('slash').children.length, 2);
  summon.clear();
});

test('Vortex calls a dragon that coils up and dives onto the rival', () => {
  assert.equal(spirits.genta.kind, 'dragon');
  assert.match(spirits.genta.name, /^Naga/);

  const summon = new Spirits(new Scene());
  summon.summon(spirits.genta.kind, '#c99bff', { x: -2, z: 0 }, { x: 4, z: 0 });
  assert.ok(!summon.knight && summon.dragon.segments.length > 20);
  const { head } = summon.dragon;

  summon.pose(SUMMON.rise);
  assert.ok(head.position.y > 3, 'head height ' + head.position.y);
  summon.pose(total);
  assert.ok(Math.hypot(head.position.x - 4, head.position.z) < 2.5, 'head ' + head.position.toArray());
  assert.ok(summon.impact.visible);
  summon.clear();
  assert.ok(!summon.dragon);
});

test('Raijin calls a bull that lowers its horns, charges through the rival and tosses them', () => {
  assert.match(spirits.nadi.name, /^Banteng/);
  // Badai petir tetap bagian dari jurus ini.
  assert.equal(spirits.nadi.kind, 'thunder');

  const scene = new Scene();
  const summon = new Spirits(scene);
  summon.summon(spirits.nadi.kind, '#ffc526', { x: -2, z: 0 }, { x: 4, z: 0 });
  assert.ok(summon.bull && summon.storm && !summon.knight);
  const horn = scene.getObjectByName('horn-tip');
  const reach = () => {
    scene.updateMatrixWorld(true);
    return horn.getWorldPosition(new Vector3()).x;
  };

  summon.pose(SUMMON.rise);
  const start = reach();
  assert.ok(start < 2, 'starts near its caller, horn x ' + start);

  summon.pose(SUMMON.rise + SUMMON.strike * 0.7);
  assert.ok(summon.bull.head.rotation.x > 0.3, 'head down while charging');

  summon.pose(total);
  assert.ok(Math.abs(reach() - 4) < 2, 'horns reach the rival, x ' + reach());
  assert.ok(summon.bull.head.rotation.x < 0.1, 'head tosses up on impact');
  summon.clear();
  assert.ok(!summon.bull && scene.children.length === 0);
});

test('Onyx calls a black dragon out of black mist and opens a black hole on the rival', () => {
  assert.equal(spirits.onyx.kind, 'blackdragon');
  assert.match(spirits.onyx.name, /^Naga Hitam/);
  assert.equal(gears.onyx.jurus, 'Lubang Hitam');

  const scene = new Scene();
  const summon = new Spirits(scene);
  summon.summon(spirits.onyx.kind, gears.onyx.color, { x: -4, z: 0 }, { x: 4, z: 0 });
  const { head, segments, claws } = summon.blackDragon;
  assert.ok(segments.length > 20);
  assert.equal(claws.length, 4);
  const hole = scene.getObjectByName('black-hole');
  const mist = scene.getObjectByName('black-mist');

  // Kabut muncul lebih dulu, lubangnya belum ada.
  summon.pose(0.3);
  assert.ok(mist.visible && !hole.visible);
  assert.equal(summon.pull.lift, 0);
  summon.pose(SUMMON.rise);
  assert.ok(head.position.y > 3, 'head height ' + head.position.y);

  // Menjelang serangan lubang hitam penuh di atas lawan dan menyedot gearnya.
  summon.pose(total - 0.1);
  assert.ok(hole.visible && hole.scale.x > 0.9, 'hole scale ' + hole.scale.x);
  assert.ok(Math.hypot(hole.position.x - 4, hole.position.z) < 0.1);
  assert.ok(summon.pull.lift > 0.7 && summon.pull.turn > 6, JSON.stringify(summon.pull));
  assert.ok(Math.hypot(head.position.x - 4, head.position.z) < 5, 'head ' + head.position.toArray());

  // Setelah hantaman lubangnya runtuh dan lawan dilepas.
  summon.pose(total + 0.4);
  assert.ok(!hole.visible);
  assert.equal(summon.pull.lift, 0);
  assert.equal(summon.pull.turn, 0);

  assert.equal(summon.pose(total + SPIRIT_FADE + 0.1), false);
  assert.equal(scene.children.length, 0);
});

test('with reduced motion the black hole neither lifts nor spins the rival', () => {
  const summon = new Spirits(new Scene());
  summon.summon('blackdragon', gears.onyx.color, { x: -4, z: 0 }, { x: 4, z: 0 });
  summon.pose(total - 0.1, true);
  assert.equal(summon.pull.lift, 0);
  assert.equal(summon.pull.turn, 0);
  summon.clear();
  assert.equal(summon.pull.lift, 0);
});

test('the black dragon circles behind the black hole whichever side Onyx attacks from', () => {
  // Kamera jurus selalu di sisi z positif, jadi puncak serangan harus lewat di sisi seberangnya.
  for (const [caster, victim] of [[-4, 4], [4, -4]]) {
    const summon = new Spirits(new Scene());
    summon.summon('blackdragon', gears.onyx.color, { x: caster, z: 0 }, { x: victim, z: 0 });
    const { path, length, apex, hit } = summon.marks;
    // Titik jalur serang yang tepat sejajar dengan lubang hitam.
    const beside = Array.from({ length: 200 }, (_, i) => path.getPointAt((apex + (hit - apex) * i / 199) / length))
      .reduce((best, point) => (Math.abs(point.x - victim) < Math.abs(best.x - victim) ? point : best));
    assert.ok(beside.z < -3, `caster at x=${caster}: z ${beside.z}`);
    summon.clear();
  }
});
