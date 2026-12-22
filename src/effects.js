// Efek 3D jurus dan benturan, mengikuti gaya game acuan: semburan energi, kubah, petir, jejak
// terjangan, lambang di atas gear, serta ledakan cahaya saat hantaman.
import * as THREE from 'three';
import { gears } from './config.js';

const TRAIL = 16;
const BOLTS = 7;
const BOLT_STEPS = 6;
const electric = 0x9fd8ff;

// Bahan yang tetap terang walau arena diredupkan saat cut-in.
function glow(color, opacity, extra = {}) {
  return new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false, ...extra,
  });
}

function lineGlow(color) {
  return new THREE.LineBasicMaterial({
    color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
}

function lines(points, color) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
  const mesh = new THREE.LineSegments(geometry, lineGlow(color));
  mesh.frustumCulled = false;
  return mesh;
}

function polygon(points, mirror = 1) {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * mirror, y)));
}

// Lambang di atas gear: pedang bersayap (Skyfang), mata bor (Vortex), sabit dan petir (Raijin).
function emblemShapes(id) {
  if (id === 'scorpion') {
    // Dua penjepit mengapit sengat.
    const claw = [[0.7, -1.5], [1.9, -0.7], [2.5, 0.7], [2.1, 2.2], [1.2, 2.9], [1.6, 1.5], [1.3, 0.5], [0.6, -0.5]];
    return [polygon(claw), polygon(claw, -1),
      polygon([[0, 1.9], [0.5, 0.7], [0.32, -0.4], [0, -1.1], [-0.32, -0.4], [-0.5, 0.7]])];
  }
  if (id === 'mammoth') {
    // Dua gading melengkung ke atas mengapit dahi.
    const tusk = [[0.5, 0.5], [1.5, -0.55], [2.55, -0.25], [3.05, 0.85], [2.9, 2.3], [2.4, 1.05], [1.85, 0.6], [1.15, 1.15]];
    return [polygon(tusk), polygon(tusk, -1),
      polygon([[0, 2.4], [0.72, 1.45], [0.34, -0.55], [0, -1.6], [-0.34, -0.55], [-0.72, 1.45]])];
  }
  if (id === 'whitetiger') {
    const fang = [[.23, 1.53], [2.35, 2.62], [1.69, .05], [.61, -1.66], [.84, .54]];
    return [polygon(fang), polygon(fang, -1)];
  }
  if (id === 'onyx') {
    const facet = [[0, 2.9], [2.25, 1.38], [0, 0.6], [-2.25, 1.38]];
    return [polygon(facet), polygon([[0.2, 0.35], [2.4, 1.11], [1.54, -1.1], [0.2, -1.73]]),
      polygon([[0.2, 0.35], [2.4, 1.11], [1.54, -1.1], [0.2, -1.73]], -1)];
  }
  if (id === 'tyrex') {
    const fang = [[0.08, 1.46], [1, 0.96], [3, 2.88], [2.25, 0.52], [0.08, -0.18]];
    return [polygon(fang), polygon(fang, -1),
      polygon([[-2.47, 0.25], [-1.25, -0.38], [-1.12, 0.08], [0, -0.6], [1.12, 0.08],
        [1.25, -0.38], [2.47, 0.25], [1.57, -1], [0, -1.49], [-1.57, -1]])];
  }
  if (id === 'phoenix') {
    const wing = [[0.48, 0.4], [1.26, 1.95], [3.5, 3], [2.25, 1.36], [3.21, 1.68],
      [1.88, 0.55], [2.55, 0.66], [0.44, -0.22]];
    return [polygon(wing), polygon(wing, -1),
      polygon([[0, -1.4], [-0.43, 0.5], [-0.23, 1.9], [0.19, 2.52], [0.7, 1.97], [0.28, 1.9], [0.38, 0.48]])];
  }
  if (id === 'lincah' || id === 'black-skyfang') {
    const wing = [[0.45, 0.1], [3, 1.7], [2.3, 0.75], [3.3, 0.6], [2.1, 0], [2.8, -0.5], [0.45, -0.5]];
    return [
      polygon([[0, 3.2], [0.36, 2.3], [0.3, -0.4], [0, -0.9], [-0.3, -0.4], [-0.36, 2.3]]),
      polygon(wing), polygon(wing, -1),
    ];
  }
  if (id === 'genta') {
    const fin = [[1.55, -0.7], [2.35, 1.75], [2.6, 0.15], [2.05, -0.7]];
    return [
      polygon([[0, 3.2], [0.76, 1.48], [-0.52, 1.95]]),
      polygon([[-0.63, 1.65], [0.9, 1.12], [1.18, 0.4], [-0.98, 0.9]]),
      polygon([[-1.08, 0.56], [1.32, 0.04], [1.5, -0.74], [-1.5, -0.74]]),
      polygon(fin), polygon(fin, -1),
    ];
  }
  const arc = (cx, cy, radius, from, to) => Array.from({ length: 17 }, (_, i) => {
    const angle = THREE.MathUtils.degToRad(from + (to - from) * i / 16);
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  });
  return [
    polygon([...arc(0, 0.9, 2.3, 110, 340), ...arc(0.55, 1.35, 1.75, 325, 125)]),
    polygon([[0.8, 3], [-0.1, 1.2], [0.5, 1.2], [0, -0.5], [1.4, 1.7], [0.8, 1.7], [1.5, 3]]),
  ];
}

function makeAura() {
  const root = new THREE.Group();
  const flames = new THREE.Group();
  const flameGeometry = new THREE.ConeGeometry(0.26, 2.1, 6, 1, true);
  flameGeometry.translate(0, 1.05, 0);
  const flameMaterial = glow(0xffffff, 0.16);
  for (let i = 0; i < 12; i++) {
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    const angle = i / 12 * Math.PI * 2;
    flame.position.set(Math.cos(angle) * 2.55, 0, Math.sin(angle) * 2.55);
    flames.add(flame);
  }

  const ringGeometry = new THREE.RingGeometry(0.86, 1, 56);
  const rings = [0, 0.5].map(phase => {
    const mesh = new THREE.Mesh(ringGeometry, glow(0xffffff, 0.7));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    mesh.userData.phase = phase;
    return mesh;
  });

  const domeGeometry = new THREE.SphereGeometry(2.75, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const dome = new THREE.Group();
  const fill = new THREE.Mesh(domeGeometry, glow(0xffffff, 0.07));
  const shellGeometry = new THREE.SphereGeometry(2.8, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const shell = new THREE.Mesh(shellGeometry, glow(0xffffff, 0.14, { wireframe: true }));
  dome.add(fill, shell);

  const bolts = lines(BOLTS * BOLT_STEPS * 2, electric);
  root.add(flames, ...rings, dome, bolts);

  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((TRAIL - 1) * 36), 3));
  trailGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array((TRAIL - 1) * 36), 3));
  const trail = new THREE.Mesh(trailGeometry, glow(0xffffff, 0.75, { vertexColors: true }));
  trail.frustumCulled = false;

  const emblem = new THREE.Mesh(new THREE.BufferGeometry(), glow(0xffffff, 0.62));

  root.visible = trail.visible = emblem.visible = false;
  return {
    root, flames, rings, dome, shell, bolts, trail, emblem, flameMaterial,
    tint: new THREE.Color(), history: [], age: 0, boltAge: 1,
  };
}

function scatterBolts(mesh, radius, height) {
  const array = mesh.geometry.attributes.position.array;
  let offset = 0;
  for (let bolt = 0; bolt < BOLTS; bolt++) {
    let angle = Math.random() * Math.PI * 2;
    let last = [Math.cos(angle) * 0.5, 0.4 + Math.random() * height, Math.sin(angle) * 0.5];
    for (let step = 1; step <= BOLT_STEPS; step++) {
      angle += (Math.random() - 0.5) * 0.9;
      const reach = 0.5 + radius * step / BOLT_STEPS;
      const next = [Math.cos(angle) * reach, Math.max(0.1, last[1] + (Math.random() - 0.5) * 0.9),
        Math.sin(angle) * reach];
      array.set([...last, ...next], offset);
      offset += 6;
      last = next;
    }
  }
  mesh.geometry.attributes.position.needsUpdate = true;
}

// Dua pita menempel pada lintasan roda. Umur sampel dalam detik menjaga panjang
// jejak saat layar lawan dan pemain berjalan pada laju frame yang berbeda.
function updateTrail(aura, car, dt, enabled, fast) {
  const { history, trail, tint } = aura;
  if (!enabled) history.length = 0;
  else if (dt > 0) {
    for (const mark of history) mark.age += dt;
    while (history.at(-1)?.age > .18) history.pop();
    const last = history[0];
    if (!last || Math.hypot(car.x - last.x, car.z - last.z) > .08) {
      const yaw = car.heading ?? car.yaw;
      history.unshift({ x: car.x, z: car.z, y: (car.lift ?? 0) + .14, age: 0,
        dx: Math.cos(yaw), dz: -Math.sin(yaw) });
      if (history.length > TRAIL) history.pop();
    }
  }
  trail.visible = history.length > 1;
  if (!trail.visible) return;
  const { position, color } = trail.geometry.attributes;
  let n = 0;
  for (let i = 1; i < history.length; i++) {
    for (const side of [-1, 1]) {
      for (const k of [0, 1, 2, 2, 1, 3]) {
        const mark = history[i - 1 + (k >> 1)];
        const fade = 1 - mark.age / .18;
        const edge = k % 2;
        const width = side * (.75 - edge * (fast ? .51 : .2) * fade);
        position.setXYZ(n, mark.x + mark.dx * width, mark.y + (1 - edge) * .09, mark.z + mark.dz * width);
        const light = fade * (edge ? .06 : fast ? 1.5 : .66);
        color.setXYZ(n++, tint.r * light, tint.g * light, tint.b * light);
      }
    }
  }
  trail.geometry.setDrawRange(0, n);
  position.needsUpdate = color.needsUpdate = true;
}

export class JurusEffects {
  constructor(scene) {
    this.scene = scene;
    this.auras = [makeAura(), makeAura()];
    for (const aura of this.auras) scene.add(aura.root, aura.trail, aura.emblem);
    this.bursts = [];
  }

  setup(ids) {
    ids.forEach((id, i) => {
      const aura = this.auras[i];
      aura.tint.set(gears[id].color);
      for (const material of [aura.flameMaterial, aura.shell.material, aura.dome.children[0].material,
        aura.emblem.material, ...aura.rings.map(ring => ring.material)]) material.color.copy(aura.tint);
      if (id === 'phoenix') {
        // Samakan aksen aura dengan Tail flame & Anodised gold gear Phoenix 3D Blender.
        aura.flameMaterial.color.setHex(0xf35a15);
        aura.rings[1].material.color.setHex(0xe7b732);
      }
      aura.emblem.geometry.dispose();
      aura.emblem.geometry = new THREE.ShapeGeometry(emblemShapes(id));
    });
    this.clear();
  }

  // `casting` benar selama cut-in gear ini. `calm` = pengaturan kurangi efek gerak.
  update(dt, index, car, { casting, hushed, camera, calm, racing }) {
    const aura = this.auras[index];
    // `hushed`: gear lain sedang cut-in, jadi aura gear ini disembunyikan dulu.
    const active = car.fall === 0 && !hushed && (casting || car.jurusTime > 0);
    aura.root.visible = aura.emblem.visible = active;
    const fast = active || car.boostTime > 0 || car.spinTrail > 0;
    updateTrail(aura, car, dt, (racing || fast) && !casting && !hushed && !calm && car.fall === 0, fast);
    if (!active) {
      aura.age = 0;
      return;
    }
    aura.age += dt;
    const time = calm ? 0 : aura.age;
    aura.root.position.set(car.x, 0, car.z);
    aura.flames.visible = aura.bolts.visible = !calm;
    aura.flames.rotation.y = time * 2.4;
    aura.flames.children.forEach((flame, i) => {
      const rise = casting ? 1 : 0.45;
      flame.scale.set(1, rise * (0.65 + 0.35 * Math.abs(Math.sin(time * 17 + i * 1.7))), 1);
    });
    for (const ring of aura.rings) {
      const t = calm ? ring.userData.phase : (time * 1.6 + ring.userData.phase) % 1;
      ring.scale.setScalar(1.4 + t * 2.4);
      ring.material.opacity = 0.75 * (1 - t);
    }
    aura.dome.scale.setScalar(casting ? 0.4 + 0.6 * Math.min(1, time * 2.2 + (calm ? 1 : 0)) : 1);
    aura.shell.rotation.y = -time * 1.8;

    aura.boltAge += dt;
    if (aura.boltAge > 0.06) {
      scatterBolts(aura.bolts, 2.6, 1.6);
      aura.boltAge = 0;
    }

    const grow = calm || !casting ? 1 : Math.min(1, 0.35 + time * 1.3);
    aura.emblem.quaternion.copy(camera.quaternion);
    // Lambang berdiri di belakang gear dilihat dari kamera, seperti roh penjaganya.
    const awayX = car.x - camera.position.x;
    const awayZ = car.z - camera.position.z;
    const back = casting ? 2.8 / (Math.hypot(awayX, awayZ) || 1) : 0;
    aura.emblem.position.set(car.x + awayX * back, casting ? 0.7 : 2.6, car.z + awayZ * back);
    aura.emblem.scale.setScalar((casting ? 1 : 0.7) * grow);
    aura.emblem.material.opacity = casting ? 0.65 : 0.35;
  }

  // Benturan biasa memercikkan petir; benturan jurus menambah ledakan cahaya dan gelombang kejut.
  burst({ x, z }, color, big, calm) {
    const group = new THREE.Group();
    group.position.set(x, 0.5, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 56), glow(color, 0.9));
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    const item = { group, ring, age: 0, life: big ? 0.75 : 0.22, big, calm };
    if (!calm) {
      item.bolts = lines(BOLTS * BOLT_STEPS * 2, electric);
      scatterBolts(item.bolts, big ? 4 : 1.8, 1);
      group.add(item.bolts);
    }
    if (big && !calm) {
      item.rays = lines(64 * 2, color);
      const array = item.rays.geometry.attributes.position.array;
      for (let i = 0; i < 64; i++) {
        const angle = Math.random() * Math.PI * 2;
        const lift = (Math.random() - 0.3) * 1.1;
        const direction = [Math.cos(angle), lift, Math.sin(angle)];
        const near = 0.4 + Math.random() * 0.8;
        const far = near + 1 + Math.random() * 2.5;
        array.set([...direction.map(v => v * near), ...direction.map(v => v * far)], i * 6);
      }
      item.core = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), glow(0xffffff, 0.9));
      group.add(item.rays, item.core);
    }
    this.scene.add(group);
    this.bursts.push(item);
  }

  animate(dt) {
    this.bursts = this.bursts.filter(item => {
      item.age += dt;
      const t = item.age / item.life;
      if (t >= 1) {
        this.remove(item);
        return false;
      }
      item.ring.scale.setScalar(item.calm ? 2 : 0.5 + t * (item.big ? 8 : 2.6));
      item.ring.material.opacity = 0.9 * (1 - t);
      if (item.bolts) item.bolts.material.opacity = 1 - t;
      if (item.rays) {
        item.rays.scale.setScalar(0.7 + t * 2);
        item.rays.material.opacity = 1 - t;
        item.core.scale.setScalar(0.5 + t * 2.2);
        item.core.material.opacity = 0.9 * (1 - t) ** 3;
      }
      return true;
    });
  }

  remove(item) {
    this.scene.remove(item.group);
    item.group.traverse(child => {
      child.geometry?.dispose();
      child.material?.dispose();
    });
  }

  clear() {
    for (const item of this.bursts) this.remove(item);
    this.bursts = [];
    for (const aura of this.auras) {
      aura.root.visible = aura.trail.visible = aura.emblem.visible = false;
      aura.history.length = 0;
      aura.age = 0;
    }
  }
}
