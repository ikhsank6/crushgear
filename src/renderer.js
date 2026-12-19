import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gears, gearIds } from './config.js';
import { JurusEffects } from './effects.js';

const playerColor = 0x66edf1;
const rivalColor = 0xff9e64;
const assetUrl = name => import.meta.env.BASE_URL + 'models/' + name + '.glb';
// Show each gear's nose and side armor at its opening angle.
const garageAngles = {
  lincah: { yaw: 0.89, elevation: 0.46 },
  genta: { yaw: 0.55, elevation: 0.65 },
  nadi: { yaw: -0.57, elevation: 0.62 },
};

function ring(inner, outer, color, opacity = 1) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 88),
    new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function lightScene(scene, environment, garage) {
  scene.environment = environment;
  scene.environmentIntensity = garage ? 0.42 : 0.55;
  scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x3c424e, garage ? 1.0 : 1.65));
  const main = new THREE.DirectionalLight(0xfbfaff, garage ? 1.8 : 3.1);
  main.position.set(-7, 13, 6);
  main.castShadow = true;
  const extent = garage ? 5.5 : 14;
  Object.assign(main.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, far: 45 });
  main.shadow.mapSize.set(garage ? 1024 : 1536, garage ? 1024 : 1536);
  main.shadow.normalBias = 0.03;
  main.shadow.bias = -0.0003;
  scene.add(main);

  const rim = new THREE.DirectionalLight(garage ? 0xb9d8ff : 0x91b4ff, garage ? 1.4 : 1.9);
  rim.position.set(5, 4, -6);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xf4eaab, 0.55);
  fill.position.set(-5, 3, -3);
  scene.add(fill);
}

function makeStage() {
  const group = new THREE.Group();
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(2.31, 2.51, 0.25, 96),
    new THREE.MeshStandardMaterial({ color: 0x202a35, metalness: 0.72, roughness: 0.47 }),
  );
  platform.position.y = -0.15;
  platform.receiveShadow = true;
  group.add(platform);
  const edge = ring(2.10, 2.15, 0x658493, 0.7);
  edge.position.y = -0.015;
  group.add(edge);
  const inner = ring(1.78, 1.80, 0x8aa3aa, 0.22);
  inner.position.y = -0.013;
  group.add(inner);
  const accent = new THREE.Mesh(
    new THREE.RingGeometry(2.22, 2.255, 72, 1, 0.08, 3.4),
    new THREE.MeshBasicMaterial({ color: 0xcce86a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
  );
  accent.rotateX(-Math.PI / 2);
  accent.rotateZ(-0.45);
  accent.position.y = -0.01;
  group.add(accent);

  const tickGeometry = new THREE.BufferGeometry();
  const ticks = [];
  for (let index = 0; index < 48; index++) {
    const angle = index / 48 * Math.PI * 2;
    const short = index % 4 === 0 ? 1.96 : 2.02;
    for (const radius of [short, 2.065]) ticks.push(Math.sin(angle) * radius, -0.008, Math.cos(angle) * radius);
  }
  tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
  group.add(new THREE.LineSegments(tickGeometry, new THREE.LineBasicMaterial({ color: 0x6d8fa3, transparent: true, opacity: 0.58 })));
  return group;
}

function marker(color, rival) {
  const group = new THREE.Group();
  group.add(ring(1.66, 1.71, color, 0.75));
  if (rival) group.add(ring(1.78, 1.8, color, 0.36));
  const tip = new THREE.Mesh(new THREE.CircleGeometry(0.15, 3), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  tip.rotation.x = -Math.PI / 2;
  tip.rotation.z = Math.PI / 2;
  tip.position.set(0, 0.006, 1.92);
  group.add(tip);
  group.userData.tip = tip;
  return group;
}

export function spinNodes(model) {
  return model.children.flatMap(child => (child.name.startsWith('spin_') ? [child] : spinNodes(child)));
}

// Gear yang terpental melayang melewati dinding sambil berputar, lalu jatuh di luar arena.
export function flingPose(car, reducedMotion) {
  const t = car.fall;
  if (!t) return { x: car.x, y: 0, z: car.z, rx: 0, ry: car.yaw, rz: 0 };
  if (reducedMotion) return { x: car.x, y: -Math.min(4.8, t ** 2 * 7), z: car.z, rx: 0, ry: car.yaw, rz: 0 };
  return {
    x: car.x + car.flingX * t * 7,
    y: Math.max(-4.8, 6 * t - 9 * t ** 2),
    z: car.z + car.flingZ * t * 7,
    rx: t * 5,
    ry: car.yaw + t * 9,
    rz: t * 2,
  };
}

function modelInstance(source) {
  const copy = source.clone();
  copy.traverse(child => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return copy;
}

export class Graphics {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const generator = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = generator.fromScene(room, 0.07);
    room.dispose();
    generator.dispose();

    this.garage = new THREE.Scene();
    this.battle = new THREE.Scene();
    lightScene(this.garage, this.environment.texture, true);
    lightScene(this.battle, this.environment.texture, false);
    this.garage.add(makeStage());
    this.showcase = new THREE.Group();
    this.garage.add(this.showcase);

    this.garageCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    this.battleCamera = new THREE.OrthographicCamera(-13, 13, 11, -11, 0.1, 100);
    this.battleCamera.position.set(0, 24, 15.5);
    this.battleCamera.lookAt(0, 0, 0);
    this.cutCamera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
    this.cutAge = 0;
    this.mode = 'garage';
    this.resize = new ResizeObserver(() => this.updateSize());
    this.resize.observe(canvas);
    this.models = {};
    this.particles = [];
    this.quality = '';
    this.shake = 0;
    this.spinners = [];
  }

  spin(angle) {
    if (this.reducedMotion) return;
    for (const node of this.spinners) node.rotation.x += angle;
  }

  async load() {
    const loader = new GLTFLoader();
    const ids = [...gearIds, 'arena'];
    await Promise.all(ids.map(async id => {
      const { scene } = await loader.loadAsync(assetUrl(id));
      this.models[id] = scene;
    }));
    const arena = this.models.arena;
    arena.traverse(child => { if (child.isMesh) child.receiveShadow = true; });
    this.battle.add(arena);

    const underlay = new THREE.GridHelper(64, 40, 0x39515f, 0x233743);
    underlay.position.y = -1.1;
    underlay.material.transparent = true;
    underlay.material.opacity = 0.63;
    this.battle.add(underlay);
    this.playerMark = marker(playerColor, false);
    this.rivalMark = marker(rivalColor, true);
    this.battle.add(this.playerMark, this.rivalMark);
    this.effects = new JurusEffects(this.battle);
  }

  settings(settings) {
    this.reducedMotion = settings.reducedMotion;
    const quality = settings.quality === 'auto'
      ? (matchMedia('(pointer: coarse)').matches ? 'low' : 'high')
      : settings.quality;
    if (this.quality === quality) return;
    this.quality = quality;
    this.renderer.shadowMap.enabled = quality === 'high';
    this.updateSize();
  }

  updateSize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const aspect = width / height;
    const ratio = Math.min(devicePixelRatio, this.quality === 'low' ? 1 : 1.65);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.garageCamera.aspect = aspect;
    this.garageCamera.fov = Math.max(24, 30 / aspect);
    this.garageCamera.updateProjectionMatrix();

    const viewHeight = Math.max(17, 25.5 / aspect);
    this.battleCamera.left = -viewHeight * aspect / 2;
    this.battleCamera.right = viewHeight * aspect / 2;
    this.battleCamera.top = viewHeight / 2;
    this.battleCamera.bottom = -viewHeight / 2;
    this.battleCamera.updateProjectionMatrix();
  }

  thumbnail(id) {
    const scene = new THREE.Scene();
    lightScene(scene, this.environment.texture, true);
    const model = modelInstance(this.models[id]);
    model.rotation.y = garageAngles[id].yaw;
    scene.add(model);
    const camera = new THREE.PerspectiveCamera(31, 1.76, 0.1, 30);
    camera.position.set(0, 3.45, 4.85);
    camera.lookAt(0, 0.38, 0.32);
    const shadow = this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(408, 232, false);
    this.renderer.render(scene, camera);
    const image = this.canvas.toDataURL('image/png');
    this.renderer.shadowMap.enabled = shadow;
    this.updateSize();
    return image;
  }

  select(id) {
    this.showcase.clear();
    this.showcase.add(modelInstance(this.models[id]));
    this.spinners = spinNodes(this.showcase);
    const { yaw, elevation } = garageAngles[id];
    this.showcase.rotation.y = yaw;
    this.previewDelay = 3;
    this.garageCamera.position.set(0, 0.36 + 9.6 * Math.sin(elevation), 9.6 * Math.cos(elevation));
    this.garageCamera.lookAt(0, 0.36, 0);
  }

  garageMode() {
    this.mode = 'garage';
    this.renderer.toneMappingExposure = 1.25;
    this.clearParticles();
    this.updateSize();
  }

  duelMode(player, rival) {
    if (this.player) this.battle.remove(this.player, this.rival);
    this.player = modelInstance(this.models[player]);
    this.rival = modelInstance(this.models[rival]);
    this.battle.add(this.player, this.rival);
    this.spinners = [...spinNodes(this.player), ...spinNodes(this.rival)];
    this.ids = [player, rival];
    this.effects.setup(this.ids);
    this.cutAge = 0;
    // Penunjuk arah diletakkan di depan moncong, supaya tidak tertutup senjata.
    this.playerMark.userData.tip.position.z = gears[player].front + 0.25;
    this.rivalMark.userData.tip.position.z = gears[rival].front + 0.25;
    this.mode = 'duel';
    this.clearParticles();
    this.updateSize();
  }

  clearParticles() {
    for (const item of this.particles) this.removeParticle(item);
    this.particles = [];
    this.shake = 0;
    this.effects?.clear();
  }

  impact({ x, z, strength, jurus = null }) {
    // Hantaman jurus meledak, benturan atau pantulan keras biasa hanya memercikkan petir.
    if (jurus) {
      const caster = jurus === 'rival' ? 1 : 0;
      this.effects.burst({ x, z }, gears[this.ids[caster]].color, true, this.reducedMotion);
    } else if (strength > 0.35) {
      this.effects.burst({ x, z }, '#ffffff', false, this.reducedMotion);
    }
    if (this.reducedMotion) return;
    const count = (this.quality === 'low' ? 8 : 15) * (jurus ? 4 : 2);
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 6);
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xffae52, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.position.set(x, 0.32, z);
    lines.frustumCulled = false;
    this.battle.add(lines);
    const velocities = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 4.9;
      return [Math.sin(angle) * speed, 0.8 + Math.random() * 3, Math.cos(angle) * speed];
    });
    this.particles.push({ lines, position, velocities, age: 0 });
    this.shake = Math.max(this.shake, jurus ? 0.55 : strength * 0.105);
  }

  removeParticle({ lines }) {
    this.battle.remove(lines);
    lines.geometry.dispose();
    lines.material.dispose();
  }

  animateParticles(dt) {
    this.particles = this.particles.filter(item => {
      item.age += dt;
      if (item.age >= 0.37) {
        this.removeParticle(item);
        return false;
      }
      const t = item.age;
      item.velocities.forEach(([x, y, z], i) => {
        const tail = Math.max(0, t - 0.055);
        item.position.set([x * t, Math.max(0, y * t - 5 * t ** 2), z * t,
          x * tail, Math.max(0, y * tail - 5 * tail ** 2), z * tail], i * 6);
      });
      item.lines.geometry.attributes.position.needsUpdate = true;
      item.lines.material.opacity = Math.max(0, 1 - t / 0.37);
      return true;
    });
  }

  render(dt, view) {
    if (this.mode === 'garage') {
      this.previewDelay = Math.max(0, this.previewDelay - dt);
      if (!this.reducedMotion && !this.previewDelay) this.showcase.rotation.y += dt * 0.18;
      this.renderer.render(this.garage, this.garageCamera);
      return;
    }
    const pairs = [[view.player, this.player, this.playerMark], [view.rival, this.rival, this.rivalMark]];
    const camera = this.frameCutin(dt, view);
    for (const [index, [car, mesh, mark]] of pairs.entries()) {
      const pose = flingPose(car, this.reducedMotion);
      mesh.position.set(pose.x, pose.y, pose.z);
      mesh.rotation.set(pose.rx, pose.ry, pose.rz, 'YXZ');
      const casting = view.cutin?.side === (index ? 'rival' : 'player');
      this.effects.update(dt, index, car, { casting, hushed: Boolean(view.cutin) && !casting, camera, calm: this.reducedMotion });
      mark.position.set(car.x, 0.025, car.z);
      mark.rotation.y = car.yaw;
      mark.scale.setScalar(car.boostTime > 0 && !this.reducedMotion ? 1.06 : 1);
      mark.visible = car.fall === 0 && !view.cutin;
    }
    this.spin(dt * (view.cutin ? 40 : 18));
    this.animateParticles(dt);
    this.effects.animate(dt);
    this.shake *= Math.exp(-dt * 15);
    this.battleCamera.position.x = this.shake > 0.002 ? Math.sin(performance.now() / 20) * this.shake : 0;
    this.renderer.toneMappingExposure = view.cutin ? 0.45 : 1.25;
    this.renderer.render(this.battle, camera);
  }

  // Selama cut-in kamera mendekat ke penyerang dari sisi yang membelakangi lawan, jadi lawan
  // terlihat di latar dan tidak menghalangi.
  frameCutin(dt, view) {
    if (!view.cutin || this.reducedMotion) {
      this.cutAge = 0;
      return this.battleCamera;
    }
    this.cutAge += dt;
    const car = view[view.cutin.side];
    const other = view[view.cutin.side === 'player' ? 'rival' : 'player'];
    const progress = Math.min(1, this.cutAge);
    const angle = Math.atan2(car.x - other.x, car.z - other.z) + 0.75 - progress * 0.4;
    const distance = 7.4 - progress * 1.6;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    this.cutCamera.aspect = width / height || 1;
    this.cutCamera.updateProjectionMatrix();
    this.cutCamera.position.set(car.x + Math.sin(angle) * distance, 4.2 - progress, car.z + Math.cos(angle) * distance);
    this.cutCamera.lookAt(car.x, -0.1, car.z);
    return this.cutCamera;
  }
}
