import assert from 'node:assert/strict';
import test from 'node:test';
import { castWidth, joltPose, RUSH, rushPose } from '../src/rush.js';

test('the attacker pulls back, dashes into the rival, then returns to its spot', () => {
  const reach = 3;
  assert.ok(Math.abs(rushPose(0, reach).along) < 0.001);
  assert.ok(rushPose(RUSH.windup, reach).along < -0.5, 'no wind-up');
  assert.ok(Math.abs(rushPose(RUSH.contact, reach).along - reach) < 0.001, 'the dash never reaches the rival');
  assert.ok(rushPose((RUSH.contact + 1) / 2, reach).lift > 0.3, 'no rebound hop');
  const end = rushPose(1, reach);
  for (const value of [end.along, end.lift, end.pitch, end.aim]) assert.ok(Math.abs(value) < 0.001);
  assert.equal(rushPose((RUSH.windup + RUSH.contact) / 2, reach).aim, 1, 'the gear does not face its target');
});

test('gears that already touch still show the attack', () => {
  assert.ok(rushPose(RUSH.windup, 0).along < -0.5);
});

test('the rival only jolts once the blow lands, then settles', () => {
  assert.equal(joltPose(RUSH.contact - 0.01).along, 0);
  assert.ok(joltPose(RUSH.contact + 0.15).along > 0.4);
  assert.ok(Math.abs(joltPose(1).along) < 0.001);
});

test('on wide screens the pilot takes a side column and leaves the rest to the action', () => {
  assert.equal(Math.round(castWidth(844, 390)), 236);
  assert.equal(castWidth(1512, 827), 380, 'the column keeps growing on a big screen');
  assert.equal(castWidth(560, 400), 170);
  assert.equal(castWidth(390, 664), 0, 'portrait has no side column');
});
