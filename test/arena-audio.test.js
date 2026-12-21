import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { Sound, SOUND_FILES } from '../src/audio.js';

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

function mixer(volume) {
  const sound = new Sound();
  const started = [];
  sound.volume = volume;
  sound.context = {
    state: 'running', currentTime: 1, destination: {},
    createGain: () => {
      const gain = { setValueAtTime(value) { this.value = value; }, setTargetAtTime() {} };
      return { gain, connect() {} };
    },
    createBufferSource: () => ({
      playbackRate: { value: 1 },
      connect(node) { this.node = node; return node; },
      start(when, offset = 0) { started.push({ id: this.buffer.id, gain: this.node.gain.value, offset }); },
      stop() {},
    }),
  };
  return { sound, started };
}

test('loud and quiet hit samples are levelled against each other', () => {
  const hit = (kind, id, strength, volume = 0.55) => {
    const { sound, started } = mixer(volume);
    sound.buffers.set(id, { id });
    sound.play(kind, strength);
    return started.find(entry => entry.id === id).gain;
  };
  assert.ok(hit('wall', 'wall_1', 1) < hit('wall', 'wall_2', 1) * 0.6, 'wall_1 is 6 dB hotter on disk');
  assert.ok(hit('impact', 'impact_3', 0.7) < hit('impact', 'impact_1', 0.7) * 0.5, 'impact_3 is 9 dB hotter on disk');
  assert.ok(hit('impact', 'impact_heavy', 1) > hit('impact', 'impact_2', 0.7) * 1.8, 'a heavy hit lands clearly above a normal one');
  for (const id of ['impact_heavy', 'impact_1']) assert.ok(hit('impact', id, 1, 1) <= 1, `${id} stays within full scale`);
});

test('the friction loops have no dropout or fade that would be heard on every repeat', () => {
  for (const id of ['gear_motor', 'gear_grind']) {
    assert.match(SOUND_FILES[id], /\.wav$/, `${id} is wav, so the loop has no encoder padding`);
    const bytes = readFileSync(new URL(`../public/audio/${SOUND_FILES[id]}`, import.meta.url));
    const samples = new Int16Array(bytes.buffer.slice(bytes.byteOffset + 44, bytes.byteOffset + bytes.length));
    const rms = (from, to) => Math.sqrt(samples.subarray(from, to).reduce((sum, value) => sum + value * value, 0) / (to - from));
    const overall = rms(0, samples.length);
    for (let at = 0; at + 4410 <= samples.length; at += 4410) {
      const drop = 20 * Math.log10(rms(at, at + 4410) / overall);
      assert.ok(drop > -8, `${id} drops ${drop.toFixed(1)} dB at ${(at / 44100).toFixed(1)} s`);
    }
  }
});
