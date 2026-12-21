// Mammoth Purba, roh jurus Gading Gempa: berdiri dengan dua kaki, melompat, lalu menghentak lantai
// sampai gempanya melempar lawan. Modelnya dibuat di blender/build_mammoth_spirit.py.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';

const clamp = value => Math.max(0, Math.min(1, value));
const { lerp, smoothstep } = THREE.MathUtils;

let template;

export function useMammothModel(scene) {
  template = scene.getObjectByName('mammoth');
  template.traverse(node => {
    if (node.isMesh) node.geometry.userData.shared = true;
  });
}

export function makeMammoth(colors) {
  const root = template.clone();
  // Tiap pemanggilan punya pose dan transparansi sendiri, termasuk saat kedua pemain memakai Mammoth.
  const materials = new Map();
  root.traverse(node => {
    if (!node.isMesh) return;
    const source = node.material;
    if (!materials.has(source)) {
      const surface = source.clone();
      surface.transparent = true;
      surface.toneMapped = false;
      materials.set(source, surface);
      colors.skin['mammoth_' + source.name] = surface;
    }
    node.material = materials.get(source);
  });

  const part = name => root.getObjectByName(name);
  const legs = ['front', 'back'].flatMap(end => [['left', -1], ['right', 1]].map(([label, side]) => ({
    front: end === 'front',
    side,
    hip: part('leg_' + end + '_' + label),
    shin: part('shin_' + end + '_' + label),
    foot: part('foot_' + end + '_' + label),
  })));
  return {
    root,
    legs,
    body: part('body'),
    head: part('head'),
    ears: [[part('ear_left'), -1], [part('ear_right'), 1]],
    trunk: Array.from({ length: 5 }, (_, i) => part('trunk_' + i)),
  };
}

// Hentakan: cincin gempa, retakan bergerigi, dan bongkahan lantai yang terangkat.
export function makeQuake(colors, { part, cone }) {
  const group = new THREE.Group();
  for (const [radius, material] of [[1.7, colors.hot], [2.8, colors.glow], [3.9, colors.glow]]) {
    part(group, new THREE.TorusGeometry(radius, 0.12, 5, 56), material, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
  }
  for (let i = 0; i < 9; i++) {
    let angle = i / 9 * Math.PI * 2 + 0.2;
    let x = 0;
    let z = 0;
    for (let step = 0; step < 4; step++) {
      const turn = angle + (step % 2 ? 0.45 : -0.45);
      const length = 1.15 - step * 0.14;
      const nx = x + Math.sin(turn) * length;
      const nz = z + Math.cos(turn) * length;
      part(group, new THREE.BoxGeometry(0.22 - step * 0.045, 0.05, length), step < 2 ? colors.hot : colors.glow,
        [(x + nx) / 2, 0.07, (z + nz) / 2], [0, turn, 0]);
      x = nx;
      z = nz;
    }
  }
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.4;
    const reach = 1.5 + (i % 4) * 0.55;
    const height = 0.7 + (i % 3) * 0.55;
    part(group, cone(0.34, height, 4), i % 3 ? colors.dark : colors.body,
      [Math.cos(angle) * reach, height * 0.4, Math.sin(angle) * reach],
      [Math.sin(angle) * 0.4, angle, -Math.cos(angle) * 0.4]);
  }
  return group;
}

export function poseMammoth({ mammoth, from, to, forward, pull, impact }, time, calm, rise, attack, after) {
  const { root, body, head, ears, trunk, legs } = mammoth;
  const total = SUMMON.rise + SUMMON.strike;
  const clock = calm ? 0 : time;
  // Berdiri pada kaki belakang sambil meraung, lalu turun tepat saat serangan mendarat.
  const slam = smoothstep(clock, total - 0.32, total);
  const rear = smoothstep(clock, SUMMON.rise * 0.45, SUMMON.rise * 0.95) * (1 - slam);
  const leap = Math.sin(Math.PI * attack);
  const nod = slam * (1 - after);

  const reach = Math.max(-1.2, from.distanceTo(to) - 3.4);
  root.position.copy(from).addScaledVector(forward, lerp(-1.2, reach, attack));
  root.position.y = -6.5 * (1 - rise) + 1.3 * leap;
  root.rotation.y = Math.atan2(forward.x, forward.z);

  // Sumbu X negatif mengangkat bagian depan; badan tidak pernah menunduk supaya kaki tidak tembus.
  body.rotation.x = -0.52 * rear;
  head.rotation.x = -0.2 * rear + 0.2 * nod;
  trunk.forEach((section, i) => {
    section.rotation.x = -0.4 * rear + 0.05 * nod;
    section.rotation.y = Math.sin(clock * 4 - i * 0.6) * 0.06;
  });
  for (const [ear, side] of ears) ear.rotation.y = -side * (0.45 * rear + 0.1 * Math.sin(clock * 5));

  for (const { hip, shin, foot, side, front } of legs) {
    // Kaki depan mengais udara; kaki belakang menekuk menahan berat lalu mendorong lompatan.
    hip.rotation.x = front ? (-0.3 + side * 0.17 * Math.sin(clock * 9)) * rear : -0.12 * rear + 0.45 * leap;
    shin.rotation.x = front ? 1.3 * rear : 0.24 * rear + 0.2 * leap;
    foot.rotation.x = front ? -0.4 * rear : -hip.rotation.x - shin.rotation.x;
  }

  impact.visible = time > total - 0.04;
  // Gempa membuat lawan memantul sebelum meluncur ke dinding.
  const bounce = (time - total + 0.02) / 0.44;
  pull.lift = !calm && bounce > 0 && bounce < 1 ? Math.sin(Math.PI * bounce) * 0.85 : 0;
}
