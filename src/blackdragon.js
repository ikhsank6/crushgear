// Jurus Onyx: naga hitam keluar dari kabut, mengitari lawan, dan membuka lubang hitam yang
// menyedot gearnya sebelum runtuh. Semua dihitung dari waktu, jadi ikut berhenti saat jeda.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';

const total = SUMMON.rise + SUMMON.strike;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = t => t * t * (3 - 2 * t);
const scramble = value => {
  const x = Math.sin(value * 57.31) * 43758.5453;
  return x - Math.floor(x);
};

// Tekstur bulat dibuat sekali lalu dipakai ulang oleh semua pemanggilan.
function disc(alphaAt) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - 31.5) / 31.5;
      const dy = (y - 31.5) / 31.5;
      data.set([255, 255, 255, Math.round(255 * clamp(alphaAt(Math.hypot(dx, dy), Math.atan2(dy, dx))))], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const puffTexture = disc((r, a) => Math.max(0, 1 - r) ** 1.3 * (1.05 + 0.35 * Math.sin(a * 3 + r * 9)));
const ringTexture = disc(r => Math.exp(-(((r - 0.7) / 0.04) ** 2)) + 0.4 * Math.exp(-(((r - 0.72) / 0.14) ** 2)));

function sprite(color, map, blending = THREE.NormalBlending) {
  const item = new THREE.Sprite(new THREE.SpriteMaterial({
    color, map, blending, transparent: true, depthWrite: false, toneMapped: false,
  }));
  item.frustumCulled = false;
  return item;
}

const MIST = [0x020104, 0x0d0716, 0x050307, 0x1a1008];

function makeMist() {
  const group = new THREE.Group();
  group.name = 'black-mist';
  // Separuh pertama menggenang di lantai, separuh kedua mengikuti badan naga.
  const puffs = Array.from({ length: 56 }, (_, index) => sprite(MIST[index % MIST.length], puffTexture));
  group.add(...puffs);
  return { group, puffs };
}

function makeHole() {
  const group = new THREE.Group();
  group.name = 'black-hole';
  group.visible = false;

  const core = new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, toneMapped: false }));
  const halo = sprite(0x6b2b8f, puffTexture, THREE.AdditiveBlending);
  halo.scale.setScalar(8.5);
  const ring = sprite(0xffd27a, ringTexture, THREE.AdditiveBlending);
  ring.scale.setScalar(3.75);

  // Piringan gas: lengan spiral emas yang berubah ungu di tepi luar.
  const disk = new THREE.Mesh(new THREE.RingGeometry(1.42, 4.2, 96, 8), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, fade: { value: 1 } },
    vertexShader: `
      varying vec2 vAt;
      void main() {
        vAt = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform float fade;
      varying vec2 vAt;
      void main() {
        float radius = length(vAt);
        float angle = atan(vAt.y, vAt.x);
        float arms = 0.5 + 0.5 * sin(angle * 3.0 + radius * 4.4 + time * 9.0);
        float fine = 0.5 + 0.5 * sin(angle * 11.0 + radius * 9.0 + time * 13.0);
        float body = smoothstep(4.2, 1.7, radius) * smoothstep(1.42, 1.65, radius);
        vec3 color = mix(vec3(0.34, 0.07, 0.55), vec3(1.0, 0.62, 0.16), smoothstep(3.6, 1.6, radius));
        gl_FragColor = vec4(color, body * (0.22 + 0.58 * arms * arms + 0.2 * fine) * fade);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  disk.rotation.x = -Math.PI / 2 + 0.34;

  const count = 110;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const dust = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xffc56b, size: 0.16, map: puffTexture, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  dust.frustumCulled = false;

  group.add(halo, disk, core, ring, dust);
  return { group, core, halo, ring, disk, dust, count };
}

export function makeBlackDragon(colors, { surface, model, energy }) {
  const skin = colors.skin;
  // Disimpan di `skin` supaya ikut memudar dan dibuang bersama bahan roh lain.
  Object.assign(skin, {
    obsidian: surface(new THREE.Color(0x15111c), { metalness: 0.55, roughness: 0.42, rim: 0xc98a2c, strength: 0.85, glow: 0.05 }),
    fur: surface(new THREE.Color(0x0e0b12), { metalness: 0.05, roughness: 0.85, rim: 0x9a7a52, strength: 0.6, glow: 0.03 }),
    ember: surface(new THREE.Color(0xa86c14), { metalness: 0.85, roughness: 0.3, rim: 0xffd27a, strength: 0.6, glow: 0.5 }),
    ivory: surface(new THREE.Color(0xeadfc4), { metalness: 0.1, roughness: 0.5, rim: 0xfff4dc, strength: 0.35, glow: 0.28 }),
  });
  const eye = energy(0xffb020, 1);
  const materials = { ...skin, hot: eye };

  const head = new THREE.Group();
  model(head, 'onyx_head', materials);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.3, 0.3);
  model(jaw, 'onyx_jaw', materials);
  head.add(jaw);
  head.scale.setScalar(1.35);

  const radiusAt = index => (index < 4 ? 0.52 : 0.66 * (1 - (index - 4) / 31) + 0.1);
  const segments = Array.from({ length: 30 }, (_, index) => {
    const segment = new THREE.Group();
    model(segment, 'onyx_segment', materials).scale.setScalar(radiusAt(index));
    return segment;
  });
  const claws = [[4, 0.95], [15, 0.82]].flatMap(([index, size]) => [1, -1].map(side => {
    const claw = new THREE.Group();
    claw.position.set(side * radiusAt(index) * 0.72, -radiusAt(index) * 0.25, 0);
    model(claw, 'onyx_claw', materials).scale.set(side * size, size, size);
    segments[index].add(claw);
    return claw;
  }));
  model(segments.at(-1), 'onyx_tail', materials).scale.setScalar(0.85);

  const mist = makeMist();
  const hole = makeHole();
  // Pendar amber di belakang kepala supaya siluet hitamnya terbaca di arena yang gelap.
  const aura = sprite(0xb86a12, puffTexture, THREE.AdditiveBlending);

  function dispose() {
    for (const item of [...mist.puffs, aura, hole.halo, hole.ring]) item.material.dispose();
    for (const item of [hole.core, hole.disk, hole.dust]) {
      item.geometry.dispose();
      item.material.dispose();
    }
    eye.dispose();
  }

  return { head, jaw, segments, claws, mist, hole, aura, eye, dispose, objects: [head, ...segments, mist.group, hole.group, aura] };
}

// Jalur naga: melingkar naik dari kabut di dekat pemanggil, lalu mengitari lubang hitam.
export function blackDragonPath(from, to, forward, side) {
  // Kamera jurus ada di sisi z positif; lengkungan besar selalu ke sisi seberang supaya lubang tidak tertutup badan.
  const away = side.z > 0 ? side.clone().negate() : side;
  const at = (origin, along, across, height) => origin.clone().addScaledVector(forward, along).addScaledVector(away, across).setY(height);
  const path = new THREE.CatmullRomCurve3([
    at(from, 0, 0, -6), at(from, -0.6, 2.4, 0.6), at(from, -2.8, -0.4, 1.8), at(from, -0.4, -2.6, 3), at(from, 1.4, 0.2, 4.1),
    at(from, -0.6, 1.3, 5.5),
    at(to, -4, 1.8, 6.4), at(to, 0, 4.2, 4.6), at(to, 3.6, 0.4, 3.6),
    at(to, 0.2, -3.8, 5.4), at(to, -1.2, -0.4, 9),
  ]);
  path.arcLengthDivisions = 400;
  const lengths = path.getLengths(400);
  // Titik ke-5 adalah tempatnya mengaum, titik ke-8 posisinya saat lubang runtuh.
  return { path, length: lengths[400], apex: lengths[200], hit: lengths[320] };
}

const tangent = new THREE.Vector3();
const audience = new THREE.Vector3();

export function poseBlackDragon(spirits, time, calm, rise, after) {
  const { head, jaw, segments, claws, mist, hole, aura, eye } = spirits.blackDragon;
  const { path, length, apex, hit } = spirits.marks;
  const { from, to } = spirits;
  const fade = spirits.fade.value;
  const clock = calm ? 0 : time;

  let reach = apex * rise;
  if (time >= SUMMON.rise) reach = apex + (hit - apex) * (calm ? 1 : smooth(clamp((time - SUMMON.rise) / SUMMON.strike)));
  reach += (length - hit) * after;
  const place = (object, distance) => {
    object.visible = distance > 0;
    if (!object.visible) return;
    const u = Math.min(1, distance / length);
    path.getPointAt(u, object.position);
    path.getTangentAt(u, tangent);
    object.lookAt(tangent.add(object.position));
  };
  place(head, reach);
  segments.forEach((segment, index) => {
    place(segment, reach - 1 - index * 0.43);
    segment.position.y += Math.sin(clock * 6 - index * 0.5) * 0.16;
  });
  claws.forEach((claw, index) => { claw.rotation.x = Math.sin(clock * 5 + index * 1.7) * 0.28; });
  // Sebelum menyerang ia menoleh ke penonton dan mengaum.
  if (time < SUMMON.rise && rise > 0.85) head.lookAt(audience.copy(from).lerp(to, 0.5).setY(3.6).setZ(audience.z + 10));
  jaw.rotation.x = 0.1 + 0.55 * clamp((time - SUMMON.rise * 0.6) * 3);
  eye.opacity = fade;
  aura.visible = head.visible;
  aura.position.copy(head.position).z -= 1.6;
  aura.scale.setScalar(7);
  aura.material.opacity = 0.34 * fade;

  mist.group.visible = !calm;
  const gathered = clamp(time / 0.5);
  mist.puffs.forEach((puff, index) => {
    const seed = scramble(index + 1);
    const turn = scramble(index + 11) * Math.PI * 2 + clock * (0.5 + seed * 0.7) * (index % 2 ? 1 : -1);
    if (index < 30) {
      const spread = (0.6 + scramble(index + 23) * 3.6) * (0.4 + 0.6 * gathered);
      puff.position.set(from.x + Math.cos(turn) * spread, 0.35 + seed * 1.5 + Math.sin(clock * 2 + index) * 0.2, from.z + Math.sin(turn) * spread);
      puff.scale.setScalar(2 + seed * 2.6);
      puff.visible = true;
      puff.material.opacity = 0.78 * gathered * fade;
    } else {
      const segment = segments[(index - 30) % segments.length];
      puff.visible = segment.visible;
      puff.position.copy(segment.position);
      puff.position.x += Math.cos(turn) * (0.5 + seed * 0.8);
      puff.position.y += Math.sin(turn) * (0.4 + seed * 0.7) - 0.2;
      puff.position.z -= 0.5 + seed * 0.6;
      puff.scale.setScalar(1.5 + seed * 1.9);
      puff.material.opacity = 0.62 * fade;
    }
    puff.material.rotation = turn * 0.6;
  });

  // Lubang hitam tumbuh sambil naga mendekat, penuh sesaat sebelum hantaman, lalu runtuh cepat.
  const open = smooth(clamp((time - SUMMON.rise * 0.75) / 0.9));
  const collapse = clamp((time - total) / 0.18);
  const size = (calm ? Number(time > SUMMON.rise * 0.75) : open) * (1 - collapse);
  hole.group.visible = size > 0.02;
  hole.group.position.set(to.x, 3.5, to.z);
  hole.group.scale.setScalar(Math.max(0.001, size));
  hole.disk.rotation.z = clock * 1.8;
  hole.disk.material.uniforms.time.value = clock;
  hole.disk.material.uniforms.fade.value = fade;
  hole.core.material.opacity = fade;
  hole.ring.material.opacity = fade;
  hole.halo.material.opacity = 0.55 * fade;
  hole.dust.visible = !calm;
  hole.dust.material.opacity = fade;
  const dust = hole.dust.geometry.attributes.position;
  for (let i = 0; i < hole.count; i++) {
    const fallen = (clock * (0.7 + scramble(i + 3) * 0.8) + scramble(i + 5)) % 1;
    const radius = 0.7 + (1 - fallen) ** 1.3 * 5.4;
    const angle = scramble(i + 9) * Math.PI * 2 + fallen * 7;
    dust.setXYZ(i, Math.cos(angle) * radius, (scramble(i + 17) - 0.55) * 3.6 * (1 - fallen), Math.sin(angle) * radius);
  }
  dust.needsUpdate = true;

  // Gear lawan terangkat dan berputar dua kali penuh, lalu dilepas saat lubangnya runtuh.
  const sucked = clamp((time - (total - 0.75)) / 0.75);
  const { pull } = spirits;
  pull.lift = calm ? 0 : time < total ? smooth(sucked) : 1 - clamp((time - total) / 0.25);
  pull.turn = calm || time >= total ? 0 : sucked * sucked * Math.PI * 4;
}

// Riak di lantai saat lubang hitam runtuh.
export function makeVoidImpact(colors, { part }) {
  const group = new THREE.Group();
  for (const [radius, width, material] of [[1.6, 0.16, colors.hot], [2.7, 0.22, colors.glow], [3.8, 0.1, colors.glow]]) {
    part(group, new THREE.TorusGeometry(radius, width, 6, 56), material, [0, 0.22, 0], [Math.PI / 2, 0, 0]);
  }
  return group;
}
