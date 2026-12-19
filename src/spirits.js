// Roh penjaga yang muncul saat jurus: ksatria pedang, naga, banteng petir, burung phoenix, belalang, dan serigala badai.
// Semua gerak dihitung dari waktu sejak dipanggil, jadi ikut berhenti saat duel dijeda.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';
import { jagged, zigzag } from './bolt.js';
import { makeBull, poseBull } from './bull.js';
import { makeMantis, makeSawSlash, poseMantis } from './mantis.js';
import { makeStorm, poseStorm } from './storm.js';
import { makeWolf, makeWolfStorm, poseWolf } from './wolf.js';

export const SPIRIT_FADE = 0.6;
const up = new THREE.Vector3(0, 1, 0);
const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
const easeIn = t => t ** 3;

// Bahan "roh": dua tingkat bayangan seperti anime, tepinya menyala.
function spirit(color, fade, rim = 0xffffff) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, rim: { value: new THREE.Color(rim) }, fade },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 position_ = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = -position_.xyz;
        gl_Position = projectionMatrix * position_;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform vec3 rim;
      uniform float fade;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float light = smoothstep(0.12, 0.2, dot(normal, normalize(vec3(0.35, 0.7, 0.6))));
        float edge = smoothstep(0.62, 0.8, 1.0 - abs(dot(normal, normalize(vView))));
        gl_FragColor = vec4(mix(color * (0.38 + 0.67 * light), rim, edge * 0.55), fade);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
  });
}

// Garis tepi tinta: salinan sisi belakang yang sedikit lebih besar. Hanya untuk bentuk dasar yang
// berpusat di titik asalnya.
const outlined = new Set(['BoxGeometry', 'ConeGeometry', 'CylinderGeometry', 'IcosahedronGeometry', 'OctahedronGeometry']);

function energy(color, opacity) {
  const material = new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  material.userData.opacity = opacity;
  return material;
}

function part(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.frustumCulled = false;
  parent.add(mesh);
  if (material.userData.ink && outlined.has(geometry.type)) {
    const line = new THREE.Mesh(geometry, material.userData.ink);
    line.scale.setScalar(1.09);
    line.frustumCulled = false;
    mesh.add(line);
  }
  return mesh;
}

const cone = (radius, height, sides = 6) => new THREE.ConeGeometry(radius, height, sides);
const tube = (points, radius, segments = 24) => new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point))), segments, radius, 6);

function palette(color, fade) {
  const base = new THREE.Color(color);
  const ink = spirit(0x070a22, fade, 0x070a22);
  ink.side = THREE.BackSide;
  const solid = (...args) => {
    const material = spirit(...args);
    material.userData.ink = ink;
    return material;
  };
  return {
    body: solid(base, fade),
    dark: solid(base.clone().multiplyScalar(0.22), fade, base),
    gold: solid(0xffb300, fade),
    red: solid(0xd81e2c, fade, 0xffc233),
    white: solid(0xdfe6ff, fade),
    hot: energy(0xffffff, 1),
    glow: energy(base, 0.5),
    ink,
  };
}

// Lingkaran pemanggilan di lantai.
function makeCircle(colors) {
  const group = new THREE.Group();
  const flat = [-Math.PI / 2, 0, 0];
  part(group, new THREE.RingGeometry(3.3, 3.6, 64), colors.glow, [0, 0, 0], flat);
  part(group, new THREE.RingGeometry(2.3, 2.4, 64), colors.glow, [0, 0, 0], flat);
  for (const turn of [0, Math.PI / 3]) {
    part(group, new THREE.RingGeometry(2.55, 2.75, 3, 1), colors.glow, [0, 0, 0], [-Math.PI / 2, 0, turn]);
  }
  return group;
}

function makeDragon(colors) {
  const head = new THREE.Group();
  const skull = new THREE.IcosahedronGeometry(0.9, 1);
  part(head, skull, colors.body, [0, 0, 0], [0, 0, 0], [0.95, 0.8, 1.15]);
  part(head, new THREE.CylinderGeometry(0.3, 0.62, 1.5, 6), colors.body, [0, 0.08, 1.45], [Math.PI / 2, 0, 0], [1, 1, 0.75]);
  part(head, cone(0.16, 0.6), colors.gold, [0, 0.55, 1.9], [-0.5, 0, 0]);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.35, 0.3);
  part(jaw, new THREE.CylinderGeometry(0.18, 0.45, 1.8, 6), colors.white, [0, -0.1, 0.9], [Math.PI / 2, 0, 0], [1, 1, 0.55]);
  head.add(jaw);
  for (const side of [-1, 1]) {
    for (let tooth = 0; tooth < 3; tooth++) {
      part(head, cone(0.09, 0.34, 4), colors.white, [side * 0.3, -0.32, 1.15 + tooth * 0.4], [Math.PI, 0, 0]);
      part(jaw, cone(0.08, 0.28, 4), colors.white, [side * 0.26, 0.08, 0.7 + tooth * 0.4]);
    }
    part(head, new THREE.SphereGeometry(0.17, 8, 6), colors.hot, [side * 0.55, 0.3, 0.8]);
    part(head, cone(0.28, 1.1), colors.dark, [side * 0.55, 0.62, 0.5], [-1.9, 0, -side * 0.35]);
    // Tanduk bercabang dan kumis panjang.
    part(head, tube([[side * 0.4, 0.6, -0.1], [side * 0.8, 1.25, -0.8], [side * 0.9, 1.5, -1.9]], 0.15, 12), colors.gold);
    part(head, tube([[side * 0.72, 1.15, -0.65], [side * 1.25, 1.75, -0.75]], 0.09, 6), colors.gold);
    part(head, tube([[side * 0.3, 0, 2], [side * 1.4, 0.5, 1.6], [side * 2, -0.1, 0.3], [side * 2.6, 0.4, -1.4]], 0.055), colors.white);
    for (let mane = 0; mane < 3; mane++) {
      part(head, cone(0.3, 1.5, 4), colors.white, [side * 0.65, 0.35 - mane * 0.4, -0.75],
        [-1.75 - mane * 0.15, 0, -side * 0.7]);
    }
  }
  head.scale.setScalar(1.3);

  const ball = new THREE.IcosahedronGeometry(1, 1);
  const spike = cone(0.5, 1.5, 4);
  const fin = cone(0.3, 1.6, 3);
  const segments = Array.from({ length: 34 }, (_, index) => {
    const radius = 0.68 * (1 - index / 37) + 0.08;
    const segment = new THREE.Group();
    part(segment, ball, index % 2 ? colors.body : colors.dark, [0, 0, 0], [0, 0, 0], [radius, radius * 0.92, radius * 1.3]);
    part(segment, ball, colors.white, [0, -radius * 0.35, 0], [0, 0, 0], [radius * 0.72, radius * 0.72, radius * 1.1]);
    part(segment, spike, colors.gold, [0, radius * 1.15, -0.1], [-0.7, 0, 0], [radius * 0.55, radius * 0.75, radius * 0.3]);
    if (index % 7 === 3) {
      for (const side of [-1, 1]) {
        part(segment, fin, colors.white, [side * radius * 1.4, -radius * 0.2, -0.2], [-1.2, 0, -side * 1.25], [radius, radius, radius * 0.3]);
      }
    }
    return segment;
  });
  return { head, jaw, segments };
}

// Pedang panjang serupa bilah hidung Skyfang: perak, bergaris emas, dan ujungnya diberi nama
// supaya arah tebasan bisa diperiksa.
function makeSword(colors) {
  const sword = new THREE.Group();
  sword.name = 'sword';
  const box = new THREE.BoxGeometry(1, 1, 1);
  part(sword, new THREE.CylinderGeometry(0.17, 0.17, 1.1, 8), colors.dark, [0, 0, -0.15], [Math.PI / 2, 0, 0]);
  part(sword, new THREE.OctahedronGeometry(0.3), colors.gold, [0, 0, -0.85]);
  part(sword, box, colors.gold, [0, 0, 0.5], [0, 0, 0], [0.4, 1.9, 0.3]);
  part(sword, new THREE.OctahedronGeometry(0.22), colors.red, [0.22, 0, 0.5]);
  part(sword, box, colors.white, [0, 0, 2.3], [0, 0, 0], [0.16, 0.8, 3.3]);
  part(sword, cone(1, 1, 4), colors.white, [0, 0, 4.45], [Math.PI / 2, 0, 0], [0.08, 1, 0.4]);
  for (const side of [-1, 1]) part(sword, box, colors.gold, [side * 0.1, 0, 2.2], [0, 0, 0], [0.05, 0.18, 2.9]);
  // Kilau di sekeliling bilah.
  part(sword, box, colors.glow, [0, 0, 2.55], [0, 0, 0], [0.08, 1.25, 3.9]);
  const tip = new THREE.Object3D();
  tip.name = 'sword-tip';
  tip.position.z = 4.95;
  sword.add(tip);
  return sword;
}

// Perisai layang-layang, merah berbingkai putih seperti pelindung pipi Skyfang.
function makeShield(colors) {
  const shield = new THREE.Group();
  shield.name = 'shield';
  const kite = new THREE.Shape();
  kite.moveTo(-1.45, 1.5);
  kite.quadraticCurveTo(0, 2.15, 1.45, 1.5);
  kite.quadraticCurveTo(1.45, -0.8, 0, -2.4);
  kite.quadraticCurveTo(-1.45, -0.8, -1.45, 1.5);
  const plate = new THREE.ExtrudeGeometry(kite, { depth: 0.16, bevelEnabled: false });
  [[colors.dark, 1.09, 0], [colors.white, 1, 0.1], [colors.red, 0.8, 0.2], [colors.body, 0.52, 0.28]]
    .forEach(([material, scale, z]) => part(shield, plate, material, [0, 0, z], [0, 0, 0], [scale, scale, 1]));
  part(shield, new THREE.BoxGeometry(1, 1, 1), colors.gold, [0, -0.1, 0.48], [0, 0, 0], [0.22, 2.5, 0.08]);
  part(shield, new THREE.BoxGeometry(1, 1, 1), colors.gold, [0, 0.5, 0.48], [0, 0, 0], [1.6, 0.22, 0.08]);
  part(shield, new THREE.OctahedronGeometry(0.34), colors.hot, [0, 0.5, 0.56], [0, 0, 0], [1, 1, 0.5]);
  return shield;
}

function makeKnight(colors) {
  const root = new THREE.Group();
  const ball = new THREE.IcosahedronGeometry(1, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  // Badan atas; bagian bawahnya meruncing jadi pusaran energi.
  part(root, new THREE.CylinderGeometry(1.45, 0.75, 1.9, 6), colors.body, [0, 3.45, 0], [0, 0, 0], [1, 1, 0.72]);
  part(root, new THREE.CylinderGeometry(0.75, 0.9, 0.9, 6), colors.dark, [0, 2.15, 0], [0, 0, 0], [1, 1, 0.72]);
  part(root, new THREE.CylinderGeometry(0.95, 0.95, 0.28, 6), colors.gold, [0, 2.55, 0], [0, 0, 0], [1, 1, 0.75]);
  part(root, cone(0.9, 2.6, 6), colors.dark, [0, 0.5, 0], [Math.PI, 0, 0]);
  part(root, new THREE.OctahedronGeometry(0.55), colors.gold, [0, 3.55, 1.0], [0, 0, 0], [1, 1.35, 0.45]);
  part(root, new THREE.OctahedronGeometry(0.24), colors.hot, [0, 3.55, 1.28]);
  for (const side of [-1, 1]) {
    part(root, box, colors.white, [side * 0.55, 3.95, 0.93], [0, side * 0.2, side * 0.55], [0.95, 0.2, 0.16]);
    part(root, box, colors.body, [side * 0.55, 1.75, 0.5], [0.25, 0, side * 0.2], [0.75, 1.1, 0.2]);
    // Pelindung bahu besar.
    part(root, ball, colors.body, [side * 1.75, 4.25, 0], [0, 0, side * 0.4], [1.05, 0.78, 1]);
    part(root, ball, colors.gold, [side * 1.8, 3.95, 0], [0, 0, side * 0.4], [1.1, 0.25, 1.05]);
    part(root, cone(0.34, 1.5, 4), colors.white, [side * 2.35, 5.05, 0], [0, 0, -side * 0.7]);
  }
  const helmet = new THREE.Group();
  helmet.position.set(0, 5.15, 0.05);
  part(helmet, ball, colors.body, [0, 0, 0], [0, Math.PI / 5, 0], [0.72, 0.82, 0.72]);
  part(helmet, box, colors.dark, [0, -0.08, 0.55], [0, 0, 0], [0.82, 0.5, 0.22]);
  part(helmet, box, colors.hot, [0, 0, 0.68], [0, 0, 0], [0.66, 0.1, 0.04]);
  part(helmet, cone(0.3, 0.8, 4), colors.gold, [0, -0.55, 0.5], [Math.PI, 0, 0], [1, 1, 0.5]);
  for (const side of [-1, 1]) {
    part(helmet, tube([[side * 0.45, 0.4, 0.3], [side * 1.25, 0.9, 0.15], [side * 1.35, 2, -0.1]], 0.16, 12), colors.gold);
  }
  part(helmet, cone(0.2, 1.7, 4), colors.gold, [0, 1.3, 0.1], [-0.15, 0, 0]);
  root.add(helmet);

  const capeGeometry = new THREE.PlaneGeometry(3.8, 4.4, 8, 10);
  const capeRest = capeGeometry.attributes.position.array.slice();
  part(root, capeGeometry, colors.dark, [0, 2.5, -1.05], [0.16, 0, 0]);

  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group();
    arm.position.set(side * 1.75, 4, 0.1);
    part(arm, new THREE.CylinderGeometry(0.34, 0.3, 1.3, 6), colors.dark, [0, -0.75, 0]);
    part(arm, new THREE.CylinderGeometry(0.46, 0.62, 1.25, 6), colors.body, [0, -1.9, 0]);
    part(arm, box, colors.gold, [0, -1.35, 0], [0, 0, 0], [1.05, 0.2, 1.05]);
    part(arm, ball, colors.body, [0, -2.7, 0], [0, 0, 0], [0.55, 0.55, 0.55]);
    root.add(arm);
    return arm;
  });

  const sword = makeSword(colors);
  sword.position.set(0, -2.7, 0);
  arms[1].add(sword);
  const shield = makeShield(colors);
  shield.position.set(-0.55, -2.7, 0.55);
  arms[0].add(shield);
  return { root, arms, sword, shield, capeGeometry, capeRest };
}

function makePhoenix(colors) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const gem = new THREE.OctahedronGeometry(1);
  const ball = new THREE.IcosahedronGeometry(1, 1);
  // Bulu: belah ketupat pipih dari pangkal ke arah `angle` pada bidang sayap.
  const feather = (parent, material, base, angle, length, width, depth = 0) => part(parent, gem, material,
    [base[0] + Math.cos(angle) * length / 2, base[1] + Math.sin(angle) * length / 2, depth],
    [0, 0, angle], [length / 2, width / 2, 0.1]);

  part(root, ball, colors.body, [0, 0, 0], [0.25, 0, 0], [0.8, 0.85, 1.5]);
  part(root, ball, colors.gold, [0, -0.2, 0.55], [0.25, 0, 0], [0.62, 0.66, 1]);
  part(root, new THREE.OctahedronGeometry(0.28), colors.hot, [0, -0.1, 1.55]);
  // Leher melengkung, kepala, paruh kait, dan jambul.
  part(root, new THREE.CylinderGeometry(0.3, 0.55, 1.5, 6), colors.body, [0, 0.9, 1.25], [0.65, 0, 0]);
  part(root, ball, colors.body, [0, 1.6, 1.85], [0, 0, 0], [0.45, 0.45, 0.6]);
  part(root, cone(0.24, 0.95, 4), colors.gold, [0, 1.5, 2.65], [Math.PI / 2 + 0.2, 0, 0]);
  part(root, cone(0.14, 0.4, 4), colors.gold, [0, 1.24, 3.02], [Math.PI - 0.3, 0, 0]);
  for (const side of [-1, 1]) {
    part(root, new THREE.SphereGeometry(0.1, 8, 6), colors.hot, [side * 0.34, 1.72, 2.2]);
  }
  [[2.2, colors.gold, 0.55], [1.8, colors.red, 0.85], [1.4, colors.gold, 1.15]].forEach(([length, material, tilt]) => {
    part(root, gem, material, [0, 1.9 + Math.sin(tilt) * length / 2, 1.7 - Math.cos(tilt) * length / 2],
      [tilt, 0, 0], [0.08, 0.16, length / 2]);
  });

  const wings = [-1, 1].map(side => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.55, 0.45, 0.25);
    const elbow = new THREE.Group();
    elbow.position.set(side * 2.5, 0.7, 0);
    const toward = degrees => (side > 0 ? degrees : 180 - degrees) * Math.PI / 180;
    feather(shoulder, colors.gold, [0, 0], toward(16), 2.9, 0.75, 0.12);
    // Bulu sekunder menjuntai di lengan dalam.
    [-72, -62, -52, -44, -36].forEach((angle, index) => {
      const base = [side * (0.3 + index * 0.55), 0.05 + index * 0.16];
      feather(shoulder, index % 2 ? colors.red : colors.body, base, toward(angle), 2.3 + index * 0.18, 0.75, -0.02 * index);
      feather(shoulder, colors.gold, base, toward(angle), 1.1, 0.6, 0.13);
    });
    // Bulu primer mengipas di ujung sayap.
    [62, 44, 26, 9, -8, -24].forEach((angle, index) => {
      const length = [3, 3.7, 4.1, 3.8, 3.2, 2.6][index];
      feather(elbow, index % 2 ? colors.body : colors.red, [0, 0], toward(angle), length, 0.8, -0.04 * index);
      feather(elbow, colors.gold, [0, 0], toward(angle), length * 0.45, 0.55, 0.14);
    });
    shoulder.add(elbow);
    root.add(shoulder);
    return { shoulder, elbow, side };
  });

  // Lima ekor panjang; tiap ruas diberi gelombang sendiri.
  const tails = [-2, -1, 0, 1, 2].map(spread => {
    const links = Array.from({ length: spread % 2 ? 6 : 8 }, (_, index) => {
      const material = index < 2 ? colors.body : index % 2 ? colors.gold : colors.red;
      return part(root, gem, material, [0, 0, 0], [0, 0, 0], [0.3 - index * 0.02, 0.1, 0.65]);
    });
    links.push(part(root, gem, colors.gold, [0, 0, 0], [0, 0, 0], [0.55, 0.14, 0.8]));
    links.push(part(links.at(-1), gem, colors.hot, [0, 0, 0], [0, 0, 0], [0.45, 1.3, 0.45]));
    return { spread, links: links.slice(0, -1) };
  });

  // Lidah api di belakang badan.
  const flames = Array.from({ length: 9 }, (_, index) => part(root, cone(0.28, 1.6, 5), colors.glow,
    [Math.sin(index * 2.4) * 0.9, Math.cos(index * 1.7) * 0.6, -1.2 - index * 0.45], [-Math.PI / 2, 0, 0]));
  return { root, wings, tails, flames };
}

// Serangan di posisi lawan: tebasan bulan sabit, pecahan batu, ledakan api, badai, atau pilar petir.
function makeImpact(kind, colors, fade) {
  if (kind === 'wolf') return makeWolfStorm(colors, kit);
  if (kind === 'mantis') return makeSawSlash(colors, { ...kit, fade });
  const group = new THREE.Group();
  if (kind === 'sword') {
    // Bulan sabit tegak searah tebasan, lalu gelombang angin di lantai.
    const slash = new THREE.Group();
    slash.name = 'slash';
    [[3.6, 0.34, colors.glow], [3.6, 0.12, colors.hot], [2.7, 0.1, colors.glow]].forEach(([radius, width, material]) => {
      part(slash, new THREE.TorusGeometry(radius, width, 6, 48, Math.PI * 1.05), material,
        [0, 1.6, -0.6], [0, -Math.PI / 2, -0.35]);
    });
    group.add(slash);
    for (const radius of [1.8, 2.8, 3.8]) {
      part(group, new THREE.TorusGeometry(radius, 0.09, 6, 48), radius > 3 ? colors.glow : colors.hot,
        [0, 0.25, 0], [Math.PI / 2, 0, 0]);
    }
  } else if (kind === 'dragon') {
    for (let i = 0; i < 14; i++) {
      const angle = i / 14 * Math.PI * 2;
      const height = 1.4 + (i % 3) * 0.8;
      part(group, cone(0.45, height, 4), i % 3 ? colors.dark : colors.gold,
        [Math.cos(angle) * 2.2, height / 2, Math.sin(angle) * 2.2], [Math.sin(angle) * 0.45, 0, -Math.cos(angle) * 0.45]);
    }
  } else if (kind === 'phoenix') {
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * Math.PI * 2;
      const height = 2 + (i % 4) * 0.7;
      const reach = i % 2 ? 2.4 : 1.4;
      part(group, cone(0.55, height, 5), i % 2 ? colors.glow : colors.hot,
        [Math.cos(angle) * reach, height / 2, Math.sin(angle) * reach], [Math.sin(angle) * 0.3, 0, -Math.cos(angle) * 0.3]);
    }
    for (const radius of [2.9, 3.7]) {
      part(group, new THREE.TorusGeometry(radius, 0.13, 6, 48), colors.gold, [0, 0.2, 0], [Math.PI / 2, 0, 0]);
    }
  } else {
    const bolt = (offset, radius) => zigzag([0, 0, 0], [0, 14.4, 0], offset, radius, 10);
    part(group, jagged(bolt(0, 0.7), 0.11), colors.hot);
    part(group, jagged(bolt(2, 1.1), 0.05), colors.hot);
    part(group, jagged(bolt(0, 0.7), 0.3), colors.glow);
  }
  return group;
}

const kit = { part, cone, tube, energy, spirit };

export class Spirits {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
  }

  summon(kind, color, caster, victim) {
    this.clear();
    this.kind = kind;
    this.fade = { value: 1 };
    this.group = new THREE.Group();
    const colors = palette(color, this.fade);
    this.colors = colors;
    const from = new THREE.Vector3(caster.x, 0, caster.z);
    const to = new THREE.Vector3(victim.x, 0, victim.z);
    const forward = to.clone().sub(from).normalize();
    if (!forward.lengthSq()) forward.set(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(up, forward);
    Object.assign(this, { from, to, forward });

    this.circle = makeCircle(colors);
    this.circle.position.copy(from).setY(0.06);
    this.impact = makeImpact(kind, colors, this.fade);
    this.impact.position.copy(to);
    this.group.add(this.circle, this.impact);

    if (kind === 'dragon') {
      this.dragon = makeDragon(colors);
      const at = (along, across, height) => from.clone().addScaledVector(forward, along).addScaledVector(side, across).setY(height);
      // Naga melilit naik dari lingkaran pemanggilan, lalu menukik ke lawan.
      this.path = new THREE.CatmullRomCurve3([
        at(-1, 0, -7), at(0.5, 3.2, 0.4), at(-3.4, 0.5, 2.2), at(-0.5, -3.4, 3.6), at(1.6, 0.6, 4.8),
        at(-2.2, 1.2, 6.6), to.clone().addScaledVector(forward, -1.2).setY(1.4),
        to.clone().addScaledVector(forward, 6).setY(3),
      ]);
      this.path.arcLengthDivisions = 400;
      const lengths = this.path.getLengths(400);
      this.marks = { length: lengths[400], rise: lengths[Math.round(400 * 5 / 7)], hit: lengths[Math.round(400 * 6 / 7)] };
      this.group.add(this.dragon.head, ...this.dragon.segments);
    } else if (kind === 'phoenix') {
      this.bird = makePhoenix(colors);
      this.group.add(this.bird.root);
    } else if (kind === 'wolf') {
      this.wolf = makeWolf(colors, kit);
      this.group.add(this.wolf.root);
    } else if (kind === 'mantis') {
      this.mantis = makeMantis(colors, { ...kit, fade: this.fade });
      this.group.add(this.mantis.root, ...this.mantis.saws);
    } else if (kind === 'thunder') {
      this.bull = makeBull(colors, kit);
      this.group.add(this.bull.root);
    } else {
      this.knight = makeKnight(colors);
      this.knight.root.rotation.y = Math.atan2(forward.x, forward.z);
      this.group.add(this.knight.root);
      const slash = this.impact.getObjectByName('slash');
      if (slash) slash.rotation.y = this.knight.root.rotation.y;
    }
    if (kind === 'thunder') {
      this.storm = makeStorm(colors, { ...kit, fade: this.fade });
      this.storm.position.copy(to);
      this.group.add(this.storm);
    }
    this.scene.add(this.group);
  }

  // `time` dalam detik sejak dipanggil. Mengembalikan false setelah roh selesai memudar.
  pose(time, calm = false) {
    if (!this.group) return false;
    const total = SUMMON.rise + SUMMON.strike;
    if (time > total + SPIRIT_FADE) {
      this.clear();
      return false;
    }
    const rise = calm ? 1 : easeOut(clamp(time / (SUMMON.rise * 0.8)));
    const attack = easeIn(clamp((time - SUMMON.rise - SUMMON.strike * 0.3) / (SUMMON.strike * 0.7)));
    const after = clamp((time - total) / SPIRIT_FADE);
    const clock = calm ? 0 : time;
    this.fade.value = (1 - after) * clamp(time * 4 + (calm ? 1 : 0));
    for (const material of [this.colors.glow, this.colors.hot]) material.opacity = material.userData.opacity * this.fade.value;

    this.circle.rotation.y = clock * 1.4;
    this.circle.scale.setScalar(calm ? 1 : 0.3 + 0.7 * easeOut(clamp(time * 2.4)));
    this.circle.visible = time < total;

    const struck = time > total - 0.22;
    this.impact.visible = struck;
    const swell = calm ? 1 : 0.6 + 0.4 * easeOut(clamp((time - total + 0.22) / 0.4)) + after * 0.5;
    this.impact.scale.set(swell, this.kind === 'thunder' ? 1 : swell, swell);

    if (this.dragon) this.poseDragon(clock, calm, rise, attack, after);
    else if (this.bird) this.posePhoenix(clock, rise, attack, after);
    else if (this.wolf) poseWolf(this, clock, rise, attack, after);
    else if (this.mantis) poseMantis(this, time, calm, rise, attack, after);
    else if (this.bull) poseBull(this, clock, rise, attack, after);
    else this.poseKnight(clock, rise, attack, after);
    if (this.storm) poseStorm(this.storm, time, calm, after);
    return true;
  }

  poseDragon(time, calm, rise, attack, after) {
    const { length, rise: apex, hit } = this.marks;
    let reach = apex * rise;
    if (time >= SUMMON.rise) reach = apex + (hit - apex) * attack;
    if (calm) reach = time < SUMMON.rise ? apex : hit;
    reach += (length - hit) * after + (time < SUMMON.rise ? Math.sin(time * 5) * 0.15 : 0);
    const point = new THREE.Vector3();
    const place = (object, distance) => {
      object.visible = distance > 0;
      if (!object.visible) return;
      const u = Math.min(1, distance / length);
      this.path.getPointAt(u, object.position);
      this.path.getTangentAt(u, point);
      object.lookAt(point.add(object.position));
    };
    place(this.dragon.head, reach);
    this.dragon.segments.forEach((segment, index) => {
      place(segment, reach - 1.15 - index * 0.5);
      segment.position.y += Math.sin(time * 8 - index * 0.55) * 0.14;
    });
    // Sebelum menukik kepala menoleh ke lawan dan mengaum.
    if (time < SUMMON.rise && rise > 0.85) this.dragon.head.lookAt(this.to.x, 3, this.to.z);
    this.dragon.jaw.rotation.x = 0.12 + 0.55 * clamp((time - SUMMON.rise * 0.6) * 3);
  }

  poseKnight(time, rise, attack, after) {
    const { root, arms, sword, shield, capeGeometry, capeRest } = this.knight;
    const gap = this.from.distanceTo(this.to);
    const lunge = attack * Math.max(0, gap - 3.2);
    const back = -2.4 * (1 - attack);
    root.position.copy(this.from).addScaledVector(this.forward, back + lunge);
    root.position.y = -7 * (1 - rise) + (time < SUMMON.rise ? Math.sin(time * 4) * 0.12 : 0.1) + after * 1.5;
    root.scale.setScalar(0.7 + 0.3 * rise + after * 0.15);

    const windup = easeOut(clamp((time - SUMMON.rise * 0.6) / 0.5));
    const [left, right] = arms;
    left.rotation.set(-0.5 * windup, 0, -0.45);
    // Perisai tetap tegak di depan badan; pedang diangkat melewati kepala lalu ditebaskan.
    left.rotation.set(-1.15 * windup + 0.35 * attack, 0, -0.12);
    shield.rotation.x = -left.rotation.x;
    right.rotation.set(-2.6 * windup + 2 * attack, 0, 0.22);
    sword.rotation.x = -1.2 + 1.5 * windup + 0.7 * attack;

    const position = capeGeometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const hang = clamp((2.2 - capeRest[i * 3 + 1]) / 4.4);
      position.setZ(i, capeRest[i * 3 + 2] + Math.sin(time * 6 + capeRest[i * 3] * 1.6 + hang * 4) * 0.4 * hang - attack * 0.8 * hang);
    }
    position.needsUpdate = true;
  }

  posePhoenix(time, rise, attack, after) {
    const { root, wings, tails, flames } = this.bird;
    const { from, to, forward } = this;
    const hover = from.clone().addScaledVector(forward, -1);
    hover.y = -5 + 9.2 * rise + Math.sin(time * 3.2) * 0.25;
    // Menukik lewat lengkungan tinggi, lalu menembus lawan dan naik lagi.
    const crest = from.clone().lerp(to, 0.35).setY(8.5);
    const land = to.clone().setY(1.8);
    root.position.copy(hover).multiplyScalar((1 - attack) ** 2)
      .addScaledVector(crest, 2 * (1 - attack) * attack)
      .addScaledVector(land, attack ** 2)
      .addScaledVector(forward, after * 7);
    root.position.y += after * 5;
    root.scale.setScalar(0.55 + 0.3 * rise + after * 0.2);
    // Saat melayang ia agak menghadap penonton supaya sayapnya terbentang.
    root.rotation.y = Math.atan2(forward.x, forward.z) * (0.35 + 0.65 * attack);
    root.rotation.x = 0.55 * attack * (1 - after) - 0.4 * after;

    const beat = Math.sin(time * 7) * (1 - attack * 0.8);
    const open = easeOut(clamp((time - SUMMON.rise * 0.35) / 0.5));
    for (const { shoulder, elbow, side } of wings) {
      shoulder.rotation.set(0, side * (1.15 * (1 - open) + 1.05 * attack), side * (beat * 0.32 + 0.12));
      elbow.rotation.z = side * (Math.sin(time * 7 - 0.9) * 0.28 * (1 - attack) - 0.4 * (1 - open));
    }
    for (const { spread, links } of tails) {
      links.forEach((link, index) => {
        link.position.set(
          spread * (0.25 + index * 0.24 * (1 - attack * 0.6)),
          Math.sin(time * 6 - index * 0.7 + spread) * 0.07 * index - index * index * 0.04 * (1 - attack),
          -1.6 - index * 0.85);
      });
    }
    flames.forEach((flame, index) => {
      flame.scale.set(1, 0.6 + 0.6 * Math.abs(Math.sin(time * 11 + index * 1.9)) + attack, 1);
    });
  }

  clear() {
    if (!this.group) return;
    this.scene.remove(this.group);
    const materials = new Set(Object.values(this.colors));
    this.group.traverse(child => child.geometry?.dispose());
    for (const material of materials) material.dispose();
    this.group = this.dragon = this.knight = this.bull = this.bird = this.wolf = this.mantis = this.storm = null;
  }
}
