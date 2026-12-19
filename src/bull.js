// Banteng Petir, roh jurus Raijin: banteng bertanduk bulan sabit seperti mahkota gearnya.
// Bahan dan pembuat bentuk (`kit`) berasal dari spirits.js supaya gayanya sama dengan roh lain.
import * as THREE from 'three';
import { jagged, zigzag } from './bolt.js';
import { SUMMON } from './jurus.js';

const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
const up = new THREE.Vector3(0, 1, 0);

// Tanduk: ruas silinder yang makin ramping, mengikuti lengkungan dari pangkal ke ujung.
function horn(head, part, material, points, radius) {
  const nodes = points.map(point => new THREE.Vector3(...point));
  for (let i = 1; i < nodes.length; i++) {
    const along = nodes[i].clone().sub(nodes[i - 1]);
    const thick = radius * (1 - (i - 1) / nodes.length);
    const thin = i === nodes.length - 1 ? 0.01 : radius * (1 - i / nodes.length);
    const piece = part(head, new THREE.CylinderGeometry(thin, thick, along.length() * 1.08, 7), material,
      nodes[i - 1].clone().addScaledVector(along, 0.5).toArray());
    piece.quaternion.setFromUnitVectors(up, along.normalize());
  }
}

export function makeBull(colors, { part, cone, tube }) {
  const root = new THREE.Group();
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const rock = new THREE.IcosahedronGeometry(1, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const spike = cone(0.34, 1.1, 4);

  // Badan besar dengan punuk tinggi di atas bahu.
  part(root, ball, colors.dark, [0, 2.7, -0.4], [0, 0, 0], [1.45, 1.4, 2.1]);
  part(root, ball, colors.dark, [0, 3.45, 0.65], [0, 0, 0], [1.65, 1.55, 1.35]);
  part(root, ball, colors.dark, [0, 2.75, -2], [0, 0, 0], [1.25, 1.25, 1.3]);
  for (const side of [-1, 1]) {
    // Lempeng bahu dan garis petir di rusuk.
    part(root, rock, colors.body, [side * 1.3, 3.35, 0.75], [0, 0, side * 0.3], [0.55, 1.05, 0.95]);
    part(root, box, colors.body, [side * 1.42, 2.95, -0.75], [0.55, 0, 0], [0.14, 0.22, 1.1]);
    part(root, box, colors.body, [side * 1.4, 2.6, -1.35], [-0.5, 0, 0], [0.14, 0.22, 0.9]);
  }
  for (let i = 0; i < 9; i++) {
    const along = i / 8;
    part(root, spike, colors.body, [0, 5 - along * along * 1.35 - along * 0.35, 1.25 - along * 3.3],
      [-0.5 - along * 0.35, 0, 0], [1, 1.15 - along * 0.55, 0.6]);
  }
  part(root, new THREE.CylinderGeometry(0.85, 1.15, 1.4, 7), colors.dark, [0, 3.05, 1.75], [1.15, 0, 0]);

  const head = new THREE.Group();
  head.position.set(0, 3.1, 2.15);
  part(head, ball, colors.dark, [0, 0, 0.6], [0, 0, 0], [0.95, 0.95, 0.85]);
  part(head, new THREE.CylinderGeometry(0.52, 0.78, 1.25, 7), colors.dark, [0, -0.42, 1.25], [Math.PI / 2 + 0.35, 0, 0]);
  part(head, ball, colors.body, [0, -0.7, 1.78], [0.3, 0, 0], [0.56, 0.4, 0.34]);
  part(head, new THREE.TorusGeometry(0.34, 0.08, 8, 20), colors.gold, [0, -1.05, 2.02]);
  part(head, box, colors.body, [0, 0.52, 1.1], [0.4, 0, 0], [1.35, 0.24, 0.5]);
  part(head, rock, colors.gold, [0, 0.82, 0.9], [0, 0, 0], [0.3, 0.45, 0.2]);
  for (const side of [-1, 1]) {
    part(head, new THREE.SphereGeometry(0.1, 8, 6), colors.dark, [side * 0.24, -0.66, 2.1]);
    part(head, new THREE.OctahedronGeometry(1), colors.hot, [side * 0.52, 0.22, 1.32], [0, side * 0.4, side * 0.4], [0.26, 0.11, 0.12]);
    part(head, cone(0.26, 0.85, 4), colors.body, [side * 1.05, -0.05, 0.25], [0, 0, -side * 1.95], [1, 1, 0.45]);
    // Tanduk bulan sabit: keluar, naik, lalu ujungnya mengarah ke depan.
    horn(head, part, colors.white, [
      [side * 0.6, 0.5, 0.55], [side * 1.65, 0.4, 0.35], [side * 2.45, 0.95, 0.45],
      [side * 2.65, 1.95, 0.95], [side * 2.2, 2.75, 1.95],
    ], 0.44);
    part(head, new THREE.CylinderGeometry(0.42, 0.45, 0.28, 8), colors.gold, [side * 0.85, 0.53, 0.56], [0, 0, side * 1.45]);
  }
  const tip = new THREE.Object3D();
  tip.name = 'horn-tip';
  tip.position.set(0, 2.75, 1.95);
  head.add(tip);
  // Listrik yang melompat di antara kedua ujung tanduk.
  const arcs = [0, 1.7].map(seed => part(head,
    jagged(zigzag([-2.2, 2.75, 1.95], [2.2, 2.75, 1.95], seed, 0.3, 9), 0.05), colors.hot));
  root.add(head);

  const legs = [[1, 1.05], [-1, 1.05], [1, -2], [-1, -2]].map(([side, z]) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.95, 2.35, z);
    part(leg, new THREE.CylinderGeometry(0.58, 0.34, 1.35, 6), colors.dark, [0, -0.5, 0]);
    part(leg, new THREE.CylinderGeometry(0.3, 0.26, 0.95, 6), colors.body, [0, -1.55, 0]);
    part(leg, new THREE.CylinderGeometry(0.32, 0.46, 0.42, 6), colors.gold, [0, -2.12, 0]);
    root.add(leg);
    return leg;
  });

  const tail = part(root, tube([[0, 3.3, -3], [0, 3.9, -3.7], [0, 3.2, -4.3], [0, 2.2, -4.4]], 0.14, 16), colors.dark);
  part(tail, cone(0.34, 1.1, 5), colors.body, [0, 1.8, -4.4], [Math.PI, 0, 0]);
  return { root, head, legs, arcs };
}

// Memanggil, mengais tanah, menunduk, menyeruduk, lalu menyentakkan kepala ke atas.
export function poseBull(spirits, time, rise, attack, after) {
  const { root, head, legs, arcs } = spirits.bull;
  const { from, to, forward } = spirits;
  const gap = from.distanceTo(to);
  // Ujung tanduk berada sekitar 4 satuan di depan pusat badan.
  root.position.copy(from).addScaledVector(forward, -2.4 * (1 - attack) + attack * Math.max(0, gap - 3.6));
  root.position.y = -6 * (1 - rise) + after * 1.5;
  root.rotation.y = Math.atan2(forward.x, forward.z);
  root.scale.setScalar(0.7 + 0.25 * rise + after * 0.15);

  const windup = easeOut(clamp((time - SUMMON.rise * 0.6) / 0.5));
  const toss = clamp((attack - 0.75) / 0.25);
  head.rotation.x = 0.55 * windup * (1 - toss) - 0.35 * toss;

  const running = attack > 0 && attack < 1;
  legs.forEach((leg, index) => {
    if (running) leg.rotation.x = Math.sin(time * 20 + (index < 2 ? 0 : Math.PI) + index * 0.6) * 0.75;
    else leg.rotation.x = index === 0 && attack === 0 ? -0.75 * windup * Math.max(0, Math.sin(time * 12)) : 0;
  });
  arcs.forEach((arc, index) => { arc.visible = Math.floor(time * 16 + index) % 3 !== 0; });
}
