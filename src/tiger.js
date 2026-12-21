import * as THREE from 'three';
import { SUMMON } from './jurus.js';

let template;

export function useTigerModel(scene) {
  template = scene.getObjectByName('tiger');
  template.traverse(node => {
    if (node.isMesh) node.geometry.userData.shared = true;
  });
}

export function makeTiger(colors) {
  const root = template.clone();
  root.rotation.order = 'YXZ';
  // Tiap pemanggilan punya pose dan transparansi sendiri, termasuk saat kedua pemain memakai White Tiger.
  const materials = new Map();
  root.traverse(node => {
    if (!node.isMesh) return;
    const source = node.material;
    if (!materials.has(source)) {
      const surface = source.clone();
      surface.transparent = true;
      surface.toneMapped = false;
      materials.set(source, surface);
      colors.skin['tiger_' + source.name] = surface;
    }
    node.material = materials.get(source);
  });

  const legs = [];
  for (const side of ['left', 'right']) {
    for (const end of ['front', 'back']) {
      const key = side + '_' + end;
      legs.push({
        front: end === 'front',
        side: side === 'left' ? -1 : 1,
        hip: root.getObjectByName('hip_' + key),
        knee: root.getObjectByName('knee_' + key),
        paw: root.getObjectByName('paw_' + key),
      });
    }
  }
  const tail = Array.from({ length: 4 }, (_, i) => root.getObjectByName('tail_' + i));
  return { root, head: root.getObjectByName('head'), jaw: root.getObjectByName('jaw'), legs, tail };
}

export function makeIceFangs(colors, { part, cone }) {
  const group = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    const height = i % 2 ? 2.2 : 3.7;
    const shard = part(group, cone(.39, height, 5), colors.body,
      [Math.sin(angle) * 1.98, height * .4, Math.cos(angle) * 1.98]);
    shard.rotation.set(.54, angle, 0, 'YXZ');
  }
  return group;
}

export function poseTiger({ tiger, from, to, forward }, time, rise, attack, after) {
  const { root, head, jaw, legs, tail } = tiger;
  const roar = Math.sin(Math.PI * Math.min(1, time / SUMMON.rise));
  const crouch = Math.sin(Math.PI * THREE.MathUtils.smoothstep(time, SUMMON.rise - .28, SUMMON.rise + .42));
  const leap = Math.sin(Math.PI * attack);
  const stretch = Math.sin(Math.PI * Math.sqrt(attack));
  const bite = THREE.MathUtils.smoothstep(attack, .83, 1);
  root.position.lerpVectors(from, to, attack).addScaledVector(forward, -1.63 - 1.57 * attack + 5 * after);
  root.position.y = -4 + 7.88 * rise - .45 * crouch + 2.35 * leap - 1.99 * attack + 2 * after;
  root.rotation.y = Math.atan2(forward.x, forward.z);
  root.rotation.x = .113 * crouch + .425 * attack - .29 * leap;
  head.rotation.x = -.29 * roar + .104 * crouch + .14 * attack;
  jaw.rotation.x = .18 + .58 * roar + .73 * stretch * (1 - bite);
  tail.forEach((section, i) => {
    section.rotation.y = Math.sin(time * 5 - i * .63) * .173;
    section.rotation.x = .07 * Math.sin(time * 4 - i) - .16 * leap;
  });

  for (const { hip, knee, paw, side, front } of legs) {
    // Siku menekuk sebelum melompat. Cakar depan mendahului gigitan.
    const reach = attack + .36 * stretch + side * .15 * leap;
    // Saat menggigit, kaki depan diluruskan ke depan supaya cakarnya tidak tembus lantai.
    hip.rotation.x = front ? .43 * crouch - 1.43 * reach - .25 * bite : -.44 * crouch + .92 * stretch;
    knee.rotation.x = front ? -.81 * crouch + .38 * reach : .82 * crouch - .56 * stretch;
    paw.rotation.x = -hip.rotation.x - knee.rotation.x - root.rotation.x + (front ? -.45 * leap : .46 * stretch);
  }
}
