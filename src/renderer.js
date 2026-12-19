import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gears, gearIds } from './config.js';
import { moveWeapons, weaponNodes } from './weapons.js';
import { JurusEffects } from './effects.js';
import { spirits, SUMMON } from './jurus.js';
import { OPENING, OpeningShow } from './opening.js';
import { Spirits } from './spirits.js';

const playerColor = 0x37b6ff;
const rivalColor = 0xff5a4d;
const assetUrl = name => import.meta.env.BASE_URL + 'models/' + name + '.glb';
// Show each gear's nose and side armor at its opening angle.
const garageAngles = {
  lincah: { yaw: 0.89, elevation: 0.46 },
  genta: { yaw: 0.55, elevation: 0.65 },
  nadi: { yaw: -0.57, elevation: 0.62 },
  phoenix: { yaw: -0.48, elevation: 0.52 },
  tyrex: { yaw: -0.28, elevation: 0.39 },
  mantis: { yaw: 0.62, elevation: 0.6 },
};

// Kamera duel: pandangan vertikalnya 36 derajat dan miring 50 derajat. Saat gear berdekatan kamera
// maju dan condong ke titik tengah mereka, saat berjauhan mundur sampai seluruh ring terlihat.
const battleFov = 36;
const battlePitch = 52 * Math.PI / 180;

export function battleFrame(player, rival, aspect, calm) {
  const half = Math.tan(battleFov / 2 * Math.PI / 180);
  const whole = Math.max(23, 12.4 / (half * aspect));
  if (calm) return { x: 0, z: 0, distance: whole };
  const spread = Math.min(1, Math.hypot(player.x - rival.x, player.z - rival.z) / 12);
  return {
    x: (player.x + rival.x) / 2 * 0.25,
    z: (player.z + rival.z) / 2 * 0.25,
    distance: whole - (1 - spread) * 2,
  };
}

// Lantai arena diberi warna lebih pekat supaya gear menonjol.
const arenaColors = { 'Ring floor': 0x070a26, 'Ring infield': 0x0d1140, 'Ring base': 0x05061a };

// Buang segitiga yang menjulang di atas `height`, dipakai untuk menghapus tiang di atas ring.
export function trimAbove(geometry, height) {
  const position = geometry.getAttribute('position');
  const index = geometry.index.array;
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const triangle = [index[i], index[i + 1], index[i + 2]];
    if (triangle.every(vertex => position.getY(vertex) <= height)) kept.push(...triangle);
  }
  geometry.setIndex(kept);
  return geometry;
}

function makeStadium() {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 64),
    new THREE.MeshBasicMaterial({ color: 0x0b0d26, transparent: true, opacity: 0.92 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.1;
  group.add(ground);
  // Lampu penonton berderet mengelilingi ring.
  const colors = [0xffc61a, 0xffffff, 0x37b6ff, 0xff5a4d].map(value => new THREE.Color(value));
  const positions = [];
  const tints = [];
  for (let row = 0; row < 5; row++) {
    const radius = 10 + row * 1.7;
    for (let index = 0; index < 96; index++) {
      const angle = (index + (row % 2) / 2) / 96 * Math.PI * 2;
      const x = Math.sin(angle) * radius;
      positions.push(x + Math.sign(x) * 4.5, -0.7 + row * 0.35, Math.cos(angle) * radius);
      const tint = colors[(index * 7 + row * 3) % colors.length];
      tints.push(tint.r, tint.g, tint.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  group.add(new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.26, vertexColors: true, transparent: true, opacity: 0.75,
  })));
  return group;
}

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

export function spinNodes(model, prefix = 'spin_') {
  return model.children.flatMap(child => (child.name.startsWith(prefix) ? [child] : spinNodes(child, prefix)));
}

// Gergaji berputar mendatar, jadi dipisahkan dari roda samping.
export function sawNodes(model) {
  return spinNodes(model, 'saw_');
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
    this.opening = new THREE.Scene();
    lightScene(this.garage, this.environment.texture, true);
    lightScene(this.battle, this.environment.texture, false);
    lightScene(this.opening, this.environment.texture, false);
    const fireRim = new THREE.DirectionalLight(0xff772e, 2.4);
    fireRim.position.set(0, -4, -10);
    this.opening.add(fireRim);
    this.garage.add(makeStage());
    this.showcase = new THREE.Group();
    this.garage.add(this.showcase);

    this.garageCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    this.battleCamera = new THREE.PerspectiveCamera(battleFov, 1, 0.1, 120);
    this.openingCamera = new THREE.PerspectiveCamera(OPENING.fov, 1, 0.1, 80);
    this.openingCamera.position.set(0, OPENING.cameraY, OPENING.cameraZ);
    this.openingCamera.lookAt(0, OPENING.cameraY, 0);
    this.openingShow = null;
    this.onOpeningPass = null;
    this.follow = null;
    this.cutCamera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
    this.acting = null;
    this.previewTime = null;
    this.mode = 'garage';
    this.resize = new ResizeObserver(() => this.updateSize());
    this.resize.observe(canvas);
    this.models = {};
    this.particles = [];
    this.quality = '';
    this.shake = 0;
    this.spinners = [];
    this.saws = [];
    this.weapons = [];
    this.stroke = 0;
  }

  spin(angle) {
    if (this.reducedMotion) return;
    for (const node of this.spinners) node.rotation.x += angle;
    // Gergaji kiri dan kanan berputar berlawanan, ke arah dalam.
    for (const node of this.saws) node.rotation.y += node.name.endsWith('left') ? angle : -angle;
    moveWeapons(this.weapons, this.stroke += angle);
  }

  async load(openingId = null, onOpeningReady = null) {
    const loader = new GLTFLoader();
    const ids = [...gearIds, 'arena'];
    await Promise.all(ids.map(async id => {
      const { scene } = await loader.loadAsync(assetUrl(id));
      this.models[id] = scene;
      if (id === openingId && onOpeningReady) onOpeningReady();
    }));
    const arena = this.models.arena;
    arena.traverse(child => {
      // Tiang lampu melintang di atas ring menutupi gear.
      if (child.name.startsWith('Gantry')) child.visible = false;
      if (!child.isMesh) return;
      child.receiveShadow = true;
      if (child.material.name === 'Ring steel') trimAbove(child.geometry, 0.75);
      const color = arenaColors[child.material.name];
      if (color) child.material.color.setHex(color);
    });
    this.battle.add(arena, makeStadium());
    this.playerMark = marker(playerColor, false);
    this.rivalMark = marker(rivalColor, true);
    this.battle.add(this.playerMark, this.rivalMark);
    this.effects = new JurusEffects(this.battle);
    this.summons = [new Spirits(this.battle), new Spirits(this.battle)];
    this.preview = new Spirits(this.garage);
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
    this.garageCamera.fov = aspect >= 1 ? 30 : Math.atan(2.7 / (9.6 * aspect)) * 360 / Math.PI;
    // Gear digeser dari tengah supaya tidak tertutup panel: ke kanan di layar lebar, ke atas di
    // layar tegak.
    if (aspect >= 1) this.garageCamera.setViewOffset(width, height, -width * 0.07, height * 0.04, width, height);
    else {
      const shift = height < 740 ? 0.21 : 0.14;
      this.garageCamera.setViewOffset(width, height, 0, height * shift, width, height);
    }
    this.garageCamera.updateProjectionMatrix();

    this.battleCamera.aspect = aspect;
    this.battleCamera.updateProjectionMatrix();

    this.openingCamera.aspect = aspect;
    this.openingCamera.updateProjectionMatrix();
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
    this.preview?.clear();
    this.previewTime = null;
    this.shown = id;
    this.showcase.clear();
    this.showcase.add(modelInstance(this.models[id]));
    this.spinners = spinNodes(this.showcase);
    this.saws = sawNodes(this.showcase);
    this.weapons = weaponNodes(this.showcase);
    const { yaw, elevation } = garageAngles[id];
    this.showcase.rotation.y = yaw;
    this.previewDelay = 3;
    this.garageCamera.position.set(0, 0.36 + 9.6 * Math.sin(elevation), 9.6 * Math.cos(elevation));
    this.garageCamera.lookAt(0, 0.36, 0);
  }

  openingMode(id, onPass = null) {
    this.openingShow?.clear();
    this.openingShow = new OpeningShow(this.opening, this.models[id], gears[id].color);
    this.onOpeningPass = onPass;
    this.mode = 'opening';
    this.renderer.toneMappingExposure = 1.3;
    this.updateSize();
  }

  garageMode() {
    this.openingShow?.clear();
    this.openingShow = null;
    this.onOpeningPass = null;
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
    this.saws = [...sawNodes(this.player), ...sawNodes(this.rival)];
    this.weapons = [...weaponNodes(this.player), ...weaponNodes(this.rival)];
    this.ids = [player, rival];
    this.effects.setup(this.ids);
    this.follow = null;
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
    for (const summon of this.summons ?? []) summon.clear();
    this.acting = null;
  }

  // Di garasi: putar animasi roh gear yang sedang dipilih.
  previewJurus(color) {
    if (!this.shown) return;
    this.previewTime = 0;
    this.showcase.rotation.y = Math.PI / 2;
    this.preview.summon(spirits[this.shown].kind, color, { x: 0, z: 0 }, { x: 6, z: 0 });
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
    if (this.mode === 'opening') {
      if (this.openingShow) {
        const result = this.openingShow.update(dt, this.openingCamera.aspect);
        if (result.passed) this.onOpeningPass?.();
      }
      this.renderer.render(this.opening, this.openingCamera);
      return;
    }
    if (this.mode === 'garage') {
      this.spin(dt * 8);
      if (this.previewTime !== null) {
        this.renderPreview(dt);
        return;
      }
      this.previewDelay = Math.max(0, this.previewDelay - dt);
      if (!this.reducedMotion && !this.previewDelay) this.showcase.rotation.y += dt * 0.18;
      this.renderer.render(this.garage, this.garageCamera);
      return;
    }
    this.act(dt, view);
    const pairs = [[view.player, this.player, this.playerMark], [view.rival, this.rival, this.rivalMark]];
    this.frameDuel(dt, view);
    const camera = this.frameCutin(dt, view);
    for (const [index, [car, mesh, mark]] of pairs.entries()) {
      const pose = flingPose(car, this.reducedMotion);
      mesh.position.set(pose.x, pose.y, pose.z);
      mesh.rotation.set(pose.rx, pose.ry, pose.rz, 'YXZ');
      const casting = view.cutin?.side === (index ? 'rival' : 'player');
      this.effects.update(dt, index, car, { casting, hushed: Boolean(view.cutin) && !casting, camera, calm: this.reducedMotion });
      // Lambang dan kubah lama digantikan roh.
      this.effects.auras[index].emblem.visible = this.effects.auras[index].dome.visible = false;
      mark.position.set(car.x, 0.025, car.z);
      mark.rotation.y = car.yaw;
      mark.scale.setScalar(car.boostTime > 0 && !this.reducedMotion ? 1.06 : 1);
      mark.visible = car.fall === 0 && !view.cutin;
    }
    this.spin(dt * (view.cutin ? 40 : 18));
    this.animateParticles(dt);
    this.effects.animate(dt);
    this.shake *= Math.exp(-dt * 15);
    this.renderer.toneMappingExposure = view.cutin ? 0.45 : 1.25;
    this.renderer.render(this.battle, camera);
  }

  frameDuel(dt, view) {
    const wanted = battleFrame(view.player, view.rival, this.battleCamera.aspect, this.reducedMotion);
    this.follow ??= { ...wanted };
    const blend = 1 - Math.exp(-dt * 3);
    for (const key of ['x', 'z', 'distance']) this.follow[key] += (wanted[key] - this.follow[key]) * blend;
    const { x, z, distance } = this.follow;
    const shake = this.shake > 0.002 ? Math.sin(performance.now() / 20) * this.shake : 0;
    // Titik pandang sedikit ke depan arena supaya ring naik tanpa masuk ke bawah papan skor.
    this.battleCamera.position.set(x + shake, Math.sin(battlePitch) * distance, z + 0.6 + Math.cos(battlePitch) * distance);
    this.battleCamera.lookAt(x + shake, 0, z + 0.6);
  }

  // Memunculkan roh saat jurus dipanggil dan menjalankannya sampai memudar.
  act(dt, view) {
    const { cutin } = view;
    // Daftar pemanggil yang baru berarti jurus baru, walau roh sebelumnya masih memudar.
    if (cutin && this.acting?.casters !== cutin.casters) {
      for (const summon of this.summons) summon.clear();
      this.acting = { time: 0, casters: cutin.casters };
      cutin.casters.forEach(side => {
        const index = side === 'player' ? 0 : 1;
        const target = side === 'player' ? view.rival : view.player;
        const id = this.ids[index];
        this.summons[index].summon(spirits[id].kind, gears[id].color, view[side], target);
      });
    }
    if (!this.acting) return;
    this.acting.time = cutin ? cutin.time : Math.max(this.acting.time, SUMMON.rise + SUMMON.strike) + dt;
    let alive = false;
    for (const summon of this.summons) alive = summon.pose(this.acting.time, this.reducedMotion) || alive;
    if (!alive) this.acting = null;
  }

  // Kamera sinematik: menengadah ke roh saat muncul, lalu mundur ke samping melihat serangannya.
  frameCutin(dt, view) {
    const { cutin } = view;
    if (!cutin || this.reducedMotion) return this.battleCamera;
    const car = view[cutin.side];
    const other = view[cutin.side === 'player' ? 'rival' : 'player'];
    const gap = Math.hypot(other.x - car.x, other.z - car.z) || 1;
    const fx = (other.x - car.x) / gap;
    const fz = (other.z - car.z) / gap;
    // Sisi garis serang yang menghadap penonton (z positif).
    const turn = fx >= 0 ? 1 : -1;
    const sx = -fz * turn;
    const sz = fx * turn;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const aspect = width / height || 1;
    const fit = Math.max(1, 1.6 / aspect);

    const drift = Math.min(1, cutin.time / SUMMON.rise);
    const close = new THREE.Vector3(
      car.x + (fx * (7.5 - drift) + sx * (9.5 + drift)) * fit, 2.6 + drift * 0.8,
      car.z + (fz * (7.5 - drift) + sz * (9.5 + drift)) * fit);
    const closeAim = new THREE.Vector3(car.x - fx * 0.8, 3.5, car.z - fz * 0.8);
    const wide = new THREE.Vector3(
      (car.x + other.x) / 2 + sx * (13 + gap * 0.7) * fit, 7 + gap * 0.15,
      (car.z + other.z) / 2 + sz * (13 + gap * 0.7) * fit);
    const wideAim = new THREE.Vector3((car.x + other.x) / 2, 2.2, (car.z + other.z) / 2);
    const t = Math.min(1, Math.max(0, (cutin.time - SUMMON.rise) / 0.35));
    const blend = t * t * (3 - 2 * t);

    this.cutCamera.aspect = aspect;
    this.cutCamera.updateProjectionMatrix();
    this.cutCamera.position.lerpVectors(close, wide, blend);
    this.cutCamera.lookAt(closeAim.lerp(wideAim, blend));
    return this.cutCamera;
  }

  renderPreview(dt) {
    this.previewTime += dt;
    // Layar tegak sudah memakai FOV horizontal tetap. Menjauhkan kamera lagi
    // akan mendorong model melewati batas jarak pandang.
    const { aspect } = this.garageCamera;
    const fit = aspect < 1 ? 1.23 : Math.max(1, 1.5 / aspect);
    if (!this.preview.pose(this.previewTime, this.reducedMotion)) {
      this.select(this.shown);
    } else {
      this.garageCamera.position.set(9 * fit, 7, 23 * fit);
      this.garageCamera.lookAt(1, 3.6, 0);
    }
    this.renderer.render(this.garage, this.garageCamera);
  }
}
