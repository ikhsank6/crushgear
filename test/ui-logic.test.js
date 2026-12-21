import assert from 'node:assert/strict';
import './spirit-library.js';
import { test } from 'node:test';
import { announcement, hudSnapshot, sameSnapshot, stepGear } from '../src/hud.js';
import { SOUND_FILES, SOUND_IDS, Sound } from '../src/audio.js';
import { readInput } from '../src/input.js';
import { createLoop } from '../src/loop.js';
import { OPENING, OpeningShow, openingPose, pickOpeningRival } from '../src/opening.js';
import { THROW, throwArc } from '../src/launch-throw.js';
import { battleFrame, flingPose, Graphics, makeStadium, trimAbove } from '../src/renderer.js';
import { BufferAttribute, BufferGeometry, Group, Scene } from 'three';
import { SUMMON, spirits as guardians } from '../src/jurus.js';
import { gearIds, gears } from '../src/config.js';
import { JurusEffects } from '../src/effects.js';
import { Spirits } from '../src/spirits.js';
import { createResultSaver } from '../src/results.js';
import { enterLandscape } from '../src/fullscreen.js';
import { readFileSync } from 'node:fs';

const noTouch = { pointer: null, boostPointer: null, x: 0, y: 0 };

test('keyboard and touch map to the same input shape', () => {
  assert.deepEqual(readInput(new Set(['KeyW', 'KeyA']), noTouch), { steer: 1, boost: false, special: false });
  assert.deepEqual(readInput(new Set(), { pointer: 1, boostPointer: 2, x: 0.5, y: -1 }),
    { steer: -0.5, boost: true, special: false });
  assert.equal(readInput(new Set(['KeyE']), noTouch).special, true);
  assert.equal(readInput(new Set(), { ...noTouch, specialPointer: 3 }).special, true);
});

test('the hud snapshot only changes when what is displayed changes', () => {
  const view = energy => ({ player: { energy, meter: 40.5 }, rival: { energy: 100, meter: 12.9 }, remaining: 44.5,
    round: 1, pressure: 0, score: { player: 0, rival: 0 }, rounds: [], phase: 'live', countdown: 1 });
  const snapshot = hudSnapshot(view(61.2));
  assert.equal(snapshot.energy, 62);
  assert.equal(snapshot.meter, 40);
  assert.equal(snapshot.rivalMeter, 12);
  assert.equal(snapshot.seconds, 45);
  assert.equal(snapshot.weakWall, false);
  assert.equal(snapshot.cutinSide, null);
  assert.equal(hudSnapshot({ ...view(50), cutin: { side: 'rival', id: 'genta' } }).cutinId, 'genta');
  assert.equal(snapshot.lastWinner, null);
  assert.equal('playerHp' in snapshot, false);
  assert.equal(sameSnapshot(snapshot, hudSnapshot(view(61.9))), true);
  assert.equal(sameSnapshot(snapshot, hudSnapshot(view(60.9))), false);
  assert.equal(sameSnapshot(null, snapshot), false);
  assert.equal(hudSnapshot({ ...view(50), pressure: 0.6 }).weakWall, true);
});

test('a failed save stays pending and succeeds on retry', async () => {
  let fail = true;
  const saver = createResultSaver(async () => { if (fail) throw new Error('blocked'); });
  assert.equal(await saver.persist({ matchId: 'a' }), false);
  assert.equal(saver.pending.size, 1);
  fail = false;
  await saver.retryAll();
  assert.equal(saver.pending.size, 0);
});

test('queued writes run in order even after one fails', async () => {
  const done = [];
  const saver = createResultSaver(async () => {});
  const first = saver.enqueue(async () => { throw new Error('nope'); });
  const second = saver.enqueue(async () => done.push('second'));
  await assert.rejects(first);
  await second;
  assert.deepEqual(done, ['second']);
});

test('starting the loop twice schedules one frame chain', () => {
  const queued = [];
  const seen = [];
  const loop = createLoop(seconds => seen.push(seconds), next => queued.push(next));
  loop.start();
  loop.start();
  assert.equal(queued.length, 1);
  queued.shift()(1000);
  queued.shift()(1500);
  assert.equal(queued.length, 1);
  assert.deepEqual(seen, [0, 0.1]);
  loop.reset();
  queued.shift()(9000);
  assert.equal(seen.at(-1), 0);
});

test('the hud says when the jurus is ready', () => {
  const car = meter => ({ energy: 100, meter });
  const view = meter => ({ player: car(meter), rival: car(0), remaining: 45, round: 1,
    score: { player: 0, rival: 0 }, rounds: [], phase: 'live', countdown: 1 });
  assert.equal(hudSnapshot(view(99.2)).jurusReady, false);
  assert.equal(hudSnapshot(view(100)).jurusReady, true);
});

test('an ejected gear arcs out over the wall, and stays calm with reduced motion', () => {
  const car = fall => ({ x: 1, z: 6, yaw: 0, fall, flingX: 0, flingZ: 1 });
  assert.deepEqual(flingPose(car(0), false), { x: 1, y: 0, z: 6, rx: 0, ry: 0, rz: 0 });
  const rising = flingPose(car(0.25), false);
  assert.ok(rising.y > 0.5, 'rises over the wall');
  assert.ok(rising.z > 7.5, 'leaves along the wall normal');
  assert.notEqual(rising.ry, 0);
  assert.ok(flingPose(car(1.2), false).y < 0, 'comes down outside');
  const calm = flingPose(car(0.25), true);
  assert.equal(calm.ry, 0);
  assert.equal(calm.z, 6);
  assert.ok(calm.y < 0);
});

test('announcements follow the round: count, go, ring out, draw', () => {
  const hud = extra => ({ phase: 'countdown', countdown: 3, round: 1, lastWinner: null, lastReason: null, ...extra });
  assert.deepEqual(announcement(hud()), { key: 'count-1-3', title: '3', subtitle: 'Atur sudut luncur', tone: 'count' });
  assert.equal(announcement(hud({ phase: 'live' })), null);
  assert.equal(announcement(hud({ phase: 'live' }), true).title, 'Mulai!');
  const won = announcement(hud({ phase: 'break', lastWinner: 'player', lastReason: 'ringout' }));
  assert.deepEqual([won.title, won.subtitle, won.tone], ['Keluar ring!', 'Ronde ini milikmu', 'player']);
  assert.equal(announcement(hud({ phase: 'break', lastWinner: 'rival', lastReason: 'ringout' })).subtitle, 'Ronde ini milik lawan');
  const draw = announcement(hud({ phase: 'break', lastWinner: 'draw', lastReason: 'timeout' }));
  assert.deepEqual([draw.title, draw.subtitle], ['Seri', 'Waktu habis']);
  assert.equal(announcement(null), null);
});

test('stepping through the gears wraps both ways', () => {
  assert.equal(stepGear(gearIds, 'nadi', 1), 'phoenix');
  assert.equal(stepGear(gearIds, 'phoenix', 1), 'tyrex');
  assert.equal(stepGear(gearIds, 'lincah', -1), 'onyx');
  assert.equal(stepGear(gearIds, 'tyrex', 1), 'mantis');
  assert.equal(stepGear(gearIds, 'mantis', 1), 'onyx');
  assert.equal(stepGear(gearIds, 'onyx', 1), 'lincah');
});

test('the battle camera follows the gears and pulls back to show the whole ring', () => {
  const near = battleFrame({ x: 4, z: 1 }, { x: 6, z: 1 }, 16 / 9, false);
  const apart = battleFrame({ x: -10, z: 0 }, { x: 10, z: 0 }, 16 / 9, false);
  assert.ok(near.distance < apart.distance);
  assert.ok(near.x > 0 && near.x < 5, 'leans toward the clash without leaving the ring behind');
  // Pandangan vertikal 36 derajat: saat berjauhan, seluruh lebar ring (11,3 dari tengah) terlihat.
  assert.ok(apart.distance * Math.tan(18 * Math.PI / 180) * (16 / 9) >= 11.8);
  assert.deepEqual(battleFrame({ x: 4, z: 1 }, { x: 6, z: 1 }, 16 / 9, true), { x: 0, z: 0, distance: apart.distance });
  assert.ok(battleFrame({ x: -10, z: 0 }, { x: 10, z: 0 }, 1, false).distance > apart.distance);
});

test('tall posts are trimmed off the arena wall, the rim stays', () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([
    0, 0, 0, 1, 0.5, 0, 0, 0.6, 1, 0, 2.1, 0,
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 1, 3]);
  assert.deepEqual([...trimAbove(geometry, 0.75).index.array], [0, 1, 2]);
});

test('a second jurus summons its own spirit even while the first is still fading', () => {
  const summoned = [];
  const spirit = index => ({ summon: kind => summoned.push([index, kind]), pose: () => true, clear() {} });
  const graphics = { acting: null, ids: ['nadi', 'lincah'], reducedMotion: false, summons: [spirit(0), spirit(1)] };
  const view = cutin => ({ cutin, player: { x: -3, z: 0 }, rival: { x: 3, z: 0 } });
  const act = cutin => Graphics.prototype.act.call(graphics, 1 / 60, view(cutin));
  const first = ['rival'];
  act({ casters: first, time: 0.1 });
  assert.deepEqual(summoned, [], 'the spirit appeared during the opening ram');
  act({ casters: first, time: SUMMON.rush + 0.1 });
  act({ casters: first, time: SUMMON.rush + 0.2 });
  act(null);
  act({ casters: ['player'], time: SUMMON.rush + 0.1 });
  assert.deepEqual(summoned, [[1, 'sword'], [0, 'thunder']]);
});

test('the phoenix jurus summons a bird that rises over its gear and dives onto the rival', () => {
  const scene = new Scene();
  const summoned = new Spirits(scene);
  summoned.summon('phoenix', gears.phoenix.color, { x: -6, z: 0 }, { x: 6, z: 0 });
  assert.ok(summoned.bird, 'a phoenix, not one of the knights');
  assert.ok(!summoned.knight);
  assert.equal(gears.phoenix.color, '#4672f5');
  assert.equal(summoned.colors.skin.phoenixSilver.color.getHexString(), 'adb4c1');
  assert.equal(summoned.colors.skin.phoenixCobalt.color.getHexString(), '092da9');
  assert.equal(summoned.colors.skin.phoenixBlueFacet.color.getHexString(), '2653ce');
  assert.equal(summoned.colors.skin.phoenixGold.color.getHexString(), 'e7b732');
  assert.equal(summoned.colors.skin.phoenixRuby.color.getHexString(), 'b00e28');
  assert.equal(summoned.colors.phoenixFlame.color.getHexString(), 'f35a15');
  assert.equal(summoned.colors.phoenixAmber.color.getHexString(), 'ffc024');
  assert.equal(summoned.colors.phoenixEye.color.getHexString(), 'ec2336');

  summoned.pose(SUMMON.rise);
  const risen = summoned.bird.root.position.clone();
  assert.ok(Math.abs(risen.x + 6) < 3 && risen.y > 3, `hovering over the caster, got ${risen.toArray()}`);

  summoned.pose(SUMMON.rise + SUMMON.strike);
  const landed = summoned.bird.root.position;
  assert.ok(Math.abs(landed.x - 6) < 1 && landed.y < risen.y, `diving onto the rival, got ${landed.toArray()}`);

  summoned.summon('sword', '#ffd23f', { x: 0, z: 0 }, { x: 6, z: 0 });
  assert.ok(!summoned.bird && summoned.knight);
  summoned.clear();
  assert.equal(scene.children.length, 0);

  const effects = new JurusEffects(scene);
  effects.setup(['phoenix', 'lincah']);
  assert.equal(effects.auras[0].tint.getHexString(), '4672f5');
  assert.equal(effects.auras[0].flameMaterial.color.getHexString(), 'f35a15');
  assert.equal(effects.auras[0].rings[1].material.color.getHexString(), 'e7b732');
  effects.setup(['lincah', 'phoenix']);
  assert.equal(effects.auras[0].flameMaterial.color.getHexString(), '61b5ff');
});

test('the tyrex jurus summons a fanged wolf that brings wind and lightning onto the rival', () => {
  assert.equal(guardians.tyrex.kind, 'wolf');
  const scene = new Scene();
  const summoned = new Spirits(scene);
  summoned.summon(guardians.tyrex.kind, '#ff596b', { x: -6, z: 0 }, { x: 6, z: 0 });
  assert.ok(summoned.wolf && !summoned.knight, 'a wolf, not one of the knights');
  assert.ok(summoned.wolf.root.getObjectByName('fang'));
  assert.ok(summoned.impact.getObjectByName('wind') && summoned.impact.getObjectByName('lightning'));

  summoned.pose(SUMMON.rise);
  const risen = summoned.wolf.root.position.clone();
  assert.ok(Math.abs(risen.x + 6) < 3 && risen.y > 1.5, `standing over the caster, got ${risen.toArray()}`);

  summoned.pose(SUMMON.rise + SUMMON.strike);
  const landed = summoned.wolf.root.position;
  assert.ok(Math.abs(landed.x - 6) < 3, `leaping onto the rival, got ${landed.toArray()}`);
  assert.ok(summoned.wolf.jaw.rotation.x < 0.2, 'the bite has closed');

  summoned.clear();
  assert.equal(scene.children.length, 0);
});

test('the raijin jurus gathers a storm cloud, then rains lightning on the rival', () => {
  const scene = new Scene();
  const summoned = new Spirits(scene);
  summoned.summon('thunder', '#ffd23f', { x: -6, z: 0 }, { x: 6, z: 0 });
  const cloud = summoned.storm.getObjectByName('cloud');
  const bolts = summoned.storm.getObjectByName('bolts');
  const lit = () => bolts.visible ? bolts.children.filter(bolt => bolt.visible).length : 0;
  assert.ok(Math.abs(summoned.storm.position.x - 6) < 0.001 && bolts.children.length >= 8);

  summoned.pose(SUMMON.rise * 0.9);
  assert.ok(cloud.visible && cloud.position.y > 6, 'clouds gather overhead');
  assert.equal(lit(), 0);

  const counts = [];
  for (let time = SUMMON.rise + 0.3; time < SUMMON.rise + SUMMON.strike; time += 1 / 60) {
    summoned.pose(time);
    counts.push(lit());
  }
  assert.ok(Math.max(...counts) >= 4, `several bolts at once, got ${Math.max(...counts)}`);
  assert.ok(new Set(counts).size > 1, 'the bolts flicker');

  summoned.summon('dragon', '#8855ff', { x: 0, z: 0 }, { x: 6, z: 0 });
  assert.ok(!summoned.storm);
  summoned.clear();
  assert.equal(scene.children.length, 0);
});

function phone({ request = true, lock = async () => {} } = {}) {
  const calls = [];
  const page = { fullscreenElement: null, documentElement: {} };
  if (request) page.documentElement.requestFullscreen = async () => { calls.push('fullscreen'); page.fullscreenElement = true; };
  const display = lock ? { orientation: { lock: async side => { calls.push(side); await lock(); } } } : {};
  return { calls, page, display };
}

test('starting a duel on a phone goes fullscreen and locks landscape', async () => {
  const { calls, page, display } = phone();
  await enterLandscape(page, display, true);
  assert.deepEqual(calls, ['fullscreen', 'landscape']);
  await enterLandscape(page, display, true);
  assert.deepEqual(calls, ['fullscreen', 'landscape', 'landscape'], 'no second fullscreen request');
});

test('a mouse keeps the window, and a phone that refuses still plays', async () => {
  const desktop = phone();
  await enterLandscape(desktop.page, desktop.display, false);
  assert.deepEqual(desktop.calls, []);
  const iphone = phone({ request: false, lock: null });
  await enterLandscape(iphone.page, iphone.display, true);
  const refusing = phone({ lock: async () => { throw new Error('NotSupportedError'); } });
  await enterLandscape(refusing.page, refusing.display, true);
});

test('the game can be added to a phone home screen', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url));
  const html = read('index.html').toString();
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon"/);
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(manifest.display, 'fullscreen');
  for (const icon of manifest.icons) {
    const png = read('public/' + icon.src);
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192', '512x512']);
});

test('the mantis jurus summons a mantis whose two saws cross onto the rival', () => {
  assert.equal(guardians.mantis.kind, 'mantis');
  const scene = new Scene();
  const summoned = new Spirits(scene);
  summoned.summon('mantis', '#4fe06b', { x: -6, z: 0 }, { x: 6, z: 0 });
  assert.ok(summoned.mantis && !summoned.knight, 'a mantis, not one of the knights');
  const [left, right] = summoned.mantis.saws;

  summoned.pose(SUMMON.rise);
  assert.ok(summoned.mantis.root.position.y > 0, 'standing over its gear');
  assert.ok(!left.visible && !right.visible);

  summoned.pose(SUMMON.rise + SUMMON.strike * 0.65);
  assert.ok(left.visible && right.visible);
  assert.ok(left.position.z * right.position.z < 0, 'the saws swing out on opposite sides');

  summoned.pose(SUMMON.rise + SUMMON.strike);
  for (const saw of [left, right]) assert.ok(Math.hypot(saw.position.x - 6, saw.position.z) < 1.5, saw.position.toArray());

  summoned.clear();
  assert.equal(scene.children.length, 0);
});

test('the opening gears swerve in from opposite sides, clash over the title, and rebound apart', () => {
  const startL = openingPose(0, 16 / 9, 'left');
  const startR = openingPose(0, 16 / 9, 'right');
  const clashL = openingPose(OPENING.passAt, 16 / 9, 'left');
  const clashR = openingPose(OPENING.passAt, 16 / 9, 'right');
  const afterL = openingPose(OPENING.passAt + 0.14, 16 / 9, 'left');
  const afterR = openingPose(OPENING.passAt + 0.14, 16 / 9, 'right');
  const endL = openingPose(1, 16 / 9, 'left');

  assert.ok(startL.x < -5 && startR.x > 5, 'start on opposite sides of the arena');
  assert.ok(startL.z < -10 && startL.y < -1, 'start deep and low on the arena floor');
  const clashGap = Math.hypot(clashL.x - clashR.x, clashL.y - clashR.y, clashL.z - clashR.z);
  assert.ok(clashGap < 2.5, `gears should collide tightly at passAt, got gap ${clashGap}`);
  assert.ok(Math.abs((clashL.x + clashR.x) / 2) < 0.1 && clashL.y > 0.2, 'clash happens right over the title');
  const reboundGap = Math.hypot(afterL.x - afterR.x, afterL.y - afterR.y, afterL.z - afterR.z);
  assert.ok(reboundGap > clashGap + 4, `gears should bounce apart after clashing, got ${reboundGap}`);
  assert.ok(endL.z > OPENING.cameraZ, 'zooms past the camera');

  let turns = 0;
  let lastSign = 0;
  let maxRoll = 0;
  let lastX = openingPose(0, 16 / 9, 'left').x;
  for (let i = 1; i <= 40; i++) {
    const pose = openingPose(i / 40, 16 / 9, 'left');
    maxRoll = Math.max(maxRoll, Math.abs(pose.rz));
    const dx = pose.x - lastX;
    if (Math.abs(dx) > 0.05) {
      const sign = Math.sign(dx);
      if (lastSign && sign !== lastSign) turns++;
      lastSign = sign;
    }
    lastX = pose.x;
  }
  assert.ok(turns >= 2, `expected swerving direction changes, got ${turns}`);
  assert.ok(maxRoll > 0.25, 'banks visibly into the curves');

  for (const id of gearIds) {
    const rival = pickOpeningRival(id);
    assert.ok(gearIds.includes(rival) && rival !== id, `valid distinct rival for ${id}`);
  }

  const wide = openingPose(0.4, 16 / 9, 'left');
  const portrait = openingPose(0.4, 0.5, 'left');
  assert.ok(Math.abs(portrait.x) < Math.abs(wide.x), 'narrows swerve range on portrait screens');
});

test('the two-gear opening show triggers the clash burst once and cleans up', () => {
  const scene = new Scene();
  const show = new OpeningShow(scene, new Group(), '#61b5ff', new Group(), '#ff8851');
  let passes = 0;
  let finished = false;
  for (let i = 0; i < 280; i++) {
    const step = show.update(1 / 60, 16 / 9);
    if (step.passed) passes++;
    if (step.done) {
      finished = true;
      break;
    }
  }
  assert.equal(show.racers.length, 2, 'renders both clashing gears');
  assert.equal(passes, 1, 'fires the clash burst exactly once');
  assert.equal(finished, true, 'completes the run cleanly');
  show.clear();
  assert.equal(scene.children.length, 0, 'removes all opening objects from scene');
});

test('every sound effect ships as a valid wav or mp3 file and picks dynamic clash variants', () => {
  for (const id of SOUND_IDS) {
    const file = SOUND_FILES[id];
    const bytes = readFileSync(new URL(`../public/audio/${file}`, import.meta.url));
    assert.ok(bytes.length > 4000, `${file} has audio payload`);
    if (file.endsWith('.wav')) {
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${file} has RIFF header`);
      assert.equal(bytes.toString('ascii', 8, 12), 'WAVE', `${file} has WAVE header`);
      assert.equal(bytes.readUInt32LE(24), 44100, `${file} is 44.1kHz`);
    } else {
      assert.ok(bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0), `${file} has MP3 header`);
    }
  }

  const played = [];
  const sound = new Sound();
  for (const id of ['impact_1', 'impact_2', 'impact_3', 'impact_heavy']) sound.buffers.set(id, { id });
  sound.context = {
    state: 'running',
    currentTime: 1,
    destination: {},
    createBufferSource: () => {
      const node = {
        buffer: null,
        playbackRate: { value: 1 },
        connect: () => ({ gain: { setValueAtTime() {} }, connect: () => {} }),
        start() { played.push(node.buffer.id); },
      };
      return node;
    },
    createGain: () => ({ gain: { setValueAtTime() {} }, connect: () => {} }),
  };
  sound.play('unknown');
  sound.play('impact', 0.45);
  sound.play('impact', 0.45);
  assert.equal(played.length, 1, 'suppresses rapid overlapping impact triggers');
  sound.context.currentTime = 1.25;
  sound.play('impact', 0.5);
  assert.equal(played.length, 2, 'plays again after cooldown');
  assert.notEqual(played[0], played[1], 'avoids repeating the same clash variant back-to-back');
  sound.context.currentTime = 1.5;
  sound.play('impact', 0.9);
  assert.equal(played[2], 'impact_heavy', 'switches to heavy clash on strong hits');

  // Teriakan duel memilih klip matchup spesifik "Ayo <Gear>! <Jurus>, kalahkan <Lawan>!"
  sound.buffers.set('shout_lincah', { id: 'shout_lincah' });
  sound.buffers.set('shout_lincah_vs_tyrex', { id: 'shout_lincah_vs_tyrex' });
  const shouted = [];
  sound.context.createBufferSource = () => {
    const node = {
      buffer: null,
      connect: () => ({ gain: { setValueAtTime() {} }, connect: () => {} }),
      start() { shouted.push(node.buffer.id); },
      stop() {},
      onended: null,
    };
    return node;
  };
  sound.shout('lincah', 'tyrex');
  sound.shout('lincah', 'onyx');
  assert.deepEqual(shouted, ['shout_lincah_vs_tyrex', 'shout_lincah']);
});

test('the stadium floor is drawn before glow effects, so it cannot paint over them', () => {
  const floor = makeStadium().children.find(child => child.isMesh);
  assert.equal(floor.material.transparent, true);
  // Pendar jurus tidak menulis depth; lantai yang digambar belakangan akan menutupinya.
  assert.ok(floor.renderOrder < 0);
});

test('the throw arc holds at the release point, arcs up, and lands at the gear target', () => {
  const start = { x: -13.6, y: 2.2, z: 0 };
  const target = { x: -6, y: 0, z: 0 };
  const hold = throwArc(0.2, start, target, 5.4);
  assert.equal(hold.phase, 'hold');
  assert.equal(hold.x, start.x);
  assert.equal(hold.y, start.y);

  const mid = throwArc((THROW.releaseAt + THROW.landAt) / 2, start, target, 5.4);
  assert.equal(mid.phase, 'flight');
  assert.ok(mid.y > start.y + 3 && mid.x > start.x && mid.x < target.x);

  const done = throwArc(1, start, target, 5.4);
  assert.equal(done.phase, 'land');
  assert.equal(done.x, target.x);
  assert.equal(done.y, target.y);
});
