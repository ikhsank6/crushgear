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

// Cakram bergerigi mendatar, berpusat di titik asalnya.
function sawGeometry(radius, teeth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const step = Math.PI * 2 / teeth;
    for (const [turn, reach] of [[0, 0.74], [0.22, 1], [0.45, 0.86], [0.82, 0.73]]) {
      const angle = (i + turn) * step;
      shape[i || turn ? 'lineTo' : 'moveTo'](Math.cos(angle) * radius * reach, Math.sin(angle) * radius * reach);
    }
  }
  shape.holes.push(new THREE.Path().absarc(0, 0, radius * 0.18, 0, Math.PI * 2));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -0.09, 0);
  return geometry;
}

export function makeMantis(colors, { part, cone, tube, energy, spirit, fade }) {
  foliage(colors, spirit, energy, fade);
  const root = new THREE.Group();
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const gem = new THREE.OctahedronGeometry(1);
  const spike = cone(0.14, 0.6, 4);

  // Perut beruas yang meruncing ke belakang.
  for (let i = 0; i < 6; i++) {
    const size = 0.85 - i * 0.1;
    part(root, ball, i % 2 ? colors.dark : colors.body, [0, 2.1 + i * 0.12, -0.7 - i * 0.62],
      [0.2, 0, 0], [size, size * 0.72, 0.55]);
  }
  part(root, cone(0.22, 1.1, 5), colors.gold, [0, 2.85, -4.6], [-Math.PI / 2 + 0.2, 0, 0]);
  // Dada tegak.
  part(root, new THREE.CylinderGeometry(0.42, 0.62, 2.3, 6), colors.body, [0, 3.35, 0.05], [0.35, 0, 0]);
  part(root, gem, colors.gold, [0, 3.3, 0.55], [0.35, 0, 0], [0.34, 0.9, 0.2]);
  part(root, gem, colors.hot, [0, 3.45, 0.76], [0.35, 0, 0], [0.13, 0.3, 0.1]);

  const head = new THREE.Group();
  head.position.set(0, 4.75, 0.55);
  part(head, cone(0.95, 1.25, 3), colors.body, [0, 0, 0.05], [Math.PI, 0, 0], [1, 1, 0.6]);
  part(head, gem, colors.leaf, [0, 0.55, 0.25], [0, 0, 0], [0.2, 0.55, 0.16]);
  for (const side of [-1, 1]) {
    part(head, ball, colors.gold, [side * 0.82, 0.45, 0.12], [0, 0, side * 0.5], [0.42, 0.56, 0.4]);
    part(head, new THREE.SphereGeometry(0.13, 8, 6), colors.hot, [side * 0.88, 0.48, 0.5]);
    part(head, tube([[side * 0.3, 0.7, 0.2], [side * 0.9, 1.9, 0.4], [side * 1.9, 2.4, -0.5]], 0.05, 16), colors.leaf);
    part(head, cone(0.13, 0.55, 4), colors.white, [side * 0.24, -0.68, 0.3], [Math.PI, 0, side * 0.5]);
  }
  root.add(head);

  // Lengan sabit bergerigi.
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.62, 4, 0.35);
    part(arm, new THREE.CylinderGeometry(0.24, 0.18, 1.7, 6), colors.dark, [side * 0.55, -0.5, 0.2], [-0.25, 0, side * 0.8]);
    const claw = new THREE.Group();
    claw.position.set(side * 1.15, -1.05, 0.4);
    part(claw, gem, colors.body, [0, 1.05, 0.25], [0.22, 0, 0], [0.3, 1.25, 0.42]);
    for (let i = 0; i < 5; i++) {
      part(claw, spike, colors.white, [-side * 0.22, 0.35 + i * 0.36, 0.45 + i * 0.07], [Math.PI / 2 - 0.3, 0, side * 0.6]);
    }
    part(claw, cone(0.3, 2, 4), colors.gold, [0, 2.55, 1.15], [0.95, 0, 0], [0.6, 1, 1]);
    arm.add(claw);
    root.add(arm);
    return { arm, claw, side };
  });

  const legs = [[1, 0.1, 1.5], [-1, 0.1, 1.5], [1, -1.3, -1.8], [-1, -1.3, -1.8]].map(([side, z, reach]) => {
    const leg = tube([[side * 0.45, 2.35, z], [side * 1.75, 2.9, z + reach * 0.35], [side * 2.15, 0.15, z + reach]], 0.12, 12);
    return part(root, leg, colors.dark);
  });

  // Sayap daun yang mengembang di punggung.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(2.2, 1.5, 4.8, 0.3);
  leafShape.quadraticCurveTo(2.4, -0.9, 0, 0);
  const leafGeometry = new THREE.ShapeGeometry(leafShape, 10);
  const wings = [-1, 1].flatMap(side => [0, 1].map(layer => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.35, 3.3 - layer * 0.45, -0.75 - layer * 0.25);
    const size = 1 - layer * 0.28;
    part(pivot, leafGeometry, layer ? colors.sap : colors.leaf, [0, 0, 0], [0, side > 0 ? 0 : Math.PI, 0], [size, size, size]);
    root.add(pivot);
    return { pivot, side, layer };
  }));

  // Dua gergaji lempar, terpisah dari badan karena terbang di dunia.
  const geometry = sawGeometry(1.35, 14);
  const saws = [-1, 1].map(() => {
    const saw = new THREE.Group();
    part(saw, geometry, colors.gold);
    part(saw, new THREE.TorusGeometry(1.5, 0.06, 6, 40), colors.sap, [0, 0, 0], [Math.PI / 2, 0, 0]);
    part(saw, new THREE.CylinderGeometry(0.62, 0.62, 0.26, 8), colors.body);
    part(saw, new THREE.CylinderGeometry(0.22, 0.22, 0.36, 8), colors.hot);
    saw.visible = false;
    return saw;
  });

  return { root, head, arms, legs, wings, saws };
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
