import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { RING } from '../src/config.js';
import { RIPPLE_TIME, makeArenaFx } from '../src/arena-fx.js';

const part = (fx, name) => fx.group.getObjectByName(name);
const age = fx => part(fx, 'ring-light').material.uniforms.hit.value.z;

test('the arena lights follow the ring wall and the floor stays inside it', () => {
  const fx = makeArenaFx();
  const rim = new Box3().setFromObject(part(fx, 'rim-light'));
  assert.ok(Math.abs(rim.max.x - (RING.halfStraight + RING.radius)) < 0.6, `rim x ${rim.max.x}`);
  assert.ok(Math.abs(rim.max.z - RING.radius) < 0.6, `rim z ${rim.max.z}`);
  const floor = new Box3().setFromObject(part(fx, 'ring-light'));
  assert.ok(floor.max.y < 0.1 && floor.max.x <= RING.halfStraight + RING.radius + 1e-6);
});

test('a hit sends a ripple from where it happened and then fades', () => {
  const fx = makeArenaFx();
  fx.hit({ x: 3, z: -2, strength: 0.8 });
  fx.pose(0.1, {});
  const hit = part(fx, 'ring-light').material.uniforms.hit.value;
  assert.deepEqual([hit.x, hit.y], [3, -2]);
  assert.ok(Math.abs(age(fx) - 0.1) < 1e-6);
  assert.equal(part(fx, 'rim-light').material.uniforms.hit.value, hit, 'the wall flashes at the same spot');
  for (let time = 0; time < RIPPLE_TIME; time += 0.05) fx.pose(0.05, {});
  assert.ok(age(fx) >= RIPPLE_TIME);
});

test('the arena dims during a jurus cut-in and holds still with reduced motion', () => {
  const fx = makeArenaFx();
  fx.pose(0.2, { dim: 0.35 });
  const { time, dim } = part(fx, 'ring-light').material.uniforms;
  assert.equal(dim.value, 0.35);
  assert.ok(time.value > 0);

  const still = makeArenaFx();
  still.hit({ x: 1, z: 1, strength: 1 });
  still.pose(0.2, { calm: true });
  assert.equal(part(still, 'ring-light').material.uniforms.time.value, 0);
  assert.ok(age(still) >= RIPPLE_TIME, 'no ripple');
  assert.equal(part(still, 'camera-flashes').visible, false);
});
