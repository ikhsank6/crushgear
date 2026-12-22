// Ratu Kalajengking, roh jurus Sengat Racun: merayap cepat, menjepit lawan, lalu ekornya melecut
// dari atas dan menyengat. Modelnya dibuat di blender/build_scorpion_spirit.py.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';
import { cloneSpirit, shareGeometry } from './spirit-models.js';

const { lerp, smoothstep } = THREE.MathUtils;
const TAIL = 7;

let template;

export function useScorpionModel(scene) {
  template = shareGeometry(scene.getObjectByName('scorpion'));
}

export function makeScorpion(colors) {
  const root = cloneSpirit(template, colors, 'scorpion_');
  const part = name => root.getObjectByName(name);
  const sides = [['left', -1], ['right', 1]];
  return {
    root,
    body: part('body'),
    sting: part('sting'),
    tail: Array.from({ length: TAIL }, (_, i) => part('tail_' + i)),
    claws: sides.map(([label, side]) => ({ side, arm: part('arm_' + label), fore: part('fore_' + label), jaw: part('jaw_' + label) })),
    legs: sides.flatMap(([label, side]) => Array.from({ length: 4 }, (_, i) => ({ side, leg: part('leg_' + label + '_' + i), phase: (i + (side > 0)) % 2 }))),
  };
}

// Sengatan mendarat: genangan bisa, semburan duri, dan tetesan yang terlempar.
export function makeVenom(colors, { part, cone }) {
  const group = new THREE.Group();
  part(group, new THREE.CircleGeometry(2.1, 40), colors.glow, [0, 0.09, 0], [-Math.PI / 2, 0, 0]);
  for (const [radius, material] of [[2.1, colors.hot], [3.2, colors.glow]]) {
    part(group, new THREE.TorusGeometry(radius, 0.1, 5, 48), material, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
  }
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2;
    const height = i % 2 ? 1.5 : 2.6;
    const spike = part(group, cone(0.2, height, 5), i % 3 ? colors.body : colors.dark,
      [Math.sin(angle) * 1.9, height * 0.38, Math.cos(angle) * 1.9]);
    spike.rotation.set(0.75, angle, 0, 'YXZ');
  }
  const drop = new THREE.SphereGeometry(1, 8, 6);
  for (let i = 0; i < 18; i++) {
    const angle = i * 2.4;
    const reach = 0.8 + (i % 5) * 0.55;
    const size = 0.09 + (i % 3) * 0.05;
    part(group, drop, i % 4 ? colors.glow : colors.hot,
      [Math.cos(angle) * reach, 0.8 + (i % 6) * 0.42, Math.sin(angle) * reach], [0, 0, 0], [size, size * 1.5, size]);
  }
  return group;
}

export function poseScorpion({ scorpion, from, to, forward, pull, impact }, time, calm, rise, attack, after) {
  const { root, body, tail, claws, legs } = scorpion;
  const total = SUMMON.rise + SUMMON.strike;
  const clock = calm ? 0 : time;
  // Ekor ditarik ke belakang sebagai ancang-ancang, lalu melecut tepat saat serangan mendarat.
  const cock = calm ? 0 : smoothstep(time, SUMMON.rise * 0.6, SUMMON.rise + 0.25);
  const sting = calm ? attack : smoothstep(time, total - 0.22, total);
  const snap = smoothstep(attack, 0.55, 0.9) * (1 - after);

  root.position.copy(from).addScaledVector(forward, lerp(-1, Math.max(-1, from.distanceTo(to) - 2.7), attack));
  root.position.y = -7.5 * (1 - rise);
  root.rotation.y = Math.atan2(forward.x, forward.z);
  body.position.y = 1.3 + 0.07 * Math.sin(clock * 5) - 0.16 * sting;

  tail.forEach((link, i) => {
    const curled = i ? 0.5 - 0.09 * cock : 0.5 - 0.15 * cock;
    link.rotation.x = lerp(curled, i ? 0.38 : 1.9, sting);
    link.rotation.y = Math.sin(clock * 4 - i * 0.5) * 0.05 * (1 - sting);
  });

  for (const { side, arm, fore, jaw } of claws) {
    arm.rotation.y = side * (0.3 * cock * (1 - snap) + 0.05 * Math.sin(clock * 3 + side));
    arm.rotation.x = -0.28 * cock * (1 - attack);
    fore.rotation.y = -side * (0.1 + 0.32 * snap);
    jaw.rotation.y = -side * (0.15 + 0.45 * Math.max(cock, attack) * (1 - snap));
  }
  // Kaki melangkah bergantian; ujungnya hanya pernah naik dari lantai.
  const pace = 0.25 + 0.75 * Math.sin(Math.PI * attack);
  for (const { side, leg, phase } of legs) {
    const step = clock * 22 + phase * Math.PI;
    leg.rotation.y = Math.sin(step) * 0.2 * pace;
    leg.rotation.z = side * Math.max(0, Math.cos(step)) * 0.16 * pace;
  }

  impact.visible = time > total - 0.04;
  // Lecutan ekor mengangkat dan memutar lawan satu kali penuh.
  const flick = (time - total + 0.02) / 0.44;
  const flung = !calm && flick > 0 && flick < 1;
  pull.lift = flung ? Math.sin(Math.PI * flick) * 0.6 : 0;
  pull.turn = flung ? flick * Math.PI * 2 : 0;
}
