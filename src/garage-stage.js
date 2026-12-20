// Efek panggung garasi: cincin energi, pendar lantai, tiang cahaya, percikan naik, dan
// sambutan saat gear diganti. Semuanya memakai satu warna elemen milik gear yang dipilih.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DROP_HEIGHT = 0.9;
export const BURST_TIME = 0.55;
const LAND = 0.32;
const SPARKS = 46;
const RISE = 2.6;

const scramble = value => {
  const x = Math.sin(value * 91.7) * 43758.5453;
  return x - Math.floor(x);
};

function dot() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(x - 15.5, y - 15.5) / 15.5;
      data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - radius) ** 0.7)], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function glow(name, opacity, extra = {}) {
  const material = new THREE.MeshBasicMaterial({
    opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false, ...extra,
  });
  return geometry => Object.assign(new THREE.Mesh(geometry, material), { name });
}

// Busur putus-putus mengelilingi panggung: [mulai, panjang] dalam radian.
function arcs(inner, outer, spans) {
  const parts = spans.map(([start, length]) => new THREE.RingGeometry(inner, outer, 40, 1, start, length));
  return mergeGeometries(parts).rotateX(-Math.PI / 2);
}

// Warna titik diberi alpha yang bergantung pada posisinya, jadi tepinya memudar halus.
function fade(geometry, alphaAt) {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    colors.set([1, 1, 1, alphaAt(position.getX(i), position.getY(i), position.getZ(i))], i * 4);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return geometry;
}

export function makeStageFx() {
  const group = new THREE.Group();

  // Cincin dan pendar lantai memakai campuran biasa: aditif hilang di atas latar terang.
  const solid = { blending: THREE.NormalBlending };
  const inner = glow('orbit-inner', 0.95, solid)(arcs(2.38, 2.43, [[0, 1.5], [2.1, 0.5], [3.1, 1.7], [5.3, 0.35]]));
  const outer = glow('orbit-outer', 0.6, solid)(arcs(2.66, 2.69, [[0.4, 0.9], [1.9, 1.3], [4.1, 0.7], [5.4, 0.5]]));
  inner.position.y = 0;
  outer.position.y = -0.1;

  const floor = glow('floor-glow', 0.6, { ...solid, vertexColors: true })(
    fade(new THREE.RingGeometry(0.01, 2.2, 64, 6), (x, y) => Math.max(0, 1 - Math.hypot(x, y) / 2.2) ** 1.4).rotateX(-Math.PI / 2));
  floor.position.y = -0.005;

  const column = glow('column', 0.2, { vertexColors: true, side: THREE.BackSide })(
    fade(new THREE.CylinderGeometry(2.25, 2.31, 2.4, 64, 6, true), (x, y) => Math.max(0, 0.5 - y / 2.4) ** 2));
  column.position.y = 1.18;

  const burst = glow('burst', 0)(new THREE.RingGeometry(1.5, 1.72, 72).rotateX(-Math.PI / 2));
  burst.position.y = 0.01;
  burst.visible = false;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const sparks = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.085, map: dot(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  sparks.name = 'sparks';
  sparks.frustumCulled = false;

  group.add(floor, column, inner, outer, burst, sparks);

  let clock = 0;
  let since = Infinity;

  function scatter() {
    const position = geometry.attributes.position;
    for (let i = 0; i < SPARKS; i++) {
      const seed = scramble(i + 1);
      const travel = (scramble(i + 7) + clock * (0.12 + seed * 0.2)) % 1;
      const angle = scramble(i + 13) * Math.PI * 2 + clock * 0.25;
      const radius = 1.75 + scramble(i + 19) * 0.85;
      position.setXYZ(i, Math.cos(angle) * radius, travel * RISE, Math.sin(angle) * radius);
    }
    position.needsUpdate = true;
  }
  scatter();

  return {
    group,
    tint(color) {
      for (const item of group.children) item.material.color.set(color);
    },
    enter() {
      since = 0;
    },
    pose(dt, calm, gear) {
      sparks.visible = !calm;
      if (calm) {
        since = Infinity;
      } else {
        clock += dt;
        since += dt;
        scatter();
        inner.rotation.y = clock * 0.55;
        outer.rotation.y = -clock * 0.32;
      }
      const fall = Math.min(1, since / LAND);
      if (gear) gear.position.y = DROP_HEIGHT * (1 - fall * fall) * Number(since < LAND);
      const spread = (since - LAND) / BURST_TIME;
      burst.visible = spread >= 0 && spread < 1;
      if (burst.visible) {
        burst.scale.setScalar(1 + spread * 0.85);
        burst.material.opacity = (1 - spread) ** 2;
      }
    },
  };
}
