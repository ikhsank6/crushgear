// Serigala Badai, roh jurus Tyrex: serigala bertaring panjang yang membawa angin dan petir.
// Bahan dan pembuat bentuk (`kit`) berasal dari spirits.js supaya gayanya sama dengan roh lain.
import * as THREE from 'three';
import { jagged, zigzag } from './bolt.js';
import { SUMMON } from './jurus.js';

const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;

function weather(colors, energy) {
  colors.wind ??= energy(0x6fe8ff, 0.6);
  colors.volt ??= energy(0xffe14d, 1);
}

export function makeWolf(colors, { part, energy, model }) {
  weather(colors, energy);
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  model(root, 'wolf_body', colors.skin);

  const head = new THREE.Group();
  head.position.set(0, 1.8, 2.15);
  head.scale.setScalar(1.2);
  model(head, 'wolf_head', colors.skin);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.32, 0.3);
  model(jaw, 'wolf_jaw', colors.skin);
  // Penanda taring panjang, dipakai untuk memeriksa posisi gigitan.
  for (const [parent, place] of [[head, [0, -0.55, 1.52]], [jaw, [0, 0.3, 1.34]]]) {
    const fang = new THREE.Object3D();
    fang.name = 'fang';
    fang.position.set(...place);
    parent.add(fang);
  }
  head.add(jaw);
  root.add(head);

  const legs = [[1, 1.05], [-1, 1.05], [1, -1.35], [-1, -1.35]].map(([side, z]) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.78, -0.1, z);
    model(leg, 'wolf_leg', colors.skin);
    const shin = new THREE.Group();
    shin.position.set(0, -0.8, 0);
    model(shin, 'wolf_shin', colors.skin);
    leg.add(shin);
    root.add(leg);
    return { leg, shin, front: z > 0 };
  });

  const tail = new THREE.Group();
  tail.position.set(0, 0.35, -1.85);
  model(tail, 'wolf_tail', colors.skin);
  root.add(tail);

  // Petir yang merambat di badan dan angin yang berputar di sekelilingnya.
  const sparks = [
    [[0, 2.6, 0.6], [1.8, 0.4, -1.4]], [[-1.2, 1.4, 1.4], [-1.9, -0.8, -0.6]],
    [[0.9, -0.4, 1.8], [1.9, -1.9, 0.4]], [[-0.5, 1.6, -1], [0.4, 2.8, -3]],
  ].map(([from, to], index) => part(root, jagged(zigzag(from, to, index * 2.7, 0.4), 0.06), colors.volt));
  const gusts = [2.2, 2.6, 3].map((radius, index) => part(root,
    new THREE.TorusGeometry(radius, 0.06, 5, 40, Math.PI * 1.1), colors.wind,
    [0, -0.3 + index * 0.55, -0.4], [Math.PI / 2 + (index - 1) * 0.35, 0, index * 2.1]));

  return { root, head, jaw, legs, tail, sparks, gusts };
}

// Serangan di posisi lawan: pusaran angin yang dikelilingi sambaran petir.
export function makeWolfStorm(colors, { part, energy }) {
  weather(colors, energy);
  const group = new THREE.Group();
  const wind = new THREE.Group();
  wind.name = 'wind';
  for (let i = 0; i < 6; i++) {
    part(wind, new THREE.TorusGeometry(1 + i * 0.42, 0.11, 6, 40, Math.PI * 1.5), colors.wind,
      [0, 0.3 + i * 0.65, 0], [Math.PI / 2, 0, i * 1.3]);
  }
  const lightning = new THREE.Group();
  lightning.name = 'lightning';
  for (let i = 0; i < 3; i++) {
    const angle = i / 3 * Math.PI * 2 + 0.6;
    const top = [Math.cos(angle) * 3.2, 12, Math.sin(angle) * 3.2];
    const foot = [Math.cos(angle) * 1.6, 0, Math.sin(angle) * 1.6];
    part(lightning, jagged(zigzag(top, foot, i * 5.3, 0.9, 10), 0.12), colors.volt);
    part(lightning, jagged(zigzag(top, foot, i * 5.3, 0.9, 10), 0.28), colors.glow);
  }
  group.add(wind, lightning);
  return group;
}

export function poseWolf({ wolf, impact, colors, fade, from, to, forward }, time, rise, attack, after) {
  const { root, head, jaw, legs, tail, sparks, gusts } = wolf;
  const total = SUMMON.rise + SUMMON.strike;
  for (const material of [colors.wind, colors.volt]) material.opacity = material.userData.opacity * fade.value;

  // Berdiri di belakang gear, lalu menerkam lawan dalam satu lompatan tinggi.
  const stand = from.clone().addScaledVector(forward, -1.4);
  stand.y = -6 + 9 * rise + Math.sin(time * 4) * 0.12;
  const crest = from.clone().lerp(to, 0.45).setY(7);
  const land = to.clone().addScaledVector(forward, -2.2).setY(2.2);
  root.position.copy(stand).multiplyScalar((1 - attack) ** 2)
    .addScaledVector(crest, 2 * (1 - attack) * attack)
    .addScaledVector(land, attack ** 2)
    .addScaledVector(forward, after * 6);
  root.position.y += after * 3;
  root.scale.setScalar(0.65 + 0.4 * rise + after * 0.2);
  root.rotation.y = Math.atan2(forward.x, forward.z);
  root.rotation.x = -0.45 * Math.sin(Math.PI * attack) + 0.35 * attack * (1 - after);

  // Melolong dulu, lalu membuka rahang dan menggigit tepat saat mendarat.
  const howl = time < SUMMON.rise ? Math.sin(Math.PI * clamp((time - SUMMON.rise * 0.45) / 0.75)) : 0;
  const gape = easeOut(clamp((time - SUMMON.rise * 0.5) / 0.3));
  const bite = clamp((time - total + 0.14) / 0.14);
  head.rotation.x = -0.75 * howl + 0.3 * attack * bite;
  jaw.rotation.x = 0.12 + (0.25 + 0.55 * Math.max(howl, attack)) * gape * (1 - bite);

  for (const { leg, shin, front } of legs) {
    leg.rotation.x = front ? -0.25 - 1.05 * attack : 0.2 + 1 * attack;
    shin.rotation.x = front ? 0.35 - 0.3 * attack : -0.3 + 0.7 * attack;
  }
  tail.rotation.set(0.25 * Math.sin(time * 5) - 0.3 * attack, 0.35 * Math.sin(time * 3.5), 0);
  sparks.forEach((spark, index) => { spark.visible = Math.sin(time * 34 + index * 2.3) > -0.2; });
  gusts.forEach((gust, index) => { gust.rotation.z = time * (5 + index * 2) * (index % 2 ? -1 : 1) + index * 2.1; });
  const [wind, lightning] = impact.children;
  wind.rotation.y = time * 13;
  lightning.visible = Math.sin(time * 46) > -0.55;
}
