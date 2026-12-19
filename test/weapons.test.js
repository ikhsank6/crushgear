import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Object3D } from 'three';
import { Graphics } from '../src/renderer.js';
import { REACH, moveWeapons, weaponNodes } from '../src/weapons.js';

function part(name, x = 0, z = 0) {
  const node = new Object3D();
  node.name = name;
  node.position.set(x, 0.3, z);
  return node;
}

// Sampel rapat satu siklus penuh untuk semua frekuensi yang dipakai.
const phases = Array.from({ length: 400 }, (_, i) => i * 0.1);

test('only weapon nodes are collected from a gear', () => {
  const model = new Group();
  for (const name of ['spin_left', 'thrust_sword', 'Molded armor', 'drill_main', 'saw_left', 'snap_right']) {
    model.add(part(name));
  }
  assert.deepEqual(weaponNodes(model).map(node => node.name), ['thrust_sword', 'drill_main', 'snap_right']);
});

test('a blade stabs forward and pulls back without drifting away', () => {
  const sword = part('thrust_sword', 0.1, 1.5);
  const seen = phases.map(phase => {
    moveWeapons([sword], phase);
    assert.deepEqual([sword.position.x, sword.position.y], [0.1, 0.3]);
    return sword.position.z - 1.5;
  });
  assert.ok(Math.max(...seen) > REACH.thrust * 0.95 && Math.min(...seen) < -REACH.thrust * 0.95);
  assert.ok(seen.every(offset => Math.abs(offset) <= REACH.thrust + 1e-9));
  moveWeapons([sword], 0);
  assert.equal(sword.position.z, 1.5);
});

test('drills turn around their own forward axis, mirrored left and right', () => {
  const [left, main, right] = [part('drill_left', -0.3, 1), part('drill_main', 0, 1), part('drill_right', 0.3, 1)];
  moveWeapons([left, main, right], 2);
  assert.ok(right.rotation.z > 1);
  assert.equal(left.rotation.z, -right.rotation.z);
  assert.equal(main.rotation.z, right.rotation.z);
  assert.deepEqual([main.rotation.x, main.rotation.y, main.position.z], [0, 0, 1]);
});

test('claws open outwards from their resting shape and close again', () => {
  const [left, right] = [part('snap_left', -0.25, 1), part('snap_right', 0.25, 1)];
  const seen = phases.map(phase => {
    moveWeapons([left, right], phase);
    assert.equal(left.rotation.y, -right.rotation.y);
    return right.rotation.y;
  });
  // Sudut tidak pernah negatif, supaya capit tidak menembus badan atau gergaji.
  assert.ok(seen.every(angle => angle >= 0 && angle <= REACH.snap + 1e-9));
  assert.ok(Math.max(...seen) > REACH.snap * 0.95);
  moveWeapons([left, right], 0);
  assert.equal(Math.abs(right.rotation.y), 0);
});

test('the renderer drives weapons with the same clock as the drums', () => {
  const rig = () => ({ spinners: [], saws: [], weapons: [part('thrust_lance', 0, 1)], stroke: 0 });
  const moving = { ...rig(), reducedMotion: false };
  Graphics.prototype.spin.call(moving, 1.5);
  Graphics.prototype.spin.call(moving, 1.5);
  assert.equal(moving.stroke, 3);
  assert.notEqual(moving.weapons[0].position.z, 1);
  const calm = { ...rig(), reducedMotion: true };
  Graphics.prototype.spin.call(calm, 1.5);
  assert.equal(calm.weapons[0].position.z, 1);
});
