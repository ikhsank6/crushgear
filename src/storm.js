// Badai petir jurus Raijin: awan gelap berkumpul di atas lawan, lalu petir menghujaninya.
import * as THREE from 'three';
import { jagged, zigzag } from './bolt.js';
import { SUMMON } from './jurus.js';

const CLOUD_HEIGHT = 7.6;
const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
// Sebaran tetap (sudut emas), supaya badai terlihat acak tanpa Math.random.
const spot = (index, radius) => [Math.cos(index * 2.4) * radius, Math.sin(index * 2.4) * radius];

// Gumpalan awan: bulatan lembut yang tepinya koyak oleh derau. Dihitung di sini, tanpa berkas gambar.
let puffTexture;
function puffMap() {
  if (puffTexture) return puffTexture;
  const size = 96;
  const hash = (x, y) => {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const smooth = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
    const low = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
    return top + (low - top) * fy;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * 2 - 1, v = y / size * 2 - 1;
      const billow = noise(x / 14, y / 14) * 0.6 + noise(x / 6, y / 6) * 0.3 + noise(x / 3, y / 3) * 0.1;
      const body = clamp((1 - Math.hypot(u, v) * (1.5 - billow)) * 1.7);
      // Bagian atas awan lebih terang daripada perutnya.
      const light = Math.round(clamp(0.35 + 0.45 * ((v + 1) / 2) + billow * 0.45) * 255);
      data.set([light, light, light, Math.round(body * 255)], (y * size + x) * 4);
    }
  }
  puffTexture = new THREE.DataTexture(data, size, size);
  puffTexture.magFilter = puffTexture.minFilter = THREE.LinearFilter;
  puffTexture.needsUpdate = true;
  return puffTexture;
}

const stormBlue = new THREE.Color(0x5a5f9e);
const stormFlash = new THREE.Color(0xe8e4ff);

export function makeStorm(colors, { part, fade }) {
  colors.cloud ??= new THREE.SpriteMaterial({ map: puffMap(), color: stormBlue, transparent: true, depthWrite: false });
  colors.cloud.toneMapped = false;
  const storm = new THREE.Group();

  const cloud = new THREE.Group();
  cloud.name = 'cloud';
  for (let i = 0; i < 34; i++) {
    const [x, z] = spot(i, Math.sqrt(i / 34) * 5.4);
    const size = 5.2 - (i / 34) * 2;
    const puff = new THREE.Sprite(colors.cloud);
    // Geometri sprite dipakai bersama oleh three.js, jangan ikut dibuang.
    puff.geometry.userData.shared = true;
    puff.position.set(x, Math.sin(i * 7.1) * 0.55, z);
    puff.scale.set(size, size * 0.62, 1);
    puff.frustumCulled = false;
    cloud.add(puff);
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
  storm.userData = { cloud, bolts, rings, mist: colors.cloud, fade };
  return storm;
}

export function poseStorm({ userData: { cloud, bolts, rings, mist, fade } }, time, calm, after) {
  const clock = calm ? 0 : time;
  const gather = calm ? 1 : easeOut(clamp(time / (SUMMON.rise * 0.85)));
  cloud.position.y = CLOUD_HEIGHT + (1 - gather) * 3 + after * 2;
  cloud.scale.setScalar(0.25 + 0.75 * gather);
  cloud.rotation.y = clock * 0.6;

  const since = time - SUMMON.rise - 0.2;
  bolts.visible = since > 0 && after < 0.7;
  // Tanpa animasi, semua petir tampil diam.
  bolts.children.forEach((bolt, index) => { bolt.visible = calm || Math.sin(since * 31 + index * 2.1) > -0.1; });
  // Awan menyala sesaat tiap kali petir menyambar.
  const flash = !calm && bolts.visible && Math.sin(since * 47) > 0.35 ? 0.35 : 0;
  mist.color.copy(stormBlue).lerp(stormFlash, flash);
  mist.opacity = fade.value * 0.9;
  rings.forEach((ring, index) => {
    const wave = (since * 2.2 + index / 3) % 1;
    ring.visible = bolts.visible;
    ring.scale.setScalar(calm ? 2 + index * 1.4 : 1 + wave * 5);
  });
}
