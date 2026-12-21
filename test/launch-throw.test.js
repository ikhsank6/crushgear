import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LaunchThrow, THROW } from '../src/launch-throw.js';

function stage() {
  const thrower = new LaunchThrow(new THREE.Scene());
  thrower.setup('lincah', 'phoenix', true);
  const camera = new THREE.PerspectiveCamera(36, 1.7, 0.1, 120);
  camera.position.set(12, 26, 36);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const view = { phase: 'countdown', command: { stage: 'launch', progress: 0 },
    player: { x: -8, z: 2, yaw: 0 }, rival: { x: 8, z: -2, yaw: Math.PI } };
  const gear = [new THREE.Group(), new THREE.Group()];
  const landed = [];
  const at = (progress, calm = false) => {
    view.command.progress = progress;
    thrower.update(0.016, view, gear[0], gear[1], camera, calm, (x, z) => landed.push([x, z]));
  };
  return { thrower, camera, view, gear, landed, at };
}

test('the local gear is thrown from right in front of the camera', () => {
  for (const aspect of [1.7, 2.16, 0.9]) {
    const { camera, gear, at } = stage();
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    at(THROW.releaseAt - 0.01);
    const seen = gear[0].position.clone().project(camera);
    assert.ok(Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1, aspect + ': ' + seen.toArray());
    const near = camera.position.distanceTo(gear[0].position);
    assert.ok(near < 14 && camera.position.distanceTo(gear[1].position) > near * 3);
  }
});

test('both gears land on their spots once, then the effect is cleared', () => {
  const { thrower, view, gear, landed, at } = stage();
  for (const progress of [0, 0.2, 0.5, 0.8, 0.9, 1]) at(progress);
  assert.deepEqual(gear[0].position.toArray(), [-8, 0, 2]);
  assert.deepEqual(gear[1].position.toArray(), [8, 0, -2]);
  assert.deepEqual(landed, [[-8, 2], [8, -2]]);
  view.phase = 'live';
  at(1);
  assert.ok(!thrower.group.visible);
});

test('reduced motion leaves the gears where the arena put them', () => {
  const { gear, at } = stage();
  at(0.1, true);
  assert.deepEqual(gear[0].position.toArray(), [0, 0, 0]);
});
