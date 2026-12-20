import * as THREE from 'three';
import { gearIds } from './config.js';
import { moveWeapons, weaponNodes } from './weapons.js';

// Konfigurasi animasi intro: total durasi layar, lama laju 3D, dan titik benturan di tengah judul.
export const OPENING = {
  duration: 4500,
  run: 3.1,
  passAt: 0.56,
  cameraZ: 14.5,
  cameraY: 0.4,
  fov: 38,
};

const trailSamples = 30;
const sparkCount = 40;
const burstCount = 46;

const rivalPairs = {
  lincah: 'phoenix',
  genta: 'nadi',
  nadi: 'tyrex',
  phoenix: 'lincah',
  tyrex: 'lincah',
  mantis: 'tyrex',
};

export function pickOpeningRival(playerId) {
  return rivalPairs[playerId] ?? gearIds.find(id => id !== playerId);
}

function pathPoint(u, aspect = 16 / 9, side = 'left') {
  const s = side === 'right' ? 1 : -1;
  const safeAspect = Math.max(0.45, aspect || 16 / 9);
  const clamped = Math.max(0, Math.min(1, u));
  const z = -17 + 30.5 * Math.pow(clamped, 0.90) + Math.pow(Math.max(0, clamped - 0.76) / 0.24, 2) * 5.0;
  const dist = Math.max(3.5, OPENING.cameraZ - z);
  const halfH = dist * Math.tan(OPENING.fov * Math.PI / 360);
  const halfW = halfH * safeAspect;
  const amp = safeAspect < 1 ? 0.52 : 0.62;
  let nx;
  if (clamped <= OPENING.passAt) {
    const t = clamped / OPENING.passAt;
    // Meluncur dari dua sisi sambil belok-belok, mengambil ancang-ancang, lalu berbenturan di passAt.
    const weave = -Math.sin(t * Math.PI * 2.0) * 0.20 * (1 - t * 0.25);
    const arc = Math.pow(1 - t, 0.95) * amp;
    nx = s * Math.max(0.12, 0.12 + arc + weave);
    if (t > 0.75) {
      const k = (t - 0.75) / 0.25;
      const pull = k * k * 0.55;
      nx = nx * (1 - pull) + s * 0.12 * pull;
    }
  } else {
    const t = (clamped - OPENING.passAt) / (1 - OPENING.passAt);
    // Terpental kuat ke sisi berlawanan lalu melesat keluar melewati kamera.
    const rebound = Math.pow(Math.sin(t * Math.PI * 0.55), 0.68) * (amp + 0.34);
    const tailWeave = Math.sin(t * Math.PI * 2.0) * 0.06 * (1 - t);
    nx = s * (0.12 + rebound + tailWeave);
  }
  const x = nx * halfW;
  const screenY = -0.36 + 0.52 * Math.pow(clamped / OPENING.passAt, 1.05) + Math.sin(clamped * Math.PI * 2.4) * 0.035;
  const y = OPENING.cameraY + screenY * halfH;
  return { x, y, z };
}

export function openingPose(progress, aspect = 16 / 9, side = 'left') {
  const u = Math.max(0, Math.min(1, progress));
  const eps = 0.006;
  const u0 = Math.max(0, u - eps);
  const u1 = Math.min(1, u + eps);
  const span = u1 - u0;
  const prev = pathPoint(u0, aspect, side);
  const curr = pathPoint(u, aspect, side);
  const next = pathPoint(u1, aspect, side);
  const vx = (next.x - prev.x) / span;
  const vy = (next.y - prev.y) / span;
  const vz = (next.z - prev.z) / span;
  const ax = (next.x - 2 * curr.x + prev.x) / (eps * eps);
  const ry = Math.atan2(vx, vz);
  const rx = -Math.atan2(vy, Math.hypot(vx, vz));
  // Miring ke sisi dalam tikungan supaya drift dan pantulan terasa bertenaga.
  const rz = Math.tanh(-ax * 0.00085) * 0.6;
  return { x: curr.x, y: curr.y, z: curr.z, rx, ry, rz };
}

function collectNodes(model, prefix) {
  return model.children.flatMap(child => (child.name.startsWith(prefix) ? [child] : collectNodes(child, prefix)));
}

function createRibbon(colorHex, side) {
  const vertices = new Float32Array(trailSamples * 2 * 3);
  const colors = new Float32Array(trailSamples * 2 * 3);
  const indices = [];
  for (let i = 0; i < trailSamples - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);

  const head = new THREE.Color(0xfff1c4);
  const accent = new THREE.Color(colorHex);
  const flame = new THREE.Color(0xff5e1a);
  const temp = new THREE.Color();
  for (let i = 0; i < trailSamples; i++) {
    const fade = 1 - i / (trailSamples - 1);
    const weight = fade * fade;
    if (fade > 0.68) temp.lerpColors(accent, head, (fade - 0.68) / 0.32);
    else temp.lerpColors(flame, accent, fade / 0.68);
    temp.multiplyScalar(weight);
    const base = i * 6;
    colors[base] = colors[base + 3] = temp.r;
    colors[base + 1] = colors[base + 4] = temp.g;
    colors[base + 2] = colors[base + 5] = temp.b;
  }
  geometry.attributes.color.needsUpdate = true;

  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, side, vertices, history: [] };
}

function createGlowSprite(colorHex) {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, '#fff7dc');
  gradient.addColorStop(0.28, colorHex);
  gradient.addColorStop(0.62, 'rgba(255, 110, 26, 0.42)');
  gradient.addColorStop(1, 'rgba(255, 80, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(5.2, 3.5, 1);
  sprite.position.set(0, 0.35, -1.1);
  return { sprite, texture, material };
}

function createBurstLines(colorHex, count) {
  const position = new Float32Array(count * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  const material = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.visible = false;
  return { lines, position };
}

function createRing(colorHex, inner, outer) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 48),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  ring.visible = false;
  return ring;
}

function createRacer(model, colorHex, side) {
  const mesh = model.clone();
  mesh.scale.setScalar(1.25);
  mesh.traverse(child => {
    if (child.isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  const glow = new THREE.PointLight(colorHex, 28, 20, 1.4);
  glow.position.set(0, 1.25, 0.9);
  mesh.add(glow);
  const halo = createGlowSprite(colorHex);
  if (halo) mesh.add(halo.sprite);

  return {
    side,
    mesh,
    halo,
    spinners: collectNodes(mesh, 'spin_'),
    saws: collectNodes(mesh, 'saw_'),
    weapons: weaponNodes(mesh),
    ribbons: [createRibbon(colorHex, -0.9), createRibbon(colorHex, 0.9)],
    stroke: 0,
    quaternion: new THREE.Quaternion(),
    euler: new THREE.Euler(0, 0, 0, 'YXZ'),
  };
}

export class OpeningShow {
  constructor(scene, heroModel, heroColor = '#61b5ff', rivalModel = null, rivalColor = '#ff8851') {
    this.scene = scene;
    this.group = new THREE.Group();
    this.racers = [createRacer(heroModel, heroColor, 'left')];
    if (rivalModel) this.racers.push(createRacer(rivalModel, rivalColor, 'right'));
    // Tetap sediakan alias `gear` untuk referensi gear utama.
    this.gear = this.racers[0].mesh;

    this.sparkData = createBurstLines(0xffc96b, sparkCount);
    this.sparks = Array.from({ length: sparkCount }, () => ({ active: false, age: 0, life: 0.4, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0 }));
    this.sparkCursor = 0;

    this.burstData = createBurstLines(0xfff4c9, burstCount);
    this.burstVelocities = Array.from({ length: burstCount }, (_, i) => {
      const angle = (i / burstCount) * Math.PI * 2 + (i % 3) * 0.17;
      const speed = 5.5 + (i * 19 % 12) * 1.15;
      return [Math.cos(angle) * speed, Math.sin(angle) * speed * 0.8, (i % 5 - 2) * 1.6];
    });
    this.burstAge = -1;

    this.rings = [
      createRing(0xfff0c0, 0.42, 0.84),
      createRing(heroColor, 0.55, 0.78),
    ];

    this.group.add(
      ...this.racers.map(racer => racer.mesh),
      ...this.racers.flatMap(racer => racer.ribbons.map(item => item.mesh)),
      this.sparkData.lines,
      this.burstData.lines,
      ...this.rings,
    );
    this.scene.add(this.group);

    this.time = 0;
    this.passed = false;
    this.tempPoint = new THREE.Vector3();
    this.tempUp = new THREE.Vector3();
  }

  emitSpark(x, y, z, vx, vy, vz, index) {
    const spark = this.sparks[this.sparkCursor++ % sparkCount];
    const jitterX = Math.sin(index * 12.7 + this.time * 43) * 2.8;
    const jitterY = Math.cos(index * 7.3 + this.time * 31) * 2.1;
    spark.active = true;
    spark.age = 0;
    spark.life = 0.26 + (index % 5) * 0.05;
    spark.px = x;
    spark.py = y;
    spark.pz = z;
    spark.vx = -vx * 0.14 + jitterX;
    spark.vy = -vy * 0.08 + jitterY + 0.9;
    spark.vz = -vz * 0.12;
  }

  updateRibbons(racer) {
    for (const ribbon of racer.ribbons) {
      this.tempPoint.set(ribbon.side * 1.25, 0.3, -1.55).applyQuaternion(racer.quaternion).add(racer.mesh.position);
      this.tempUp.set(0, 0.36, 0).applyQuaternion(racer.quaternion);
      ribbon.history.unshift([
        this.tempPoint.x, this.tempPoint.y, this.tempPoint.z,
        this.tempUp.x, this.tempUp.y, this.tempUp.z,
      ]);
      if (ribbon.history.length > trailSamples) ribbon.history.pop();
      const last = ribbon.history.at(-1);
      for (let i = 0; i < trailSamples; i++) {
        const sample = ribbon.history[i] ?? last;
        const width = Math.max(0.05, 1 - i / (trailSamples - 1));
        const base = i * 6;
        ribbon.vertices[base] = sample[0] + sample[3] * width;
        ribbon.vertices[base + 1] = sample[1] + sample[4] * width;
        ribbon.vertices[base + 2] = sample[2] + sample[5] * width;
        ribbon.vertices[base + 3] = sample[0] - sample[3] * width;
        ribbon.vertices[base + 4] = sample[1] - sample[4] * width;
        ribbon.vertices[base + 5] = sample[2] - sample[5] * width;
      }
      ribbon.mesh.geometry.attributes.position.needsUpdate = true;
    }
  }

  updateSparks(dt) {
    let any = false;
    const pos = this.sparkData.position;
    this.sparks.forEach((spark, i) => {
      const base = i * 6;
      if (!spark.active) {
        pos.fill(0, base, base + 6);
        return;
      }
      spark.age += dt;
      if (spark.age >= spark.life) {
        spark.active = false;
        pos.fill(0, base, base + 6);
        return;
      }
      any = true;
      const t = spark.age;
      const tail = Math.max(0, t - 0.06);
      pos[base] = spark.px + spark.vx * t;
      pos[base + 1] = spark.py + spark.vy * t - 3.6 * t * t;
      pos[base + 2] = spark.pz + spark.vz * t;
      pos[base + 3] = spark.px + spark.vx * tail;
      pos[base + 4] = spark.py + spark.vy * tail - 3.6 * tail * tail;
      pos[base + 5] = spark.pz + spark.vz * tail;
    });
    this.sparkData.lines.visible = any;
    this.sparkData.lines.material.opacity = 0.94;
    this.sparkData.lines.geometry.attributes.position.needsUpdate = true;
  }

  updateBurst(dt) {
    if (this.burstAge < 0) return;
    this.burstAge += dt;
    const life = 0.65;
    if (this.burstAge >= life) {
      this.burstData.lines.visible = false;
      for (const ring of this.rings) ring.visible = false;
      return;
    }
    const t = this.burstAge;
    const fade = 1 - t / life;
    const tail = Math.max(0, t - 0.085);
    const pos = this.burstData.position;
    this.burstVelocities.forEach(([vx, vy, vz], i) => {
      const base = i * 6;
      pos[base] = vx * t;
      pos[base + 1] = vy * t - 2.2 * t * t;
      pos[base + 2] = vz * t;
      pos[base + 3] = vx * tail;
      pos[base + 4] = vy * tail - 2.2 * tail * tail;
      pos[base + 5] = vz * tail;
    });
    this.burstData.lines.geometry.attributes.position.needsUpdate = true;
    this.burstData.lines.material.opacity = fade * fade;
    this.rings[0].scale.setScalar(1 + t * 14);
    this.rings[0].material.opacity = fade * 0.92;
    this.rings[1].scale.setScalar(0.8 + t * 18);
    this.rings[1].material.opacity = fade * fade * 0.78;
  }

  update(dt, aspect = 16 / 9) {
    this.time += dt;
    const progress = Math.min(1, this.time / OPENING.run);
    const fadeOut = progress > 0.86 ? Math.max(0, 1 - (progress - 0.86) / 0.14) : 1;
    const spin = dt * 36;
    const poses = [];

    for (const racer of this.racers) {
      const prev = openingPose(Math.max(0, progress - 0.008), aspect, racer.side);
      const pose = openingPose(progress, aspect, racer.side);
      poses.push(pose);
      racer.mesh.position.set(pose.x, pose.y, pose.z);
      racer.mesh.rotation.set(pose.rx, pose.ry, pose.rz, 'YXZ');
      racer.euler.set(pose.rx, pose.ry, pose.rz, 'YXZ');
      racer.quaternion.setFromEuler(racer.euler);

      for (const node of racer.spinners) node.rotation.x += spin;
      for (const node of racer.saws) node.rotation.y += node.name.endsWith('left') ? spin : -spin;
      moveWeapons(racer.weapons, racer.stroke += spin);

      this.updateRibbons(racer);
      for (const ribbon of racer.ribbons) ribbon.mesh.material.opacity = fadeOut;
      if (racer.halo) racer.halo.material.opacity = 0.9 * fadeOut;

      if (progress < 0.92 && dt > 0) {
        const vx = (pose.x - prev.x) / 0.008;
        const vy = (pose.y - prev.y) / 0.008;
        const vz = (pose.z - prev.z) / 0.008;
        this.tempPoint.set(this.sparkCursor % 2 ? 0.9 : -0.9, 0.2, -1.2).applyQuaternion(racer.quaternion).add(racer.mesh.position);
        this.emitSpark(this.tempPoint.x, this.tempPoint.y, this.tempPoint.z, vx, vy, vz, this.sparkCursor);
      }
    }
    this.updateSparks(dt);

    let justPassed = false;
    if (!this.passed && progress >= OPENING.passAt) {
      this.passed = true;
      justPassed = true;
      this.burstAge = 0;
      const cx = poses.reduce((sum, item) => sum + item.x, 0) / poses.length;
      const cy = poses.reduce((sum, item) => sum + item.y, 0) / poses.length + 0.15;
      const cz = poses.reduce((sum, item) => sum + item.z, 0) / poses.length;
      this.burstData.lines.position.set(cx, cy, cz);
      this.burstData.lines.visible = true;
      for (const ring of this.rings) {
        ring.position.set(cx, cy, cz);
        ring.visible = true;
      }
    }
    this.updateBurst(dt);

    const done = progress >= 1 && (this.burstAge < 0 || this.burstAge >= 0.65);
    if (done) for (const racer of this.racers) racer.mesh.visible = false;
    return { progress, passed: justPassed, done };
  }

  clear() {
    this.scene.remove(this.group);
    for (const racer of this.racers) {
      for (const ribbon of racer.ribbons) {
        ribbon.mesh.geometry.dispose();
        ribbon.mesh.material.dispose();
      }
      if (racer.halo) {
        racer.halo.texture.dispose();
        racer.halo.material.dispose();
      }
    }
    this.sparkData.lines.geometry.dispose();
    this.sparkData.lines.material.dispose();
    this.burstData.lines.geometry.dispose();
    this.burstData.lines.material.dispose();
    for (const ring of this.rings) {
      ring.geometry.dispose();
      ring.material.dispose();
    }
  }
}
