import * as THREE from 'three';
import { moveWeapons, weaponNodes } from './weapons.js';

// Konfigurasi animasi intro: total durasi layar, lama laju 3D, dan titik potong judul.
export const OPENING = {
  duration: 4800,
  run: 3.45,
  passAt: 0.64,
  cameraZ: 14.5,
  cameraY: 0.4,
  fov: 38,
};

const trailSamples = 26;
const sparkCount = 44;
const burstCount = 34;

function pathPoint(u, aspect = 16 / 9) {
  const safeAspect = Math.max(0.45, aspect || 16 / 9);
  const clamped = Math.max(0, Math.min(1, u));
  const z = -22 + 34.5 * Math.pow(clamped, 0.90) + Math.pow(Math.max(0, clamped - 0.80) / 0.20, 2) * 5.0;
  const dist = Math.max(3.5, OPENING.cameraZ - z);
  const baseAmp = safeAspect < 1 ? 0.62 : 0.56;
  const screenAmp = baseAmp + 0.24 * Math.sin(clamped * Math.PI * 0.92);
  const halfH = dist * Math.tan(OPENING.fov * Math.PI / 360);
  const halfW = halfH * safeAspect;
  // Lintasan S-curve (belok-belok) yang melewati tepat tengah judul pada `passAt`.
  const x = Math.sin((clamped - OPENING.passAt) * Math.PI * 3.6) * halfW * screenAmp;
  const screenY = -0.44 + 0.60 * Math.pow(clamped / OPENING.passAt, 1.15) + Math.sin(clamped * Math.PI * 2.2) * 0.04;
  const y = OPENING.cameraY + screenY * halfH;
  return { x, y, z };
}

export function openingPose(progress, aspect = 16 / 9) {
  const u = Math.max(0, Math.min(1, progress));
  const eps = 0.006;
  const u0 = Math.max(0, u - eps);
  const u1 = Math.min(1, u + eps);
  const span = u1 - u0;
  const prev = pathPoint(u0, aspect);
  const curr = pathPoint(u, aspect);
  const next = pathPoint(u1, aspect);
  const vx = (next.x - prev.x) / span;
  const vy = (next.y - prev.y) / span;
  const vz = (next.z - prev.z) / span;
  const ax = (next.x - 2 * curr.x + prev.x) / (eps * eps);
  const ry = Math.atan2(vx, vz);
  const rx = -Math.atan2(vy, Math.hypot(vx, vz));
  // Miring ke sisi dalam tikungan supaya manuver drift terasa tajam.
  const rz = Math.tanh(-ax * 0.00085) * 0.58;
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
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, side, vertices, history: [] };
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

export class OpeningShow {
  constructor(scene, model, colorHex = '#61b5ff') {
    this.scene = scene;
    this.group = new THREE.Group();
    this.gear = model.clone();
    this.gear.traverse(child => {
      if (child.isMesh) {
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    this.spinners = collectNodes(this.gear, 'spin_');
    this.saws = collectNodes(this.gear, 'saw_');
    this.weapons = weaponNodes(this.gear);
    this.stroke = 0;

    // Cahaya hangat di sekitar gear agar kilau metaliknya menonjol di depan api arena.
    this.glow = new THREE.PointLight(colorHex, 26, 18, 1.5);
    this.glow.position.set(0, 1.2, 0.8);
    this.gear.add(this.glow);

    this.ribbons = [createRibbon(colorHex, -0.92), createRibbon(colorHex, 0.92)];
    this.sparkData = createBurstLines(0xffc96b, sparkCount);
    this.sparks = Array.from({ length: sparkCount }, () => ({ active: false, age: 0, life: 0.4, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0 }));
    this.sparkCursor = 0;
    this.burstData = createBurstLines(0xfff0be, burstCount);
    this.burstVelocities = Array.from({ length: burstCount }, (_, i) => {
      const angle = (i / burstCount) * Math.PI * 2 + (i % 3) * 0.17;
      const speed = 4.5 + (i * 19 % 11) * 0.95;
      return [Math.cos(angle) * speed, Math.sin(angle) * speed * 0.72, (i % 5 - 2) * 1.4];
    });
    this.burstAge = -1;

    const ringGeo = new THREE.RingGeometry(0.45, 0.78, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.visible = false;

    this.group.add(this.gear, ...this.ribbons.map(item => item.mesh), this.sparkData.lines, this.burstData.lines, this.ring);
    this.scene.add(this.group);

    this.time = 0;
    this.passed = false;
    this.tempPoint = new THREE.Vector3();
    this.tempUp = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  emitSpark(x, y, z, vx, vy, vz, index) {
    const spark = this.sparks[this.sparkCursor++ % sparkCount];
    const jitterX = Math.sin(index * 12.7 + this.time * 43) * 2.6;
    const jitterY = Math.cos(index * 7.3 + this.time * 31) * 2.1;
    spark.active = true;
    spark.age = 0;
    spark.life = 0.28 + (index % 5) * 0.05;
    spark.px = x;
    spark.py = y;
    spark.pz = z;
    spark.vx = -vx * 0.14 + jitterX;
    spark.vy = -vy * 0.08 + jitterY + 0.9;
    spark.vz = -vz * 0.12;
  }

  updateRibbons() {
    for (const ribbon of this.ribbons) {
      this.tempPoint.set(ribbon.side, 0.24, -1.3).applyQuaternion(this.quaternion).add(this.gear.position);
      this.tempUp.set(0, 0.22, 0).applyQuaternion(this.quaternion);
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
    this.sparkData.lines.material.opacity = 0.92;
    this.sparkData.lines.geometry.attributes.position.needsUpdate = true;
  }

  updateBurst(dt) {
    if (this.burstAge < 0) return;
    this.burstAge += dt;
    const life = 0.56;
    if (this.burstAge >= life) {
      this.burstData.lines.visible = false;
      this.ring.visible = false;
      return;
    }
    const t = this.burstAge;
    const fade = 1 - t / life;
    const tail = Math.max(0, t - 0.075);
    const pos = this.burstData.position;
    this.burstVelocities.forEach(([vx, vy, vz], i) => {
      const base = i * 6;
      pos[base] = vx * t;
      pos[base + 1] = vy * t - 2.4 * t * t;
      pos[base + 2] = vz * t;
      pos[base + 3] = vx * tail;
      pos[base + 4] = vy * tail - 2.4 * tail * tail;
      pos[base + 5] = vz * tail;
    });
    this.burstData.lines.geometry.attributes.position.needsUpdate = true;
    this.burstData.lines.material.opacity = fade * fade;
    this.ring.scale.setScalar(1 + t * 11.5);
    this.ring.material.opacity = fade * 0.85;
  }

  update(dt, aspect = 16 / 9) {
    this.time += dt;
    const progress = Math.min(1, this.time / OPENING.run);
    const prev = openingPose(Math.max(0, progress - 0.008), aspect);
    const pose = openingPose(progress, aspect);
    this.gear.position.set(pose.x, pose.y, pose.z);
    this.gear.rotation.set(pose.rx, pose.ry, pose.rz, 'YXZ');
    this.euler.set(pose.rx, pose.ry, pose.rz, 'YXZ');
    this.quaternion.setFromEuler(this.euler);

    // Putar roda samping, gergaji, dan senjata selama menerjang.
    const spin = dt * 34;
    for (const node of this.spinners) node.rotation.x += spin;
    for (const node of this.saws) node.rotation.y += node.name.endsWith('left') ? spin : -spin;
    moveWeapons(this.weapons, this.stroke += spin);

    this.updateRibbons();
    const fadeOut = progress > 0.86 ? Math.max(0, 1 - (progress - 0.86) / 0.14) : 1;
    for (const ribbon of this.ribbons) ribbon.mesh.material.opacity = 0.9 * fadeOut;

    if (progress < 0.92 && dt > 0) {
      const vx = (pose.x - prev.x) / 0.008;
      const vy = (pose.y - prev.y) / 0.008;
      const vz = (pose.z - prev.z) / 0.008;
      this.tempPoint.set(this.sparkCursor % 2 ? 0.95 : -0.95, 0.2, -1.2).applyQuaternion(this.quaternion).add(this.gear.position);
      this.emitSpark(this.tempPoint.x, this.tempPoint.y, this.tempPoint.z, vx, vy, vz, this.sparkCursor);
    }
    this.updateSparks(dt);

    let justPassed = false;
    if (!this.passed && progress >= OPENING.passAt) {
      this.passed = true;
      justPassed = true;
      this.burstAge = 0;
      this.burstData.lines.position.set(pose.x, pose.y + 0.15, pose.z);
      this.burstData.lines.visible = true;
      this.ring.position.set(pose.x, pose.y + 0.15, pose.z);
      this.ring.visible = true;
    }
    this.updateBurst(dt);

    const done = progress >= 1 && (this.burstAge < 0 || this.burstAge >= 0.56);
    if (done) this.gear.visible = false;
    return { progress, passed: justPassed, done };
  }

  clear() {
    this.scene.remove(this.group);
    for (const ribbon of this.ribbons) {
      ribbon.mesh.geometry.dispose();
      ribbon.mesh.material.dispose();
    }
    this.sparkData.lines.geometry.dispose();
    this.sparkData.lines.material.dispose();
    this.burstData.lines.geometry.dispose();
    this.burstData.lines.material.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
  }
}
