import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group } from 'three';
import { BURST_TIME, DROP_HEIGHT, makeStageFx } from '../src/garage-stage.js';

const part = (fx, name) => fx.group.getObjectByName(name);

test('the garage stage glows in the colour of the chosen gear', () => {
  const fx = makeStageFx();
  fx.tint('#ff8851');
  const wanted = new Color('#ff8851').getHex();
  for (const name of ['orbit-inner', 'orbit-outer', 'sparks', 'burst']) {
    assert.equal(part(fx, name).material.color.getHex(), wanted, name);
  }
});

test('the orbit rings turn against each other and sparks rise', () => {
  const fx = makeStageFx();
  const sparks = part(fx, 'sparks').geometry.attributes.position;
  fx.pose(0.1, false);
  const before = sparks.getY(0);
  fx.pose(0.1, false);
  assert.ok(part(fx, 'orbit-inner').rotation.y > 0);
  assert.ok(part(fx, 'orbit-outer').rotation.y < 0);
  assert.notEqual(sparks.getY(0), before);
});

test('a new gear drops onto the stage with a ring burst that fades away', () => {
  const fx = makeStageFx();
  const gear = new Group();
  fx.enter();
  fx.pose(0.01, false, gear);
  assert.ok(gear.position.y > DROP_HEIGHT * 0.6, `starts above the stage, got ${gear.position.y}`);
  assert.equal(part(fx, 'burst').visible, false, 'the burst waits for the landing');
  for (let time = 0; time < 0.4; time += 1 / 60) fx.pose(1 / 60, false, gear);
  assert.equal(part(fx, 'burst').visible, true);
  for (let time = 0; time < BURST_TIME; time += 1 / 60) fx.pose(1 / 60, false, gear);
  assert.equal(part(fx, 'burst').visible, false);
  assert.equal(gear.position.y, 0);
});

test('with reduced motion the stage stays still and the gear does not drop', () => {
  const fx = makeStageFx();
  const gear = new Group();
  fx.enter();
  fx.pose(0.1, true, gear);
  assert.equal(gear.position.y, 0);
  assert.equal(part(fx, 'orbit-inner').rotation.y, 0);
  assert.equal(part(fx, 'sparks').visible, false);
  assert.equal(part(fx, 'burst').visible, false);
});
