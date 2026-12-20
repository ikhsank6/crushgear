import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Group, Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Graphics } from '../src/renderer.js';
import { GARAGE_SPIN_RATE, REACH, moveWeapons, weaponNodes } from '../src/weapons.js';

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

test('Tyrex cutters advance over the jaw, turn under the nose and loop without a jump', async () => {
  const file = await readFile(new URL('../public/models/tyrex.glb', import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '',
  );
  scene.animations = animations;
  const gear = scene.clone();
  const weapons = weaponNodes(new Group().add(gear));
  const links = gear.children.filter(node => node.name.startsWith('chain_'));
  assert.equal(links.length, 20);
  const start = links.map(link => link.position.clone());
  const cycle = animations.find(clip => clip.name === 'chain_jaw').duration * GARAGE_SPIN_RATE;
  const upper = gear.getObjectByName('chain_03');
  const lower = gear.getObjectByName('chain_13');
  const top = upper.position.clone(), bottom = lower.position.clone();
  moveWeapons(weapons, cycle / 20);
  assert.ok(upper.position.z > top.z + 0.09 && lower.position.z < bottom.z - 0.09);
  moveWeapons(weapons, cycle / 2);
  assert.ok(upper.position.distanceTo(bottom) < 0.001);
  assert.ok(upper.quaternion.angleTo(scene.getObjectByName(upper.name).quaternion) > 3);

  moveWeapons(weapons, 0);
  const previous = start.map(point => point.clone());
  for (let frame = 1; frame <= 96; frame++) {
    moveWeapons(weapons, frame / 96 * cycle);
    links.forEach(({ position }, i) => {
      const step = previous[i].distanceTo(position);
      assert.ok(step > 0.02 && step < 0.025, 'unexpected chain step ' + step);
      previous[i].copy(position);
    });
  }
  assert.ok(links.every((link, i) => link.position.distanceTo(start[i]) < 0.0001));
  assert.ok(scene.getObjectByName(upper.name).position.equals(top), 'the source model stays at rest');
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
