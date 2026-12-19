// Serigala Badai, roh jurus Tyrex: serigala bertaring panjang yang membawa angin dan petir.
// Bahan dan pembuat bentuk (`kit`) berasal dari spirits.js supaya gayanya sama dengan roh lain.
import * as THREE from 'three';
import { jagged, zigzag } from './bolt.js';
import { SUMMON } from './jurus.js';

const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
const ahead = [Math.PI / 2, 0, 0];
const down = [Math.PI, 0, 0];

function weather(colors, energy) {
  colors.wind ??= energy(0x6fe8ff, 0.6);
  colors.volt ??= energy(0xffe14d, 1);
}

export function makeWolf(colors, { part, cone, energy }) {
  weather(colors, energy);
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const rock = new THREE.IcosahedronGeometry(1, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const tuft = cone(0.3, 1.2, 4);
  const claw = cone(0.08, 0.34, 4);

  // Badan: dada besar, pinggang ramping, bulu dada putih.
  part(root, ball, colors.body, [0, 0.2, 0.7], [0, 0, 0], [1.02, 1.1, 1.2]);
  part(root, ball, colors.body, [0, 0, -0.9], [0, 0, 0], [0.7, 0.75, 1.25]);
  part(root, ball, colors.white, [0, -0.25, 1.25], [0.4, 0, 0], [0.68, 0.8, 0.72]);
  for (const side of [-1, 0, 1]) {
    part(root, tuft, colors.white, [side * 0.45, -0.65, 1.45 - Math.abs(side) * 0.15], [2.5, 0, -side * 0.25]);
  }
  part(root, new THREE.CylinderGeometry(0.5, 0.82, 1.4, 6), colors.body, [0, 0.95, 1.55], [0.8, 0, 0]);
  // Surai berduri dari tengkuk sampai punggung.
  for (let i = 0; i < 8; i++) {
    const along = i / 7;
    for (const side of i % 2 ? [-1, 1] : [0]) {
      part(root, tuft, i % 3 ? colors.dark : colors.white,
        [side * 0.45, 2.05 - along * 1.35 - Math.abs(side) * 0.2, 1.5 - along * 2.6],
        [-1.05 - along * 0.3, 0, -side * 0.5], [1.1, 1.25 - along * 0.5, 0.7]);
    }
  }

  const head = new THREE.Group();
  head.position.set(0, 1.8, 2.15);
  head.scale.setScalar(1.2);
  part(head, ball, colors.body, [0, 0.05, 0], [0, 0, 0], [0.7, 0.62, 0.75]);
  part(head, new THREE.CylinderGeometry(0.22, 0.46, 1.45, 6), colors.body, [0, 0.02, 1.05], ahead, [1, 1, 0.75]);
  part(head, rock, colors.dark, [0, 0.14, 1.8], [0, 0, 0], [0.2, 0.16, 0.18]);
  part(head, box, colors.dark, [0, 0.42, 0.6], [0.35, 0, 0], [0.95, 0.16, 0.42]);
  for (const side of [-1, 1]) {
    // Mata sipit menyala, telinga runcing, dan bulu pipi.
    part(head, new THREE.OctahedronGeometry(1), colors.hot, [side * 0.36, 0.24, 0.72], [0, 0, side * 0.5], [0.24, 0.08, 0.1]);
    part(head, cone(0.3, 1.15, 4), colors.body, [side * 0.46, 0.85, -0.2], [-0.35, 0, -side * 0.32], [1, 1, 0.5]);
    part(head, cone(0.16, 0.7, 4), colors.white, [side * 0.45, 0.78, -0.06], [-0.35, 0, -side * 0.32], [1, 1, 0.4]);
    part(head, tuft, colors.white, [side * 0.72, -0.18, -0.1], [-1.2, 0, -side * 1.25], [1, 1, 0.5]);
    part(head, tuft, colors.body, [side * 0.68, 0.12, -0.3], [-1.5, 0, -side * 1.1], [1, 1.1, 0.5]);
    // Taring atas.
    part(head, cone(0.13, 0.8, 5), colors.white, [side * 0.24, -0.48, 1.5], down).name = 'fang';
    for (const z of [0.75, 1.1]) part(head, cone(0.09, 0.3, 4), colors.white, [side * 0.3, -0.3, z], down);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.32, 0.3);
  part(jaw, new THREE.CylinderGeometry(0.14, 0.36, 1.45, 6), colors.body, [0, -0.1, 0.7], ahead, [1, 1, 0.55]);
  part(jaw, box, colors.red, [0, 0.01, 0.55], [0, 0, 0], [0.34, 0.06, 0.95]);
  for (const side of [-1, 1]) {
    part(jaw, cone(0.1, 0.55, 5), colors.white, [side * 0.17, 0.24, 1.3]).name = 'fang';
    for (const z of [0.55, 0.9]) part(jaw, cone(0.07, 0.24, 4), colors.white, [side * 0.22, 0.12, z]);
  }
  head.add(jaw);
  root.add(head);

  const legs = [[1, 1.05], [-1, 1.05], [1, -1.35], [-1, -1.35]].map(([side, z]) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.78, -0.1, z);
    const front = z > 0;
    part(leg, rock, colors.body, [0, -0.25, 0], [0, 0, 0], [0.36, 0.7, 0.55]);
    const shin = new THREE.Group();
    shin.position.set(0, -0.8, 0);
    part(shin, new THREE.CylinderGeometry(0.22, 0.14, 1.15, 6), colors.dark, [0, -0.5, 0]);
    part(shin, rock, colors.white, [0, -1.12, 0.15], [0, 0, 0], [0.27, 0.19, 0.38]);
    for (const toe of [-0.14, 0, 0.14]) part(shin, claw, colors.gold, [toe, -1.18, 0.55], [1.9, 0, 0]);
    leg.add(shin);
    root.add(leg);
    return { leg, shin, front };
  });

  const tail = new THREE.Group();
  tail.position.set(0, 0.35, -1.85);
  for (let i = 0; i < 6; i++) {
    const size = 0.34 + Math.sin((i + 1) / 7 * Math.PI) * 0.34;
    part(tail, rock, i > 3 ? colors.white : colors.body, [0, i * i * 0.07, -i * 0.5], [-0.5, 0, 0], [size, size, 0.55]);
  }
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
