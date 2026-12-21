import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { ARENA_SCALE } from '../src/command-motion.js';
import { RING } from '../src/config.js';
import { SUMMON } from '../src/jurus.js';
import { Graphics } from '../src/renderer.js';
import { castWidth } from '../src/rush.js';

function scene(scale, clientWidth, clientHeight) {
  const graphics = Object.create(Graphics.prototype);
  graphics.canvas = { clientWidth, clientHeight };
  graphics.arena = { scale: { x: scale } };
  graphics.cutCamera = new PerspectiveCamera(46, 1, .1, 200);
  graphics.battleCamera = new PerspectiveCamera();
  return graphics;
}

test('both casters stay clear of hangar panels and floodlights throughout the cut-in', () => {
  const strike = SUMMON.rush + SUMMON.rise;
  for (const scale of [1, ARENA_SCALE]) {
    const radius = (x, z) => Math.hypot(Math.max(0, Math.abs(x) / scale - RING.halfStraight), z / scale);
    for (const [width, height] of [[1280, 720], [844, 390], [390, 844]]) {
      const graphics = scene(scale, width, height);
      for (const [ax, az, bx, bz] of [[-10, 0, 10, 0], [8, 3, 5, 3], [-8, -4, 7, 4], [0, -6, 0, 6], [2, 1, 2, 1]]) {
        const player = { x: ax * scale, z: az * scale };
        const rival = { x: bx * scale, z: bz * scale };
        for (const side of ['player', 'rival']) {
          for (const time of [.5, SUMMON.rush, strike - .1, strike, strike + .1, strike + .25, strike + .5]) {
            const phase = time < SUMMON.rush ? 'rush' : time < strike ? 'summon' : 'strike';
            const camera = graphics.frameCutin(0, { player, rival, cutin: { side, phase, time } });
            const eye = camera.position;
            assert.ok(radius(eye.x, eye.z) < 14, 'camera outside the hangar');
            camera.updateMatrixWorld();
            for (const gear of [player, rival]) {
              const atLight = new Vector3(gear.x, 0, gear.z).lerp(eye, 1.73 / eye.y);
              assert.ok(radius(atLight.x, atLight.z) < RING.radius + .2, 'foreground lamp in sightline');
              if (phase === 'rush' || time > strike + .35) {
                const point = new Vector3(gear.x, .5, gear.z).project(camera);
                const left = phase === 'rush' ? 2 * castWidth(width, height) / width - 1 : -1;
                assert.ok(point.x > left && point.x < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1,
                  'gear clipped or behind the pilot');
              }
            }
          }
        }
      }
    }
  }
});

test('ordinary play and reduced motion keep the battle camera', () => {
  const graphics = scene(1, 1280, 720);
  assert.equal(graphics.frameCutin(0, {}), graphics.battleCamera);
  graphics.reducedMotion = true;
  assert.equal(graphics.frameCutin(0, { cutin: { phase: 'rush' } }), graphics.battleCamera);
});
