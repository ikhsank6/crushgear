// Efek pendamping roh: bara yang naik dari lingkaran pemanggilan, lalu pecahan batu, bara, dan
// gelombang kejut saat serangan mendarat. Semua dihitung dari waktu, jadi ikut berhenti saat jeda.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';
import { modelGeometry } from './spirit-models.js';

const clamp = value => Math.max(0, Math.min(1, value));
const scramble = value => {
  const x = Math.sin(value * 91.345) * 47453.5453;
  return x - Math.floor(x);
};
const chunks = 26;
const risers = 70;
const sparks = 90;

function embers(color, count) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35) }, fade: { value: 1 } },
    vertexShader: `
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = 150.0 / -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float fade;
      void main() {
        float glow = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(color, glow * glow * fade);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

export function makeFx(color, from, to) {
  const group = new THREE.Group();
  const rise = embers(color, risers);
  const burst = embers(color, sparks);
  const stone = new THREE.MeshStandardMaterial({ color: 0x3d3947, roughness: 0.95, metalness: 0.05,
    vertexColors: true, transparent: true });
  const rocks = new THREE.InstancedMesh(modelGeometry('debris_rock'), stone, chunks);
  rocks.frustumCulled = false;
  const shock = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 64), new THREE.MeshBasicMaterial({
    color, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  shock.rotation.x = -Math.PI / 2;
  shock.position.copy(to).setY(0.12);
  group.add(rise, burst, rocks, shock);

  const placer = new THREE.Object3D();
  const glow = { color: new THREE.Color(color), position: new THREE.Vector3(), intensity: 0 };

  function pose(time, calm, fade) {
    const since = time - (SUMMON.rise + SUMMON.strike - 0.2);
    rise.visible = burst.visible = rocks.visible = !calm;
    rise.material.uniforms.fade.value = fade * clamp(1 - since * 2);
    const lift = rise.geometry.attributes.position;
    for (let i = 0; i < risers; i++) {
      const life = (time * (0.55 + scramble(i) * 0.6) + scramble(i + 7)) % 1;
      const angle = scramble(i + 13) * Math.PI * 2 + time * 0.8;
      const reach = 3.4 - life * 1.6;
      lift.setXYZ(i, from.x + Math.cos(angle) * reach, life * 6.5, from.z + Math.sin(angle) * reach);
    }
    lift.needsUpdate = true;

    const after = Math.max(0, since);
    burst.visible &&= since > 0;
    rocks.visible &&= since > 0;
    shock.visible = since > 0 && after < 0.55;
    shock.scale.setScalar(1 + after * 16);
    shock.material.opacity = clamp(1 - after / 0.55) * fade;
    burst.material.uniforms.fade.value = fade * clamp(1.3 - after * 1.4);
    stone.opacity = fade;
    const spray = burst.geometry.attributes.position;
    for (let i = 0; i < sparks; i++) {
      const angle = scramble(i + 29) * Math.PI * 2;
      const speed = 2.5 + scramble(i + 31) * 8;
      const up = 3 + scramble(i + 37) * 9;
      const reach = speed * (1 - Math.exp(-after * 2.2)) / 1.4;
      spray.setXYZ(i, to.x + Math.cos(angle) * reach, Math.max(0.1, up * after - 7 * after ** 2), to.z + Math.sin(angle) * reach);
    }
    spray.needsUpdate = true;
    for (let i = 0; i < chunks; i++) {
      const angle = scramble(i + 41) * Math.PI * 2;
      const speed = 2 + scramble(i + 43) * 5.5;
      const up = 4 + scramble(i + 47) * 6;
      const size = 0.12 + scramble(i + 53) ** 2 * 0.34;
      placer.position.set(to.x + Math.cos(angle) * (0.8 + speed * after),
        Math.max(size * 0.4, up * after - 11 * after ** 2), to.z + Math.sin(angle) * (0.8 + speed * after));
      placer.rotation.set(angle + after * speed * 2, speed, after * up);
      placer.scale.setScalar(size);
      placer.updateMatrix();
      rocks.setMatrixAt(i, placer.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;

    // Cahaya roh: menerangi arena saat muncul, menyambar saat mendarat.
    const hit = since > 0 ? clamp(1 - after * 1.6) : 0;
    glow.position.copy(from).lerp(to, since > 0 ? 1 : 0).setY(since > 0 ? 2.5 : 4.5);
    glow.intensity = fade * (30 + 110 * hit);
  }

  function dispose() {
    for (const item of [rise, burst, shock]) {
      item.geometry.dispose();
      item.material.dispose();
    }
    stone.dispose();
    rocks.dispose();
  }

  return { group, pose, dispose, glow };
}
