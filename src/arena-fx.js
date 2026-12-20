// Tata cahaya arena: lantai menyala per sudut, lampu dinding berjalan, gelombang di titik
// benturan, lampu sorot tribun, dan kilatan kamera penonton. Hanya hiasan, tidak ikut fisika.
import * as THREE from 'three';
import { RING } from './config.js';

export const RIPPLE_TIME = 0.6;
const PLAYER = 0x37b6ff;
const RIVAL = 0xff5a4d;
const WALL = RING.radius + 0.15;

const scramble = value => {
  const x = Math.sin(value * 73.1) * 43758.5453;
  return x - Math.floor(x);
};

// Keliling ring lonjong: dua ruas lurus dan dua setengah lingkaran.
class Stadium extends THREE.Curve {
  constructor(radius, height) {
    super();
    Object.assign(this, { radius, height });
  }

  getPoint(t, target = new THREE.Vector3()) {
    const straight = 2 * RING.halfStraight;
    const bend = Math.PI * this.radius;
    let along = t * 2 * (straight + bend);
    if (along < straight) return target.set(-RING.halfStraight + along, this.height, this.radius);
    along -= straight;
    if (along < bend) {
      const angle = along / this.radius;
      return target.set(RING.halfStraight + Math.sin(angle) * this.radius, this.height, Math.cos(angle) * this.radius);
    }
    along -= bend;
    if (along < straight) return target.set(RING.halfStraight - along, this.height, -this.radius);
    const angle = (along - straight) / this.radius;
    return target.set(-RING.halfStraight - Math.sin(angle) * this.radius, this.height, -Math.cos(angle) * this.radius);
  }
}

const vertexShader = `
  varying vec2 vAt;
  varying float vAlong;
  void main() {
    vAt = position.xz;
    vAlong = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const shared = `
  uniform float time;
  uniform float dim;
  uniform vec3 hit;   // x, z, umur benturan
  uniform vec3 left;
  uniform vec3 right;
  varying vec2 vAt;
  varying float vAlong;
  float spent() { return clamp(1.0 - hit.z / ${RIPPLE_TIME.toFixed(2)}, 0.0, 1.0); }`;

const floorShader = `${shared}
  void main() {
    float wall = length(vec2(max(abs(vAt.x) - ${RING.halfStraight.toFixed(2)}, 0.0), vAt.y)) - ${RING.radius.toFixed(2)};
    if (wall > 0.0) discard;
    vec3 corner = mix(left, right, smoothstep(-2.5, 2.5, vAt.x));
    // Pendar di kaki dinding dengan cahaya yang berlari mengelilingi ring.
    float run = 0.5 + 0.5 * sin(atan(vAt.y, vAt.x) * 14.0 - time * 3.0);
    float edge = exp(wall * 2.0) * (0.14 + 0.16 * run * run);
    // Warna sudut menguat ke arah ujung ring.
    float end = smoothstep(4.0, 11.0, abs(vAt.x)) * 0.035;
    // Emblem tengah: cincin penuh dan cincin putus-putus yang berputar.
    float radius = length(vAt);
    float around = atan(vAt.y, vAt.x);
    float ring = smoothstep(0.07, 0.0, abs(radius - 2.3));
    float dashes = smoothstep(0.06, 0.0, abs(radius - 2.75)) * step(0.0, sin(around * 12.0 + time * 1.2));
    float core = smoothstep(2.3, 0.0, radius) * 0.03;
    float ripple = smoothstep(0.45, 0.0, abs(length(vAt - hit.xy) - hit.z * 9.0)) * spent();
    vec3 color = corner * (edge + end + (ring + dashes) * 0.34 + core) + vec3(1.0, 0.86, 0.5) * ripple;
    gl_FragColor = vec4(color * dim, 1.0);
    #include <colorspace_fragment>
  }`;

const rimShader = `${shared}
  void main() {
    float chase = pow(0.5 + 0.5 * sin(vAlong * 200.0 - time * 6.0), 6.0);
    float near = exp(-dot(vAt - hit.xy, vAt - hit.xy) * 0.16) * spent();
    vec3 color = mix(left, right, smoothstep(-1.5, 1.5, vAt.x)) * (0.75 + 0.75 * chase);
    color = mix(color, vec3(1.6, 1.45, 1.1), near);
    gl_FragColor = vec4(color * mix(0.45, 1.0, dim), 1.0);
    #include <colorspace_fragment>
  }`;

function dot() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(x - 15.5, y - 15.5) / 15.5;
      data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - radius))], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function makeBeam(color) {
  const geometry = new THREE.CylinderGeometry(1.7, 0.12, 9, 24, 8, true).translate(0, 4.5, 0);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) colors.set([1, 1, 1, Math.max(0, 1 - position.getY(i) / 9) ** 1.6], i * 4);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.34,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}

export function makeArenaFx() {
  const group = new THREE.Group();
  const uniforms = {
    time: { value: 0 },
    dim: { value: 1 },
    hit: { value: new THREE.Vector3(0, 0, RIPPLE_TIME) },
    left: { value: new THREE.Color(PLAYER) },
    right: { value: new THREE.Color(RIVAL) },
  };
  const shader = (fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...extra });

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * (RING.halfStraight + RING.radius), 2 * RING.radius).rotateX(-Math.PI / 2),
    shader(floorShader, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  floor.name = 'ring-light';
  floor.position.y = 0.04;

  const rim = new THREE.Mesh(new THREE.TubeGeometry(new Stadium(WALL, 0.62), 240, 0.09, 8, true), shader(rimShader));
  rim.name = 'rim-light';

  const beams = [[-15, -5, PLAYER], [-8, -10, PLAYER], [8, -10, RIVAL], [15, -5, RIVAL]].map(([x, z, color], index) => {
    const beam = makeBeam(color);
    beam.position.set(x, -0.8, z);
    beam.userData.phase = index * 1.7;
    return beam;
  });

  const spots = 90;
  const positions = new Float32Array(spots * 3);
  for (let i = 0; i < spots; i++) {
    const angle = scramble(i + 1) * Math.PI * 2;
    const radius = 10 + scramble(i + 31) * 7;
    const x = Math.sin(angle) * radius;
    positions.set([x + Math.sign(x) * RING.halfStraight, -0.5 + (radius - 10) * 0.2, Math.cos(angle) * radius], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(spots * 3), 3));
  const flashes = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.75, map: dot(), vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  flashes.name = 'camera-flashes';

  group.add(floor, rim, flashes, ...beams);

  function sway() {
    for (const beam of beams) {
      beam.rotation.z = Math.sin(uniforms.time.value * 0.55 + beam.userData.phase) * 0.42;
      beam.rotation.x = -0.25 + Math.sin(uniforms.time.value * 0.4 + beam.userData.phase * 2) * 0.16;
    }
  }
  sway();

  return {
    group,
    hit({ x, z, strength = 1 }) {
      // Benturan ringan tidak perlu menyalakan arena.
      if (strength > 0.2) uniforms.hit.value.set(x, z, 0);
    },
    reset() {
      uniforms.hit.value.z = RIPPLE_TIME;
    },
    pose(dt, { calm = false, dim = 1 }) {
      uniforms.dim.value = dim;
      for (const beam of beams) beam.material.opacity = 0.34 * dim;
      flashes.visible = !calm;
      if (calm) {
        uniforms.time.value = 0;
        uniforms.hit.value.z = RIPPLE_TIME;
        sway();
        return;
      }
      uniforms.time.value += dt;
      uniforms.hit.value.z = Math.min(RIPPLE_TIME, uniforms.hit.value.z + dt);
      sway();
      const colors = geometry.attributes.color;
      for (let i = 0; i < spots; i++) {
        const spark = Math.max(0, Math.sin(uniforms.time.value * (1.2 + scramble(i + 5) * 2) + scramble(i + 9) * 20)) ** 60 * dim;
        colors.setXYZ(i, spark, spark, spark);
      }
      colors.needsUpdate = true;
    },
  };
}
