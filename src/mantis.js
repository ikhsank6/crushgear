// Belalang Zamrud, roh jurus Mantis: belalang sembah raksasa yang melempar dua gergaji bersilang.
// Bahan dan pembuat bentuk (`kit`) berasal dari spirits.js supaya gayanya sama dengan roh lain.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';

const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
const up = new THREE.Vector3(0, 1, 0);

function foliage(colors, spirit, energy, fade) {
  colors.leaf ??= spirit(0xb6f23c, fade, 0xfff7a0);
  colors.sap ??= energy(0x8dff6a, 0.7);
}

export function makeMantis(colors, { part, energy, spirit, fade, model }) {
  foliage(colors, spirit, energy, fade);
  const root = new THREE.Group();
  model(root, 'mantis_body', colors.skin);

  const head = new THREE.Group();
  head.position.set(0, 4.75, 0.55);
  model(head, 'mantis_head', colors.skin);
  root.add(head);

  // Lengan sabit bergerigi.
  const arms = [['left', -1], ['right', 1]].map(([label, side]) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.62, 4, 0.35);
    model(arm, 'mantis_arm_' + label, colors.skin);
    const claw = new THREE.Group();
    claw.position.set(side * 1.15, -1.05, 0.4);
    model(claw, 'mantis_claw_' + label, colors.skin);
    arm.add(claw);
    root.add(arm);
    return { arm, claw, side };
  });

  // Sayap daun yang mengembang di punggung; lapisan kedua hanya berupa cahaya.
  const light = { leaf: colors.sap, gold: colors.sap, white: colors.sap };
  const wings = [-1, 1].flatMap(side => [0, 1].map(layer => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.35, 3.3 - layer * 0.45, -0.75 - layer * 0.25);
    const size = 1 - layer * 0.28;
    model(pivot, 'mantis_wing', layer ? light : colors.skin).scale.set(side * size, size, size);
    root.add(pivot);
    return { pivot, side, layer };
  }));

  // Dua gergaji lempar, terpisah dari badan karena terbang di dunia.
  const saws = [-1, 1].map(() => {
    const saw = new THREE.Group();
    model(saw, 'mantis_saw', colors.skin);
    part(saw, new THREE.TorusGeometry(1.5, 0.06, 6, 40), colors.sap, [0, 0, 0], [Math.PI / 2, 0, 0]);
    saw.visible = false;
    return saw;
  });

  return { root, head, arms, wings, saws };
}

// Serangan di posisi lawan: dua sabetan menyilang, pusaran daun, dan cincin di lantai.
export function makeSawSlash(colors, { part, energy, spirit, fade }) {
  foliage(colors, spirit, energy, fade);
  const group = new THREE.Group();
  const cross = new THREE.Group();
  cross.name = 'cross';
  for (const side of [-1, 1]) {
    part(cross, new THREE.TorusGeometry(3.6, 0.2, 5, 40, Math.PI * 0.8), colors.sap, [0, 1.6, 0], [0.5, side * 0.7, side * 0.75 + 0.3]);
    part(cross, new THREE.TorusGeometry(3.6, 0.07, 5, 40, Math.PI * 0.8), colors.hot, [0, 1.6, 0], [0.5, side * 0.7, side * 0.75 + 0.3]);
  }
  const leaves = new THREE.Group();
  leaves.name = 'leaves';
  const leaf = new THREE.OctahedronGeometry(1);
  for (let i = 0; i < 22; i++) {
    const angle = i * 2.4;
    const reach = 1 + (i % 5) * 0.55;
    part(leaves, leaf, colors.leaf, [Math.cos(angle) * reach, 0.3 + (i % 7) * 0.55, Math.sin(angle) * reach],
      [i, angle, i * 0.7], [0.45, 0.06, 0.16]);
  }
  for (const radius of [2.6, 3.6]) {
    part(group, new THREE.TorusGeometry(radius, 0.09, 6, 48), colors.sap, [0, 0.15, 0], [Math.PI / 2, 0, 0]);
  }
  group.add(cross, leaves);
  return group;
}

export function poseMantis({ mantis, impact, colors, fade, from, to, forward }, time, calm, rise, attack, after) {
  const { root, head, arms, wings, saws } = mantis;
  const total = SUMMON.rise + SUMMON.strike;
  colors.sap.opacity = colors.sap.userData.opacity * fade.value;

  // Berdiri di belakang gearnya, lalu maju sedikit saat melempar.
  root.position.copy(from).addScaledVector(forward, -2 + attack * 1.6);
  root.position.y = -6.5 + 6.6 * rise + Math.sin(time * 3.5) * 0.1 + after * 2;
  root.scale.setScalar(0.65 + 0.35 * rise + after * 0.15);
  root.rotation.y = Math.atan2(forward.x, forward.z);

  const flare = easeOut(clamp((time - SUMMON.rise * 0.45) / 0.45));
  const thrown = clamp((time - SUMMON.rise) / (SUMMON.strike * 0.3));
  for (const { arm, claw, side } of arms) {
    // Lengan diangkat tinggi dan terbuka, lalu ditebaskan ke depan menyilang.
    arm.rotation.set(-0.95 * flare + 1.6 * thrown, side * -0.7 * thrown, side * 0.55 * flare * (1 - thrown));
    claw.rotation.x = -0.5 * flare + 1.1 * thrown;
  }
  for (const { pivot, side, layer } of wings) {
    const flutter = calm ? 0 : Math.sin(time * 26 + layer * 2) * 0.09;
    pivot.rotation.set(0, side * (1.25 - flare * 0.85 + flutter), side * (0.25 + flare * (0.3 - layer * 0.4)));
  }
  head.rotation.x = 0.3 * thrown - 0.25 * flare * (1 - thrown);

  // Kedua gergaji keluar ke sisi berlawanan lalu bertemu di lawan.
  const flight = clamp((time - SUMMON.rise - 0.05) / (SUMMON.strike - 0.05));
  const across = new THREE.Vector3().crossVectors(up, forward);
  const swing = Math.min(6, 2 + from.distanceTo(to) * 0.35);
  saws.forEach((saw, index) => {
    const side = index ? 1 : -1;
    saw.visible = time > SUMMON.rise && after < 0.9;
    const start = from.clone().addScaledVector(across, side * 2.6).setY(4.6);
    saw.position.copy(start).lerp(to.clone().setY(1.1), flight)
      .addScaledVector(across, side * Math.sin(Math.PI * flight) * swing)
      .addScaledVector(forward, after * side * 0.5 + after * 4);
    saw.position.y += after * 3;
    saw.rotation.set(side * 0.22 * (1 - flight), (calm ? 0 : time) * side * 24, side * 0.3 * flight);
  });

  const [, , cross, leaves] = impact.children;
  leaves.rotation.y = calm ? 0 : time * 7;
  cross.visible = time > total - 0.12;
  cross.scale.setScalar(calm ? 1 : 0.5 + 0.6 * easeOut(clamp((time - total + 0.12) / 0.25)));
}
