import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene, Vector3 } from 'three';
import { spirits, SUMMON } from '../src/jurus.js';
import { Spirits } from '../src/spirits.js';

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
