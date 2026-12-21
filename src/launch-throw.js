// Adegan pembuka ronde: gear dilempar dari depan kamera lalu mendarat di arena.
// Hanya gear, jejak cahaya, dan kilatan lepas; tanpa model tambahan supaya ringan.
import * as THREE from 'three';
import { ARENA_SCALE } from './command-motion.js';
import { gears } from './config.js';

export const THROW = {
  duration: 3.0,
  releaseAt: 0.22,
  landAt: 0.78,
};

const GLOWS = 18;
const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;

// Lintasan parabola. Awalnya pelan supaya gear sempat terlihat besar di depan layar.
export function throwArc(progress, start, target, arcHeight = 5.4) {
  const { releaseAt, landAt } = THROW;
  if (progress < releaseAt) return { phase: 'hold', x: start.x, y: start.y, z: start.z, t: 0, pitch: 0 };
  if (progress < landAt) {
    const t = (progress - releaseAt) / (landAt - releaseAt);
    const u = t ** 1.5;
    return {
      phase: 'flight',
      x: start.x + (target.x - start.x) * u,
      y: start.y + (target.y - start.y) * u + Math.sin(u * Math.PI) * arcHeight,
      z: start.z + (target.z - start.z) * u,
      t,
      pitch: (t - 0.5) * 0.6,
    };
  }
  const bounce = clamp((progress - landAt) / (1 - landAt));
  const swing = Math.sin(bounce * Math.PI) * (1 - bounce);
  return { phase: 'land', x: target.x, y: target.y + swing * 0.85, z: target.z, t: 1, pitch: swing * -0.18 };
}

const point = new THREE.Vector3();

export class LaunchThrow {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'launch_throw';
    this.group.visible = false;
    scene.add(this.group);
    this.glowGeometry = new THREE.SphereGeometry(1, 8, 6);
    this.ringGeometry = new THREE.RingGeometry(0.82, 1, 40);
    this.sides = [];
    this.scale = 1;
    this.clock = 0;
    this.active = false;
  }

  setup(playerId, rivalId, command = false) {
    this.dispose();
    this.scale = command ? ARENA_SCALE : 1;
    this.sides = [playerId, rivalId].map(id => {
      const light = opacity => new THREE.MeshBasicMaterial({ color: gears[id].color, transparent: true, opacity,
        depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
      const glows = Array.from({ length: GLOWS }, (_, i) => new THREE.Mesh(this.glowGeometry, light(0.2 * (1 - i / GLOWS))));
      const ring = new THREE.Mesh(this.ringGeometry, light(0));
      this.group.add(...glows, ring);
      return { glows, ring, start: new THREE.Vector3(), yaw: 0, landed: false };
    });
    this.reset();
  }

  reset() {
    this.clock = 0;
    this.active = false;
    this.group.visible = false;
  }

  // Titik lempar: gear sendiri naik dari bawah layar, lawan datang dari seberang arena.
  aim(side, index, car, camera, progress) {
    if (index === 0) {
      const depth = 10;
      const half = Math.tan(camera.fov * Math.PI / 360) * depth;
      const rise = easeOut(clamp(progress / THROW.releaseAt));
      side.start.set(-0.3 * half * camera.aspect, (-1.7 + 1.2 * rise) * half, -depth).applyMatrix4(camera.matrixWorld);
    } else {
      side.start.set(car.x - camera.position.x, 0, car.z - camera.position.z).normalize().multiplyScalar(16 * this.scale);
      side.start.add(point.set(car.x, 9 * this.scale, car.z));
    }
    side.yaw = Math.atan2(car.x - side.start.x, car.z - side.start.z);
  }

  update(dt, view, playerMesh, rivalMesh, camera, reducedMotion = false, onLand = null) {
    if (!this.sides.length || reducedMotion || view.phase !== 'countdown') {
      if (this.active) this.reset();
      return;
    }
    if (!this.active) {
      this.reset();
      this.active = true;
      for (const side of this.sides) side.landed = false;
    }
    let p;
    if (view.command?.stage === 'launch') p = clamp(view.command.progress);
    else {
      this.clock = Math.min(THROW.duration, this.clock + Math.max(0, dt));
      p = this.clock / THROW.duration;
    }
    this.group.visible = true;
    camera.updateMatrixWorld();

    this.sides.forEach((side, index) => {
      const car = index ? view.rival : view.player;
      const mesh = index ? rivalMesh : playerMesh;
      if (p < THROW.releaseAt) this.aim(side, index, car, camera, p);
      const target = { x: car.x, y: 0, z: car.z };
      const arc = throwArc(p, side.start, target, 3 * this.scale);
      mesh.position.set(arc.x, arc.y, arc.z);
      if (arc.phase === 'land') {
        mesh.rotation.x += arc.pitch;
        if (!side.landed) {
          side.landed = true;
          onLand?.(car.x, car.z);
        }
      } else {
        const turn = Math.atan2(Math.sin(car.yaw - side.yaw), Math.cos(car.yaw - side.yaw));
        // Satu putaran penuh di udara, tegak lagi saat menyentuh arena.
        mesh.rotation.set(arc.pitch, side.yaw + turn * arc.t, arc.t * Math.PI * 2, 'YXZ');
      }

      side.glows.forEach((glow, i) => {
        const back = p - 0.018 - i * 0.005;
        glow.visible = arc.phase === 'flight' && back >= THROW.releaseAt;
        if (!glow.visible) return;
        const past = throwArc(back, side.start, target, 3 * this.scale);
        glow.position.set(past.x, past.y, past.z);
        glow.scale.setScalar(0.24 * this.scale * (1 - i / GLOWS));
      });
      // Kilatan cincin di titik lepas.
      const flash = clamp((p - THROW.releaseAt) / 0.16);
      side.ring.visible = p >= THROW.releaseAt && flash < 1;
      side.ring.position.copy(side.start);
      side.ring.quaternion.copy(camera.quaternion);
      side.ring.scale.setScalar(0.5 + flash * 2);
      side.ring.material.opacity = 0.55 * (1 - flash);
    });
  }

  dispose() {
    for (const side of this.sides) {
      for (const mesh of [...side.glows, side.ring]) {
        this.group.remove(mesh);
        mesh.material.dispose();
      }
    }
    this.sides = [];
    this.reset();
  }
}
