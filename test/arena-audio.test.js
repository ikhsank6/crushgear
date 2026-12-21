import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Sound } from '../src/audio.js';

function setup() {
  const sound = new Sound();
  const played = [];
  const param = () => ({
    setValueAtTime(value) { this.value = value; },
    setTargetAtTime(value) { this.value = value; },
    linearRampToValueAtTime(value) { this.value = value; },
    cancelScheduledValues() {},
  });
  sound.context = {
    state: 'running', currentTime: 1, destination: {},
    createGain: () => ({ gain: param(), connect() {} }),
    createBufferSource: () => ({
      playbackRate: param(),
      connect(target) { return target; },
      start() { played.push(this.buffer.id); },
      stop() { this.stopped = true; },
    }),
  };
  for (const id of ['arena_bgm', 'gear_motor', 'gear_grind', 'impact_heavy', 'clash_steel']) {
    sound.buffers.set(id, { id });
  }
  return { sound, played };
}

test('music continues through a special, stops on pause and respects mute independently of the motor', () => {
  const { sound, played } = setup();
  sound.updateArenaLoops({ active: true, grinding: true });
  const track = sound.loops.get('arena_bgm').source;
  const motor = sound.loops.get('gear_motor').source;
  const grind = sound.loops.get('gear_grind');
  sound.updateArenaLoops({ active: true });
  assert.equal(grind.strength, 0);
  sound.updateArenaLoops({ active: true, cutin: true });
  assert.equal(motor.stopped, true);
  assert.equal(grind.source.stopped, true);
  assert.equal(sound.loops.get('arena_bgm').source, track);
  sound.updateArenaLoops({ active: true });
  assert.equal(played.filter(id => id === 'arena_bgm').length, 1);
  sound.updateArenaLoops({ active: false });
  assert.equal(track.stopped, true);
  assert.equal(sound.loops.size, 0);
  sound.updateArenaLoops({ active: true, music: false });
  assert.deepEqual([...sound.loops.keys()], ['gear_motor']);
});

test('the metallic layer follows the same cooldown as the main impact', () => {
  const { sound, played } = setup();
  sound.play('impact', 1);
  sound.play('impact', 1);
  assert.deepEqual(played.sort(), ['clash_steel', 'impact_heavy']);
});
