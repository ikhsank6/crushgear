// Badai petir jurus Raijin: awan gelap berkumpul di atas lawan, lalu petir menghujaninya.
import * as THREE from 'three';
import { jagged, zigzag } from './bolt.js';
import { SUMMON } from './jurus.js';

const CLOUD_HEIGHT = 7.6;
const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
// Sebaran tetap (sudut emas), supaya badai terlihat acak tanpa Math.random.
const spot = (index, radius) => [Math.cos(index * 2.4) * radius, Math.sin(index * 2.4) * radius];

export function makeStorm(colors, { part, spirit, fade }) {
  colors.cloud ??= spirit(0x333a78, fade, 0x8f86e8);
  const storm = new THREE.Group();

  const cloud = new THREE.Group();
  cloud.name = 'cloud';
  const puff = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 18; i++) {
    const [x, z] = spot(i, Math.sqrt(i / 18) * 5.2);
    const size = 2 - (i / 18) * 0.8;
    part(cloud, puff, colors.cloud, [x, Math.sin(i * 7.1) * 0.35, z], [0, i, 0], [size, size * 0.55, size]);
  }

  const bolts = new THREE.Group();
  bolts.name = 'bolts';
  for (let i = 0; i < 10; i++) {
    const [x, z] = spot(i + 0.5, 0.6 + (i % 5) * 1.05);
    const points = zigzag([x * 0.6, CLOUD_HEIGHT - 0.4, z * 0.6], [x, 0, z], i * 3.7, 0.7, 9);
    const bolt = part(bolts, jagged(points, 0.06), colors.hot);
    part(bolt, jagged(points, 0.17), colors.glow);
    // Cabang pendek supaya terbaca sebagai petir.
    const [bx, by, bz] = points[4];
    part(bolt, jagged(zigzag([bx, by, bz], [bx + (i % 2 ? 1.6 : -1.6), by - 2.1, bz + 0.6], i, 0.4, 5), 0.04), colors.hot);
  }

  const rings = [0, 1, 2].map(() => part(storm, new THREE.RingGeometry(0.88, 1, 48), colors.glow,
    [0, 0.12, 0], [-Math.PI / 2, 0, 0]));
  storm.add(cloud, bolts);
  storm.userData = { cloud, bolts, rings };
  return storm;
}

export function poseStorm({ userData: { cloud, bolts, rings } }, time, calm, after) {
  const clock = calm ? 0 : time;
  const gather = calm ? 1 : easeOut(clamp(time / (SUMMON.rise * 0.85)));
  cloud.position.y = CLOUD_HEIGHT + (1 - gather) * 3 + after * 2;
  cloud.scale.setScalar(0.25 + 0.75 * gather);
  cloud.rotation.y = clock * 0.6;

  const since = time - SUMMON.rise - 0.2;
  bolts.visible = since > 0 && after < 0.7;
  // Tanpa animasi, semua petir tampil diam.
  bolts.children.forEach((bolt, index) => { bolt.visible = calm || Math.sin(since * 31 + index * 2.1) > -0.1; });
  rings.forEach((ring, index) => {
    const wave = (since * 2.2 + index / 3) % 1;
    ring.visible = bolts.visible;
    ring.scale.setScalar(calm ? 2 + index * 1.4 : 1 + wave * 5);
  });
}
