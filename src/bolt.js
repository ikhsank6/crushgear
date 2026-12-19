// Bentuk petir: garis patah bersudut tajam, dipakai serigala, badai, dan sambaran ksatria.
import * as THREE from 'three';

// Titik-titik dari `from` ke `to`, dengan simpangan tetap supaya tidak perlu acak.
export function zigzag(from, to, seed, spread, steps = 7) {
  return Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    // Arah berselang-seling supaya garisnya benar-benar patah, bukan bergelombang.
    const sway = i && i < steps - 1 ? spread * (i % 2 ? 1 : -1) : 0;
    return [0, 1, 2].map(axis => from[axis] + (to[axis] - from[axis]) * t + Math.sin(i * 12.9 + seed + axis * 4.1) * sway);
  });
}

export function jagged(points, radius) {
  const path = new THREE.CurvePath();
  for (let i = 1; i < points.length; i++) {
    path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i])));
  }
  return new THREE.TubeGeometry(path, (points.length - 1) * 8, radius, 4);
}
