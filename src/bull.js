// Banteng Petir, roh jurus Raijin: banteng bertanduk bulan sabit seperti mahkota gearnya.
// Bahan dan pembuat bentuk (`kit`) berasal dari spirits.js supaya gayanya sama dengan roh lain.
import * as THREE from 'three';
import { jagged, zigzag } from './bolt.js';
import { SUMMON } from './jurus.js';

const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;

export function makeBull(colors, { part, model }) {
  const root = new THREE.Group();
  model(root, 'bull_body', colors.skin);

  const head = new THREE.Group();
  head.position.set(0, 3.1, 2.15);
  model(head, 'bull_head', colors.skin);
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
    model(leg, 'bull_leg', colors.skin);
    root.add(leg);
    return leg;
  });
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
