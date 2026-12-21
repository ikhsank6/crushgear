import * as THREE from 'three';
import { RING } from './config.js';

const straight = RING.halfStraight;
const radius = RING.radius;
const wallRadius = 15;
const gold = '#f5a924';
const ink = '#141922';
const chalk = '#e4dec5';
const tau = Math.PI * 2;

// Putar kamera ke atas mengitari sasaran, tanpa mengubah jarak atau arah horizontal.
export function keepInsideHangar(eye, aim, scale, car, other) {
  const dx = eye.x - aim.x;
  const dz = eye.z - aim.z;
  const span = dx * dx + dz * dz;
  const distanceSq = span + (eye.y - aim.y) ** 2;
  const radial = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - straight * scale), z) / scale;
  // Pada ketinggian lampu, kedua garis pandang harus sudah berada di dalam pagar.
  const clear = (gear, x, y, z) => radial(
    gear.x + (x - gear.x) * 1.85 / y, gear.z + (z - gear.z) * 1.85 / y,
  ) <= radius;
  const visible = (x, y, z) => radial(x, z) <= wallRadius - 1.1
    && clear(car, x, y, z) && clear(other, x, y, z);
  if (visible(eye.x, eye.y, eye.z)) return;

  // Cari sudut terkecil yang bebas dari lampu dan panel dinding.
  const height = t => aim.y + Math.sqrt(distanceSq - span * t * t);
  let lo = 0, hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (visible(aim.x + dx * mid, height(mid), aim.z + dz * mid)) lo = mid;
    else hi = mid;
  }
  eye.set(aim.x + dx * lo, height(lo), aim.z + dz * lo);
}

// Jarak sepanjang pagar dibagi rata termasuk pada kedua tikungan.
function station(r, fraction) {
  const curve = Math.PI * r;
  const half = straight * 2 + curve;
  const d = fraction * 2 * half;
  const s = d < half ? 1 : -1;
  const u = d % half;
  const a = Math.max(0, u - straight * 2) / r;
  const x = u < straight * 2 ? u - straight : straight + Math.sin(a) * r;
  return [s * x, s * Math.cos(a) * r, a + (s < 0 ? Math.PI : 0)];
}

// Semua marka, sambungan panel dan bekas gesekan dicat sekali ke satu tekstur.
function deckMap() {
  const canvas = document.createElement('canvas');
  const width = straight + radius;
  canvas.width = 2048;
  canvas.height = Math.round(canvas.width * radius / width);
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(canvas.width / (2 * width), canvas.height / (2 * radius));
  let seed = 2026;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function stripe(r, size, paint) {
    ctx.strokeStyle = paint;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.arc(straight, 0, r, -Math.PI / 2, Math.PI / 2);
    ctx.arc(-straight, 0, r, Math.PI / 2, Math.PI * 1.5);
    ctx.closePath();
    ctx.stroke();
  }
  function disc(x, z, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, z, r, 0, tau);
    ctx.fill();
  }
  function arrow(x, w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, -h);
    for (const [dx, dz] of [[w, -h], [w + h * .62, 0], [w, h], [0, h], [h * .62, 0]]) ctx.lineTo(x + dx, dz);
    ctx.fill();
  }
  for (let i = -5; i <= 5; i++) for (let j = -3; j <= 3; j++) {
    ctx.fillStyle = 'hsl(215 12% ' + (37 + random() * 5) + '%)';
    ctx.fillRect(i * 2.2 - 1.1, j * 2.2 - 1.1, 2.21, 2.21);
  }
  stripe(radius - 0.91, 1.93, ink);
  stripe(radius - 1.23, 1, '#bd7620');
  stripe(radius - 1.75, 0.033, chalk);
  stripe(radius - 0.72, 0.028, gold);
  stripe(radius - 2.27, 0.032, '#b7c2cb');
  stripe(radius - 2.32, 0.026, '#252d3a');
  for (let i = 0; i < 104; i++) {
    const [x, z, angle] = station(radius - .36, i / 104);
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-angle);
    ctx.transform(1, 0, -.48, 1, 0, 0);
    ctx.fillStyle = gold;
    ctx.fillRect(-.135, -.26, .27, .52);
    ctx.restore();
  }
  for (let i = 0; i < 16; i++) {
    const [x, z, angle] = station(radius - 1.23, i / 16);
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-angle + Math.PI);
    for (let j = -1; j <= 1; j++) arrow(j * .41 - .15, .18, .305, '#ffdd82');
    ctx.restore();
  }
  // Pelat baja dengan baut tanam dan tepi yang memantulkan cahaya.
  for (let i = -5; i <= 5; i++) for (let j = -3; j <= 3; j++) {
    const x = i * 2.2 - 1.1, z = j * 2.2 - 1.1;
    ctx.lineWidth = .017;
    ctx.strokeStyle = '#ced8e76b';
    ctx.strokeRect(x + .017, z + .017, 2.2, 2.2);
    ctx.strokeStyle = '#111727a0';
    ctx.strokeRect(x, z, 2.2, 2.2);
    for (const u of [.08, 2.12]) for (const v of [.08, 2.12]) {
      disc(x + u, z + v + .012, .027, '#d6dddf77');
      disc(x + u, z + v, .025, '#222735');
    }
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side === 1 ? 0 : Math.PI);
    ctx.fillStyle = '#efe0b788';
    ctx.fillRect(-8, -.035, 8, .07);
    for (const y of [-2.2, 2.2]) {
      disc(-4.4, y, .24, ink);
      disc(-4.4, y, .21, '#78808b');
      disc(-4.4, y, .19, '#2a2f38');
      ctx.fillStyle = '#111522';
      for (let j = -2; j <= 2; j++) ctx.fillRect(-4.53, y + j * .049, .26, .026);
    }
    ctx.fillStyle = '#262b34';
    ctx.fillRect(-8.45, -1, 2.2, 2);
    ctx.fillStyle = ink;
    ctx.fillRect(-8.38, -.91, 2.06, 1.82);
    for (const y of [-.89,.83]) {
      ctx.fillStyle = side === 1 ? '#27cbff' : '#ff5041';
      ctx.fillRect(-8.34, y, 2, .06);
    }
    for (let i = 0; i < 3; i++) arrow(-8.25 + i * .55, .24, .72, gold);
    for (let j = 0; j < 3; j++) arrow(-5.91 + j * .42, .17, .31, chalk);
    ctx.restore();
  }

  // Insignia: keping baja bertingkat dengan dua sayap petir.
  for (const [size, color] of [[2.05,'#c7cbd3'],[2.02,ink],[1.94,'#68707c'],[1.78,ink],[1.6,'#2d3440']]) disc(0, 0, size, color);
  ctx.save();
  for (let i = 0; i < 48; i++) {
    disc(1.86, 0, .039, ink);
    ctx.fillStyle = i % 12 < 9 ? gold : '#4e5862';
    ctx.fillRect(1.61, -.08, .085, .16);
    ctx.rotate(tau / 48);
  }
  ctx.rotate(-.19);
  for (let i = 0; i < 2; i++) {
    arrow(.16, .42, 1.03, i ? gold : chalk);
    arrow(-.25, .24, .62, i ? gold : chalk);
    ctx.rotate(Math.PI);
  }
  ctx.restore();
  for (let i = 0; i < 2300; i++) {
    const a = random() * tau;
    ctx.beginPath();
    ctx.arc(random() * 21 - 10.5, random() * 13 - 6.5, .4 + random() * 6, a, a + random() * .55);
    ctx.lineWidth = .006 + random() ** 6 * .06;
    ctx.strokeStyle = i % 3 ? '#0e131d1b' : '#ffffff25';
    ctx.stroke();
  }
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const grain = (random() + random() - 1) * 27;
    for (let j = 0; j < 3; j++) data[i + j] += grain;
  }
  ctx.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function paintDeck(mesh) {
  const geometry = mesh.geometry;
  const points = geometry.getAttribute('position');
  const uv = new Float32Array(points.count * 2);
  for (let i = 0; i < points.count; i++) {
    uv[i * 2] = .5 + points.getX(i) / (2 * (radius + straight));
    uv[i * 2 + 1] = .5 - points.getZ(i) / (2 * radius);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.material = new THREE.MeshStandardMaterial({ map: deckMap(), color: 0x9b9a98, roughness: .85, metalness: .18 });
}

// Rangka dan lampu disusun dari dua kelompok balok dengan geometri bersama.
export function makeHangar() {
  const group = new THREE.Group();
  const frame = [], lights = [];
  const apron = new THREE.Mesh(new THREE.CircleGeometry(23, 72),
    new THREE.MeshStandardMaterial({ color: 0x171d28, roughness: .87 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -.61;
  group.add(apron);
  const pose = new THREE.Object3D();
  function box(list, color, x, y, z, w, h, d, angle, tilt = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, angle, tilt, 'YXZ');
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    list.push([pose.matrix.clone(), new THREE.Color(color)]);
  }
  for (let i = 0; i < 64; i++) {
    const [x, z, a] = station(radius + .18, i / 64);
    const block = (list, color, out, y, w, h, d, offset = 0, tilt = 0) =>
      box(list, color, x + Math.sin(a) * out + Math.cos(a) * offset, y,
        z + Math.cos(a) * out - Math.sin(a) * offset, w, h, d, a, tilt);
    block(frame, 0x232936, 0, .32, .97, .66, .38);
    block(frame, 0x525968, 0, .654, .94, .065, .44);
    block(lights, i % 4 === 0 ? 0xffb22b : 0xeda43a, -.206, .44, .72, .073, .018);
    if (i % 4 === 0) {
      block(frame, 0x252c38, .21, 1.04, .105, .95, .12);
      block(frame, 0x111722, .21, 1.53, .98, .4, .27);
      for (const offset of [-.3, 0, .3]) block(lights, 0xdcefff, .064, 1.54, .254, .224, .03, offset);
      block(frame, 0xe78a12, .21, 1.21, .13, .06, .14);
    }
    for (const r of [radius + 1.31, radius + 2.42, radius + 5.73]) {
      const [px, pz, yaw] = station(r, i / 64);
      const w = (4 * straight + tau * r) / 64;
      box(frame, 0x323b49, px, -.56, pz, w - .03, .11, .96, yaw);
      box(frame, 0x10141d, px, -.49, pz, w - .17, .04, .57, yaw);
      for (let j = -2; j <= 2; j++) {
        box(frame, 0x3b4150, px + Math.cos(yaw) * j * w * .16, -.46, pz - Math.sin(yaw) * j * w * .16,
          .043, .04, .6, yaw);
      }
    }
    const [u, v, angle] = station(wallRadius, i / 64);
    box(frame, 0x1b2330, u, 3.15, v, 1.83, 9, .46, angle);
    box(frame, 0x39414e, u, 3.15, v, .15, 9, .84, angle);
    const inside = (list, color, y, w, h, tilt, depth = .49) => box(list, color, u - depth * Math.sin(angle), y,
      v - depth * Math.cos(angle), w, h, .18, angle, tilt);
    if (i % 8) inside(frame, 0x3b414d, 2.5, .13, 4.9, i % 2 ? .34 : -.34, .43);
    inside(frame, 0x111824, .3, 1.85, .93, 0);
    inside(frame, 0x464d57, 4.86, 1.85, .4, 0);
    inside(lights, i % 4 ? 0xff9a21 : 0xffda81, .82, 1.7, .048, 0);
    if (i % 8 === 0) {
      inside(frame, 0x090d19, 2.83, 3.7, 3.52, 0);
      for (let j = 0; j < 6; j++) inside(frame, 0x353e47, 1.4 + j * .41, 3.28, .35, 0, .55);
      inside(lights, 0xffc452, 4.09, 2.9, .13, 0, .56);
    }
    if (i % 2) inside(lights, 0xc3dfff, 4.86, 1.35, .115, 0, .56);
  }
  for (const [items, material] of [[frame, new THREE.MeshStandardMaterial({ metalness: .52, roughness: .63 })],
    [lights, new THREE.MeshBasicMaterial({ toneMapped: false })]]) {
    const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, items.length);
    items.forEach(([matrix, color], index) => {
      batch.setMatrixAt(index, matrix);
      batch.setColorAt(index, color);
    });
    group.add(batch);
  }
  return group;
}
