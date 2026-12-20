import * as THREE from 'three';

export function makeGolem(colors, { part }) {
  const root = new THREE.Group();
  const rock = new THREE.DodecahedronGeometry(1);
  const slab = new THREE.BoxGeometry(1, 1, 1);
  const level = [0, 0, 0];
  part(root, rock, colors.dark, [0, 3.12, 0], [0.14, 0.32, 0], [1.95, 1.64, 1.21]);
  part(root, rock, colors.body, [0, 4.86, 0.22], level, [0.86, 0.77, 0.65]);
  part(root, slab, colors.dark, [0, 4.91, 0.77], level, [1.24, 0.34, 0.25]);
  part(root, new THREE.OctahedronGeometry(0.58), colors.gold, [0, 3.56, 1.01], level, [1.1, 1.1, 0.5]);
  part(root, new THREE.OctahedronGeometry(0.29), colors.hot, [0, 3.56, 1.31]);
  const arms = [-1, 1].map(side => {
    part(root, slab, colors.hot, [side * 0.33, 4.91, 0.91], [0, 0, side * 0.22], [0.39, 0.11, 0.04]);
    part(root, rock, colors.dark, [side * 0.76, 1.48, 0], [0.14, 0, side * 0.19], [0.62, 1.07, 0.61]);
    part(root, rock, colors.body, [side * 0.82, 0.53, 0.45], level, [0.74, 0.47, 1.03]);
    const arm = new THREE.Group();
    arm.position.set(side * 1.61, 3.79, 0);
    part(arm, rock, colors.body, [side * 0.49, -0.26, 0], [0.15, 0.22, side * 0.35], [1.05, 0.8, 0.86]);
    part(arm, rock, colors.dark, [side * 0.68, -1.01, 0], [0.1, 0.09, side * 0.12], [0.63, 0.93, 0.6]);
    part(arm, rock, colors.body, [side * 0.69, -2.19, 0.17], [0.24, 0.12, side * 0.18], [0.98, 1.09, 0.87]);
    for (const row of [-0.27, 0, 0.27]) {
      part(arm, slab, colors.gold, [side * 0.69 + row, -2.21 + row, 0.89],
        [0, 0, -0.33], [0.12, 0.67, 0.07]);
    }
    root.add(arm);
    return arm;
  });
  return { root, arms };
}

export function makeGolemImpact(colors, { part }) {
  const group = new THREE.Group();
  for (const [radius, width] of [[2.8, 0.13], [3.6, 0.075], [4.9, 0.04]]) {
    const ring = new THREE.TorusGeometry(radius, width, 5, 6);
    part(group, ring, radius === 2.8 ? colors.hot : colors.glow, [0, 0.13, 0], [-Math.PI / 2, 0, 0]);
  }
  const shard = new THREE.OctahedronGeometry(0.6);
  for (let i = 0; i < 12; i++) {
    const angle = 2 * Math.PI * i / 12;
    const distance = 2.1 + (i % 3) * 0.51;
    part(group, shard, i % 3 ? colors.body : colors.gold,
      [Math.cos(angle) * distance, 0.58 + (i % 3) * 0.57, Math.sin(angle) * distance],
      [0, angle, 0.37], [0.62, 1 + (i % 4) * 0.39, 0.46]);
  }
  return group;
}

export function poseGolem({ golem, from, to, forward }, rise, attack, after) {
  const { root, arms } = golem;
  root.position.lerpVectors(from, to, attack).addScaledVector(forward, -1.2 - attack * 0.95);
  root.position.y = -4.3 * (1 - rise) + 2.2 * Math.sin(Math.PI * attack) + after * 1.9;
  root.rotation.set(0.42 * attack, Math.atan2(forward.x, forward.z), 0, 'YXZ');
  root.scale.setScalar(0.76 + 0.28 * rise);
  for (const [index, arm] of arms.entries()) {
    const side = index ? 1 : -1;
    arm.rotation.set(-2.6 * rise + 1.74 * attack, 0, side * (0.28 - 0.13 * attack));
  }
}
