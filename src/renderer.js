import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gears, gearIds } from './config.js';
import { ARENA_SCALE } from './command-motion.js';
import { keepInsideHangar, makeHangar, paintDeck } from './hangar.js';
import { makeArenaFx } from './arena-fx.js';
import { makeStageFx } from './garage-stage.js';
import { GARAGE_SPIN_RATE, moveWeapons, weaponNodes } from './weapons.js';
import { JurusEffects } from './effects.js';
import { spirits, SUMMON } from './jurus.js';
import { castWidth, joltPose, RUSH, rushPose } from './rush.js';
import { OPENING, OpeningShow } from './opening.js';
import { LaunchThrow } from './launch-throw.js';
import { useSpiritModels } from './spirit-models.js';
import { useMammothModel } from './mammoth.js';
import { useScorpionModel } from './scorpion.js';
import { useTigerModel } from './tiger.js';
import { Spirits } from './spirits.js';

const playerColor = 0x37b6ff;
const rivalColor = 0xff5a4d;
const assetUrl = name => import.meta.env.BASE_URL + 'models/' + name + '.glb';
// Show each gear's nose and side armor at its opening angle.
const garageAngles = {
  lincah: { yaw: 0.89, elevation: 0.46 },
  'black-skyfang': { yaw: 0.71, elevation: 0.58 },
  genta: { yaw: 0.55, elevation: 0.65 },
  nadi: { yaw: -0.57, elevation: 0.62 },
  phoenix: { yaw: -0.69, elevation: 0.55 },
  tyrex: { yaw: -0.28, elevation: 0.39 },
  mantis: { yaw: 0.62, elevation: 0.6 },
  onyx: { yaw: -0.83, elevation: 0.44 },
  whitetiger: { yaw: 0.78, elevation: 0.44 },
  mammoth: { yaw: 0.66, elevation: 0.52 },
  scorpion: { yaw: 0.72, elevation: 0.7 },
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

export function makeStadium() {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 64),
    new THREE.MeshBasicMaterial({ color: 0x111723, transparent: true, opacity: 0.92 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.1;
  // Digambar lebih dulu daripada pendar jurus yang tidak menulis depth, supaya tidak menimpanya.
  ground.renderOrder = -1;
  group.add(ground);
  group.add(makeHangar());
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
  const extent = garage ? 5.5 : 18;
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
    new THREE.CylinderGeometry(2.31, 2.42, 0.5, 96),
    // Podium putih seperti panggung studio, supaya gear jadi pusat perhatian.
    new THREE.MeshStandardMaterial({ color: 0xc3cbf0, metalness: 0.05, roughness: 0.55 }),
  );
  platform.position.y = -0.275;
  platform.receiveShadow = true;
  group.add(platform);
  const edge = ring(2.10, 2.15, 0x6f7fc4, 0.8);
  edge.position.y = -0.015;
  group.add(edge);
  const inner = ring(1.78, 1.80, 0x7482c0, 0.4);
  inner.position.y = -0.013;
  group.add(inner);
  const accent = new THREE.Mesh(
    new THREE.RingGeometry(2.22, 2.255, 72, 1, 0.08, 3.4),
    new THREE.MeshBasicMaterial({ color: 0xcce86a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
  );
  accent.rotateX(-Math.PI / 2);
  accent.rotateZ(-0.45);
  accent.position.y = -0.01;
  accent.name = 'accent';
  group.add(accent);

  const tickGeometry = new THREE.BufferGeometry();
  const ticks = [];
  for (let index = 0; index < 48; index++) {
    const angle = index / 48 * Math.PI * 2;
    const short = index % 4 === 0 ? 1.96 : 2.02;
    for (const radius of [short, 2.065]) ticks.push(Math.sin(angle) * radius, -0.008, Math.cos(angle) * radius);
  }
  tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
  group.add(new THREE.LineSegments(tickGeometry, new THREE.LineBasicMaterial({ color: 0x6674b4, transparent: true, opacity: 0.7 })));
  return group;
}

// Pita mengikuti kedua sisi bodi. Ujungnya memudar sepanjang arah putaran.
function spinRibbon(sign) {
  const positions = [];
  const colors = [];
  const faces = [];
  for (let blade = 0; blade < 3; blade++) {
    const base = positions.length / 3;
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const angle = blade * 2 * Math.PI / 3 - sign * t * 2.85;
      const radius = 1.8 + 1.03 * t;
      for (const edge of [0, 1]) {
        const r = radius + edge * 0.42 * (1 - t);
        positions.push(r * Math.sin(angle), 0.24 + 0.36 * t + 0.18 * edge, r * Math.cos(angle));
        colors.push(1, 1, 1, (1 - t) * (edge ? 0.96 : 0.06));
      }
      const j = base + i * 2;
      if (i) faces.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(faces);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}

// Inti percikan panas di antara dua gear. Teksturnya dipakai ulang pada setiap benturan.
function makeWeld() {
  const data = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) {
    const x = (i % 64 - 31.5) / 32;
    const y = (Math.floor(i / 64) - 31.5) / 32;
    const glow = Math.max(0, 1 - Math.hypot(x * 1.8, y));
    const ray = Math.exp(-Math.abs(y) * 42) * (1 - Math.abs(x));
    data.set([255, 92 + 163 * glow, 15 + 221 * glow ** 3, 255 * Math.min(1, glow ** 2 * 1.8 + ray)], i * 4);
  }
  const map = new THREE.DataTexture(data, 64, 64);
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.Sprite(new THREE.SpriteMaterial({
    map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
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
  const swirl = new THREE.Group();
  for (const turn of [0, Math.PI]) {
    const arc = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.2, 32, 1, turn, 2.2), new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    arc.rotation.x = -Math.PI / 2;
    swirl.add(arc);
  }
  swirl.visible = false;
  group.add(swirl);
  group.userData.swirl = swirl;
  return group;
}

// Seberapa miring badan gear saat membelok sebesar `turned` radian dalam `dt` detik.
export function leanFor(turned, dt) {
  if (!dt) return 0;
  const rate = Math.atan2(Math.sin(turned), Math.cos(turned)) / dt;
  return Math.max(-0.2, Math.min(0.2, -rate * 0.05));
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
    this.battle.background = new THREE.Color(0x101622);
    this.opening = new THREE.Scene();
    lightScene(this.garage, this.environment.texture, true);
    lightScene(this.battle, this.environment.texture, false);
    lightScene(this.opening, this.environment.texture, false);
    const fireRim = new THREE.DirectionalLight(0xff772e, 2.4);
    fireRim.position.set(0, -4, -10);
    this.opening.add(fireRim);
    const stage = makeStage();
    this.stageAccent = stage.getObjectByName('accent').material;
    this.stageFx = makeStageFx();
    this.garage.add(stage, this.stageFx.group);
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
    this.trackCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.cutCamera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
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
    this.driveSparks = this.makeDriveSparks();
    this.battle.add(this.driveSparks.lines);
  }

  makeDriveSparks() {
    const count = 160;
    const position = new Float32Array(count * 6);
    const colors = new Float32Array(count * 6);
    const head = new THREE.Color(0xfff2c2);
    const tail = new THREE.Color(0xff5a12);
    for (let i = 0; i < count; i++) {
      const base = i * 6;
      colors[base] = head.r; colors[base + 1] = head.g; colors[base + 2] = head.b;
      colors[base + 3] = tail.r; colors[base + 4] = tail.g; colors[base + 5] = tail.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    lines.visible = false;
    const items = Array.from({ length: count }, () => ({ active: false, age: 0, life: 0.25, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0 }));
    return { lines, position, items, cursor: 0, count };
  }

  emitDriveSpark(x, y, z, vx, vy, vz, life = 0.26) {
    const pool = this.driveSparks;
    const spark = pool.items[pool.cursor++ % pool.count];
    spark.active = true;
    spark.age = 0;
    spark.life = life;
    spark.px = x;
    spark.py = y;
    spark.pz = z;
    spark.vx = vx;
    spark.vy = vy;
    spark.vz = vz;
  }

  updateDriveSparks(dt) {
    const pool = this.driveSparks;
    if (!pool) return;
    let any = false;
    const pos = pool.position;
    for (let i = 0; i < pool.count; i++) {
      const spark = pool.items[i];
      const base = i * 6;
      if (!spark.active) {
        pos.fill(0, base, base + 6);
        continue;
      }
      spark.age += dt;
      if (spark.age >= spark.life) {
        spark.active = false;
        pos.fill(0, base, base + 6);
        continue;
      }
      any = true;
      const t = spark.age;
      const tail = Math.max(0, t - 0.055);
      pos[base] = spark.px + spark.vx * t;
      pos[base + 1] = Math.max(0.03, spark.py + spark.vy * t - 6.5 * t * t);
      pos[base + 2] = spark.pz + spark.vz * t;
      pos[base + 3] = spark.px + spark.vx * tail;
      pos[base + 4] = Math.max(0.03, spark.py + spark.vy * tail - 6.5 * tail * tail);
      pos[base + 5] = spark.pz + spark.vz * tail;
    }
    pool.lines.visible = any;
    pool.lines.geometry.attributes.position.needsUpdate = true;
  }

  spin(angle) {
    if (this.reducedMotion) return;
    for (const node of this.spinners) node.rotation.x += angle;
    // Gergaji kiri dan kanan berputar berlawanan, ke arah dalam.
    for (const node of this.saws) node.rotation.y += node.name.endsWith('left') ? angle : -angle;
    moveWeapons(this.weapons, this.stroke += angle);
  }

  async load(openingIds = [], onOpeningReady = null) {
    const loader = new GLTFLoader();
    const loadModel = async id => {
      const { scene, animations } = await loader.loadAsync(assetUrl(id));
      // GLTFLoader memisahkan klip dari scene. Ikutkan saat model disalin untuk intro, garasi dan duel.
      scene.animations = animations;
      this.models[id] = scene;
    };
    const ids = [...gearIds, 'arena', 'spirits', 'tiger', 'mammoth-spirit', 'scorpion-spirit'];
    const first = (Array.isArray(openingIds) ? openingIds : [openingIds]).filter(id => id && ids.includes(id));
    if (first.length) {
      // Muat dua gear intro lebih dulu supaya adegan benturan langsung jalan tanpa menunggu seluruh aset.
      await Promise.all(first.map(loadModel));
      onOpeningReady?.();
    }
    await Promise.all(ids.filter(id => !this.models[id]).map(loadModel));
    useSpiritModels(this.models.spirits);
    useTigerModel(this.models.tiger);
    useMammothModel(this.models['mammoth-spirit']);
    useScorpionModel(this.models['scorpion-spirit']);
    const arena = this.models.arena;
    arena.traverse(child => {
      // Tiang lampu melintang di atas ring menutupi gear.
      if (child.name.startsWith('Gantry')) child.visible = false;
      if (!child.isMesh) return;
      child.receiveShadow = true;
      if (child.material.name === 'Ring steel') trimAbove(child.geometry, 0.75);
      const material = child.material.name;
      if (material === 'Ring floor') paintDeck(child);
      else if (!['Ring base', 'Ring wall', 'Ring steel'].includes(material)) child.visible = false;
    });
    this.arenaFx = makeArenaFx();
    this.arena = new THREE.Group();
    this.arena.add(arena, makeStadium(), this.arenaFx.group);
    this.spinTrails = [spinRibbon(1), spinRibbon(-1)];
    this.weld = makeWeld();
    this.battle.add(this.arena, this.weld, ...this.spinTrails);
    this.playerMark = marker(playerColor, false);
    this.rivalMark = marker(rivalColor, true);
    this.battle.add(this.playerMark, this.rivalMark);
    this.effects = new JurusEffects(this.battle);
    this.summons = [new Spirits(this.battle), new Spirits(this.battle)];
    this.launchThrow = new LaunchThrow(this.battle);
    this.preview = new Spirits(this.garage);
    // Lampu roh dipasang tetap (intensitas nol) supaya shader tidak disusun ulang saat jurus.
    const lamp = scene => { const light = new THREE.PointLight(0xffffff, 0, 30, 1.6); scene.add(light); return light; };
    this.lamps = [lamp(this.battle), lamp(this.battle)];
    this.previewLamp = lamp(this.garage);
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
    // Di layar tegak gear diletakkan di tengah ruang panggung (tingginya mengikuti sisa layar)
    // dan ukurannya dibatasi oleh ruang itu supaya tidak meluber ke roda gear.
    const mark = this.canvas.closest?.('.garage')?.querySelector('[data-stage]');
    if (mark && mark !== this.stageMark) {
      this.stageMark = mark;
      this.resize.observe(mark);
    }
    const stage = mark?.offsetHeight || height * 0.34;
    const middle = mark?.offsetHeight ? mark.offsetTop + stage * 0.58 : 100 + stage / 2;
    // Sisakan ruang untuk ujung pedang saat gear berputar di antara roda pilihan dan panel level.
    const fitStage = pixels => Math.atan((2.7 * height) / (9.6 * pixels)) * 360 / Math.PI;
    if (aspect > 1) {
      const span = mark?.offsetWidth ? mark.offsetWidth + 80 : width;
      this.garageCamera.fov = Math.max(height < 540 ? 31 : 27.5, fitStage(span));
      const offset = mark?.offsetWidth ? (width - mark.offsetWidth) / 2 - mark.offsetLeft : width * 0.05;
      this.garageCamera.setViewOffset(width, height, offset, height * 0.07, width, height);
    } else {
      this.garageCamera.fov = fitStage(Math.min(width, stage * 1.6));
      this.garageCamera.setViewOffset(width, height, 0, height * 0.5 - middle, width, height);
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
    // Dua kali ukuran kartu, supaya tetap tajam saat tampil besar di layar hasil.
    this.renderer.setSize(816, 464, false);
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
    // Pratinjau jurus yang terpotong bisa meninggalkan gear di tengah terjangan.
    this.showcase.position?.set(0, 0, 0);
    this.showcase.rotation.x = 0;
    this.showcase.rotation.y = yaw;
    this.previewDelay = 3;
    // Panggung berganti warna dan menyambut gear yang baru dipilih, bukan setelah pratinjau jurus.
    this.stageFx.tint(gears[id].color);
    this.stageAccent.color.set(gears[id].color);
    if (this.staged !== id) this.stageFx.enter();
    this.staged = id;
    this.garageCamera.position.set(0, 0.36 + 9.6 * Math.sin(elevation), 9.6 * Math.cos(elevation));
    this.garageCamera.lookAt(0, 0.36, 0);
  }

  openingMode(id, rivalId = null, onPass = null) {
    this.openingShow?.clear();
    this.openingShow = new OpeningShow(
      this.opening,
      this.models[id],
      gears[id].color,
      rivalId ? this.models[rivalId] : null,
      rivalId ? gears[rivalId].color : undefined,
    );
    this.onOpeningPass = onPass;
    this.shake = 0;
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

  duelMode(player, rival, command = false) {
    const scale = command ? ARENA_SCALE : 1;
    this.arena.scale.set(scale, 1, scale);
    this.spinTrails.forEach((trail, i) => trail.material.color.set(gears[i ? rival : player].color));
    if (this.player) this.battle.remove(this.player, this.rival);
    this.player = modelInstance(this.models[player]);
    this.rival = modelInstance(this.models[rival]);
    this.battle.add(this.player, this.rival);
    this.spinners = [...spinNodes(this.player), ...spinNodes(this.rival)];
    this.saws = [...sawNodes(this.player), ...sawNodes(this.rival)];
    this.weapons = [...weaponNodes(this.player), ...weaponNodes(this.rival)];
    this.ids = [player, rival];
    this.effects.setup(this.ids);
    this.launchThrow?.setup(player, rival, command);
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
    if (this.driveSparks) {
      for (const spark of this.driveSparks.items) spark.active = false;
      this.driveSparks.position.fill(0);
      this.driveSparks.lines.geometry.attributes.position.needsUpdate = true;
      this.driveSparks.lines.visible = false;
    }
    this.shake = 0;
    this.effects?.clear();
    this.arenaFx?.reset();
    this.launchThrow?.reset();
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
    this.arenaFx.hit({ x: x / this.arena.scale.x, z: z / this.arena.scale.z, strength: jurus ? 1 : strength });
    const heavy = Boolean(jurus) || strength >= 0.62;
    const count = (this.quality === 'low' ? 12 : 22) * (jurus ? 3 : heavy ? 2 : 1);
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(count * 6);
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    const material = new THREE.LineBasicMaterial({
      color: heavy ? 0xffe6a3 : 0xffbe68,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.position.set(x, 0.36, z);
    lines.frustumCulled = false;
    this.battle.add(lines);
    const velocities = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const speed = (heavy ? 5.9 : 3.6) + Math.random() * (heavy ? 12.2 : 6.6);
      return [Math.sin(angle) * speed, 1.2 + Math.random() * (heavy ? 4.4 : 3), Math.cos(angle) * speed];
    });
    // Cincin gelombang kejut ganda seperti benturan intro.
    const rings = heavy ? [
      new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.64, 40),
        new THREE.MeshBasicMaterial({ color: 0xfff2c2, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      ),
      new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.62, 40),
        new THREE.MeshBasicMaterial({ color: gears[this.ids[jurus === 'rival' ? 1 : 0]].color, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      ),
    ] : [];
    for (const ring of rings) {
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.24, z);
      this.battle.add(ring);
    }
    this.particles.push({ lines, rings, position, velocities, age: 0, life: heavy ? 0.52 : 0.38, heavy });
    this.shake = Math.max(this.shake, jurus ? 0.55 : strength * 0.24);
  }

  removeParticle({ lines, rings = [] }) {
    this.battle.remove(lines);
    lines.geometry.dispose();
    lines.material.dispose();
    for (const ring of rings) {
      this.battle.remove(ring);
      ring.geometry.dispose();
      ring.material.dispose();
    }
  }

  animateParticles(dt) {
    this.particles = this.particles.filter(item => {
      item.age += dt;
      const life = item.life ?? 0.38;
      if (item.age >= life) {
        this.removeParticle(item);
        return false;
      }
      const t = item.age;
      const fade = Math.max(0, 1 - t / life);
      item.velocities.forEach(([x, y, z], i) => {
        const tail = Math.max(0, t - (item.heavy ? 0.08 : 0.055));
        item.position.set([x * t, Math.max(0, y * t - 5.2 * t ** 2), z * t,
          x * tail, Math.max(0, y * tail - 5.2 * tail ** 2), z * tail], i * 6);
      });
      item.lines.geometry.attributes.position.needsUpdate = true;
      item.lines.material.opacity = fade;
      if (item.rings?.length) {
        item.rings[0].scale.setScalar(1 + t * 10);
        item.rings[0].material.opacity = fade * 0.92;
        item.rings[1].scale.setScalar(0.8 + t * 14);
        item.rings[1].material.opacity = fade * fade * 0.78;
      }
      return true;
    });
  }

  render(dt, view) {
    if (this.mode === 'opening') {
      if (this.openingShow) {
        const result = this.openingShow.update(dt, this.openingCamera.aspect);
        if (result.passed) {
          this.shake = 0.55;
          this.onOpeningPass?.();
        }
      }
      this.shake *= Math.exp(-dt * 10);
      this.openingCamera.position.set(
        (Math.random() - 0.5) * this.shake,
        OPENING.cameraY + (Math.random() - 0.5) * this.shake,
        OPENING.cameraZ,
      );
      this.openingCamera.lookAt(0, OPENING.cameraY, 0);
      this.renderer.render(this.opening, this.openingCamera);
      return;
    }
    if (this.mode === 'garage') {
      this.spin(dt * GARAGE_SPIN_RATE);
      // Lampu baru ada setelah load(), padahal garasi bisa tampil lebih dulu.
      if (this.previewLamp) this.previewLamp.intensity = 0;
      this.stageFx.pose(dt, this.reducedMotion, this.showcase);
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
    this.weld.visible = Boolean(view.inContact && view.contact && !this.reducedMotion && !view.cutin);
    if (this.weld.visible) {
      this.weld.position.set(view.contact.x, .51, view.contact.z);
      const flare = 1.7 + .48 * Math.sin(view.remaining * 44) + .25 * Math.cos(view.remaining * 83);
      this.weld.scale.set(flare * 2, flare, 1);
    }
    if (this.weld.visible && dt > 0) {
      const { x: centerX, z: centerZ } = view.contact;
      for (let i = 0; i < Math.ceil(dt * 330); i++) {
        const a = Math.random() * Math.PI * 2;
        const speed = 6 + Math.random() * 10;
        this.emitDriveSpark(centerX, 0.37, centerZ, Math.sin(a) * speed, 1 + Math.random() * 7, Math.cos(a) * speed, 0.12 + Math.random() * 0.15);
      }
    }
    this.lamps.forEach((light, index) => this.shine(light, this.summons[index]));
    const pairs = [[view.player, this.player, this.playerMark], [view.rival, this.rival, this.rivalMark]];
    this.frameDuel(dt, view);
    const camera = this.frameCutin(dt, view);
    for (const [index, [car, mesh, mark]] of pairs.entries()) {
      const pose = flingPose(car, this.reducedMotion);
      mesh.position.set(pose.x, pose.y + (car.lift ?? 0), pose.z);
      if (this.reducedMotion && view.command) pose.ry = car.heading;
      const trail = this.spinTrails[index];
      trail.visible = !this.reducedMotion && car.spinTrail > 0;
      if (trail.visible) {
        trail.position.copy(mesh.position);
        trail.rotation.y = car.yaw;
        trail.material.opacity = car.spinTrail;
      }
      const turnAngle = car.yaw - (mesh.userData.yaw ?? car.yaw);
      const yawDelta = Math.atan2(Math.sin(turnAngle), Math.cos(turnAngle));
      const lean = this.reducedMotion || car.fall ? 0 : leanFor(yawDelta, dt);
      mesh.userData.lean = (mesh.userData.lean ?? 0) + (lean - (mesh.userData.lean ?? 0)) * Math.min(1, dt * 10);
      const prevX = mesh.userData.px ?? car.x;
      const prevZ = mesh.userData.pz ?? car.z;
      mesh.userData.yaw = car.yaw;
      mesh.userData.px = car.x;
      mesh.userData.pz = car.z;
      mesh.rotation.set(pose.rx, pose.ry, pose.rz + mesh.userData.lean + (car.roll ?? 0), 'YXZ');
      this.rushing(view, index, car, mesh);
      // Percikan api saat gear melaju cepat, mendorong, berbelok tajam, atau berputar.
      if (!this.reducedMotion && dt > 0 && car.fall === 0 && !view.cutin && view.phase !== 'countdown') {
        const speed = Math.hypot(car.x - prevX, car.z - prevZ) / dt;
        const turn = Math.abs(yawDelta) / dt;
        const intensity = (speed > 2.2 ? 1 : 0) + (turn > 1.1 ? 1 : 0) + (car.boostTime > 0 ? 1 : 0) + (car.spinning ? 2 : 0);
        const burst = this.quality === 'low' ? Math.ceil(intensity * 0.5) : intensity;
        const sin = Math.sin(car.yaw);
        const cos = Math.cos(car.yaw);
        for (let s = 0; s < burst; s++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const back = car.spinning ? (Math.random() - 0.5) * 1.4 : -1.05;
          const lateral = side * 0.95;
          const sx = car.x + cos * lateral + sin * back;
          const sz = car.z - sin * lateral + cos * back;
          const outSpeed = (car.boostTime > 0 ? 4.2 : 2.6) + Math.random() * 3.1;
          const spread = (Math.random() - 0.5) * 3.2;
          const vx = -sin * outSpeed + cos * (side * (1.2 + Math.random() * 1.8) + spread);
          const vz = -cos * outSpeed - sin * (side * (1.2 + Math.random() * 1.8) + spread);
          const vy = 1.4 + Math.random() * (car.boostTime > 0 || car.spinning ? 2.8 : 1.9);
          this.emitDriveSpark(sx, 0.14, sz, vx, vy, vz, 0.2 + Math.random() * 0.14);
        }
      }
      // Lubang hitam atau gempa lawan mengangkat (dan memutar) gear ini.
      const { pull } = this.summons[1 - index];
      mesh.position.y += pull.lift * 2.2;
      mesh.rotation.y += pull.turn;
      mark.userData.swirl.visible = Boolean(car.spinning) && !this.reducedMotion;
      // Lingkar berputar lawan arah penunjuk supaya terbaca sebagai pusaran.
      mark.userData.swirl.rotation.y -= dt * 14;
      const casting = view.cutin?.side === (index ? 'rival' : 'player');
      this.effects.update(dt, index, car, { casting, hushed: Boolean(view.cutin) && !casting, camera, calm: this.reducedMotion,
        racing: view.phase === 'live' && !view.inContact });
      const aura = this.effects.auras[index];
      aura.emblem.visible = false;
      const defense = car.action === 'guard' && (view.command?.stage === 'rush' || car.hit > 0 || view.cutin);
      aura.dome.visible = Boolean(defense);
      if (defense) {
        aura.root.visible = true;
        aura.root.position.set(car.x, car.lift ?? 0, car.z);
        aura.flames.visible = aura.bolts.visible = false;
        for (const ring of aura.rings) ring.visible = false;
        aura.dome.scale.setScalar(0.85);
        aura.shell.rotation.y += dt * 2;
      } else if (casting) {
        for (const ring of aura.rings) ring.visible = true;
      }
      mark.position.set(car.x, 0.025, car.z);
      mark.rotation.y = car.yaw;
      mark.scale.setScalar(car.boostTime > 0 && !this.reducedMotion ? 1.06 : 1);
      mark.visible = car.fall === 0 && !view.cutin && !view.command;
    }
    this.launchThrow?.update(dt, view, this.player, this.rival, camera, this.reducedMotion, (x, z) => {
      this.impact({ x, z, strength: 0.48 });
    });
    this.spin(dt * (view.cutin ? 40 : 18));
    // Arena baru digelapkan saat roh keluar, supaya terjangan pembuka terlihat jelas.
    const dark = Boolean(view.cutin) && view.cutin.phase !== 'rush';
    this.arenaFx.pose(dt, { calm: this.reducedMotion, dim: dark ? 0.3 : 1 });
    this.animateParticles(dt);
    this.updateDriveSparks(dt);
    this.effects.animate(dt);
    this.shake *= Math.exp(-dt * 15);
    this.renderer.toneMappingExposure = dark ? 0.45 : view.cutin ? 0.95 : 1.25;
    if (view.command?.stage === 'choose') this.renderTracks(view);
    else this.renderer.render(this.battle, camera);
  }

  // Pemain di bawah, CPU di atas. Simulasi dan partikel diperbarui sekali untuk kedua kamera.
  renderTracks(view) {
    const { renderer, trackCamera: camera } = this;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const half = Math.floor(height / 2);
    if (!half || !width) return;
    camera.aspect = width / half;
    camera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    for (const side of ['player', 'rival']) {
      const car = view[side];
      const sign = side === 'player' ? 1 : -1;
      const y = sign === 1 ? 0 : half;
      const h = sign === 1 ? half : height - half;
      renderer.setScissor(0, y, width, h);
      renderer.setViewport(0, y, width, h);
      const angle = car.yaw - sign * (1.08 + (this.reducedMotion ? 0 : 0.15 * Math.sin(view.command.progress * Math.PI)));
      const pan = this.reducedMotion ? 0 : Math.sin(view.command.progress * Math.PI * 1.4);
      const distance = Math.max(7.7 + pan * 0.95, 9.4 / camera.aspect);
      camera.position.set(car.x + Math.sin(angle) * distance, 4.45, car.z + Math.cos(angle) * distance);
      const lead = 0.85 + pan * 1.55;
      camera.lookAt(car.x + Math.sin(car.yaw) * lead, 0.62 - sign * 0.32, car.z + Math.cos(car.yaw) * lead);
      renderer.render(this.battle, camera);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
  }

  frameCommand(view) {
    const { player, rival, command } = view;
    const camera = this.battleCamera;
    const dx = rival.x - player.x;
    const dz = rival.z - player.z;
    const gap = Math.hypot(dx, dz);
    const start = command.stage === 'launch';
    const rush = command.stage === 'rush';
    const tilt = start ? 0.82 : rush ? 0.66 - 0.36 * command.progress : 0.3;
    const recoil = command.stage === 'recover' ? Math.sin(Math.PI * Math.min(1, command.progress * 2.7)) : 0;
    const orbit = start ? 0.55 - command.progress * 0.6 : 0.22 * Math.sin(command.progress * Math.PI);
    const azimuth = (command.dodgeAngle == null ? Math.atan2(-dz, dx) : -command.dodgeAngle) + orbit;
    const fit = (gap * 0.5 + 2.65) * 1.12 / (camera.aspect * Math.tan(battleFov * Math.PI / 360));
    const close = command.stage === 'clash' ? 9.3 - command.progress : 9.3 + recoil * 2.6;
    const distance = start ? Math.max(54 - 10 * command.progress, fit * 1.5)
      : (fit + close + Math.hypot(fit - close, 2.5)) / 2;
    const shake = Math.sin(performance.now() / 19) * this.shake * 0.55;
    const x = (player.x + rival.x) * 0.5 + shake;
    const y = 0.58 + Math.max(player.lift, rival.lift) * 0.45;
    const z = (player.z + rival.z) * 0.5;
    camera.position.set(x + Math.sin(azimuth) * distance * Math.cos(tilt), y + Math.sin(tilt) * distance,
      z + Math.cos(azimuth) * distance * Math.cos(tilt));
    camera.lookAt(x, y, z);
  }

  frameDuel(dt, view) {
    if (view.command && !this.reducedMotion) return this.frameCommand(view);
    const wanted = battleFrame(view.player, view.rival, this.battleCamera.aspect, this.reducedMotion);
    if (view.command) wanted.distance *= ARENA_SCALE;
    else if (view.phase === 'countdown' && !this.reducedMotion) wanted.distance *= 1.24;
    this.follow ??= { ...wanted };
    const blend = 1 - Math.exp(-dt * 3);
    for (const key of ['x', 'z', 'distance']) this.follow[key] += (wanted[key] - this.follow[key]) * blend;
    const { x, z, distance } = this.follow;
    const shake = this.shake > 0.002 ? Math.sin(performance.now() / 20) * this.shake : 0;
    // Titik pandang sedikit ke depan arena supaya ring naik tanpa masuk ke bawah papan skor.
    this.battleCamera.position.set(x + shake, Math.sin(battlePitch) * distance, z + 0.6 + Math.cos(battlePitch) * distance);
    this.battleCamera.lookAt(x + shake, 0, z + 0.6);
  }

  // Gear pemanggil menerjang lawan sebelum rohnya keluar; lawan tersentak saat terkena.
  rushing(view, index, car, mesh) {
    const { cutin } = view;
    if (!cutin || cutin.phase !== 'rush' || this.reducedMotion || car.fall) return;
    const other = view[index ? 'player' : 'rival'];
    const gap = Math.hypot(other.x - car.x, other.z - car.z) || 1;
    const ux = (other.x - car.x) / gap;
    const uz = (other.z - car.z) / gap;
    const progress = cutin.time / SUMMON.rush;
    if (!cutin.casters.includes(index ? 'rival' : 'player')) {
      const jolt = joltPose(progress);
      mesh.position.x -= ux * jolt.along;
      mesh.position.z -= uz * jolt.along;
      mesh.position.y += jolt.lift;
      return;
    }
    const reach = Math.max(0, gap - gears[this.ids[0]].front - gears[this.ids[1]].front);
    const pose = rushPose(progress, reach / cutin.casters.length);
    mesh.position.x += ux * pose.along;
    mesh.position.z += uz * pose.along;
    mesh.position.y += pose.lift;
    const turn = Math.atan2(ux, uz) - car.yaw;
    mesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * pose.aim;
    mesh.rotation.x += pose.pitch;
    // Percikan dari roda belakang selama ancang-ancang dan terjangan.
    if (progress > RUSH.contact) return;
    for (const side of [-1, 1]) {
      this.emitDriveSpark(mesh.position.x - ux * 1.1 - uz * side * 0.9, 0.14, mesh.position.z - uz * 1.1 + ux * side * 0.9,
        -ux * (3 + Math.random() * 3), 1.4 + Math.random() * 2, -uz * (3 + Math.random() * 3), 0.24);
    }
  }

  // Memunculkan roh saat jurus dipanggil dan menjalankannya sampai memudar.
  act(dt, view) {
    const { cutin } = view;
    // Roh baru muncul setelah terjangan pembuka, jadi waktunya dihitung dari sana.
    const since = cutin ? cutin.time - SUMMON.rush : -1;
    // Daftar pemanggil yang baru berarti jurus baru, walau roh sebelumnya masih memudar.
    if (since >= 0 && this.acting?.casters !== cutin.casters) {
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
    this.acting.time = cutin && this.acting.casters === cutin.casters
      ? since : Math.max(this.acting.time, SUMMON.rise + SUMMON.strike) + dt;
    let alive = false;
    for (const summon of this.summons) alive = summon.pose(this.acting.time, this.reducedMotion) || alive;
    if (!alive) this.acting = null;
  }

  // Lampu mengikuti cahaya roh; padam kalau rohnya sudah hilang.
  shine(light, summon) {
    const glow = summon.fx?.glow;
    light.intensity = glow && !this.reducedMotion ? glow.intensity : 0;
    if (!glow) return;
    light.color.copy(glow.color);
    light.position.copy(glow.position);
  }

  // Kamera sinematik: menengadah ke roh saat muncul, lalu mundur ke samping melihat serangannya.
  frameCutin(dt, view) {
    const { cutin } = view;
    if (!cutin || this.reducedMotion) return this.battleCamera;
    const car = view[cutin.side];
    const other = view[cutin.side === 'player' ? 'rival' : 'player'];
    const gap = Math.hypot(other.x - car.x, other.z - car.z);
    const fx = gap ? (other.x - car.x) / gap : 1;
    const fz = gap ? (other.z - car.z) / gap : 0;
    // Ambil sisi yang menghadap ke tengah agar pagar depan tidak menutupi gear.
    const offset = fx * car.z - fz * car.x;
    const turn = Math.abs(offset) < 0.01 ? (fx >= 0 ? 1 : -1) : -Math.sign(offset);
    const sx = -fz * turn;
    const sz = fx * turn;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const aspect = width / height || 1;
    // Pemilik gear berdiri di kolom kiri; aksinya dibingkai di ruang yang tersisa.
    const cast = castWidth(width, height);
    const fit = Math.max(1, 1.6 / ((width - cast) / height || 1));
    const aside = amount => this.cutCamera.setViewOffset(width, height, -cast / 2 * amount, 0, width, height);

    this.cutCamera.aspect = aspect;
    if (cutin.phase === 'rush') {
      aside(1);
      // Dari samping supaya kedua gear terlihat.
      const middle = new THREE.Vector3((car.x + other.x) / 2, 0, (car.z + other.z) / 2);
      const distance = (9 + gap * 0.9) * fit;
      const shake = this.shake > 0.002 ? Math.sin(performance.now() / 20) * this.shake : 0;
      this.cutCamera.position.set(middle.x + sx * distance + shake, 4.6 + gap * 0.2, middle.z + sz * distance);
      keepInsideHangar(this.cutCamera.position, middle, this.arena.scale.x, car, other);
      this.cutCamera.lookAt(middle);
      return this.cutCamera;
    }

    const since = cutin.time - SUMMON.rush;
    const drift = Math.min(1, since / SUMMON.rise);
    const close = new THREE.Vector3(
      car.x + (fx * (7.5 - drift) + sx * (9.5 + drift)) * fit, 3.5 + drift * 0.8,
      car.z + (fz * (7.5 - drift) + sz * (9.5 + drift)) * fit);
    const closeAim = new THREE.Vector3(car.x - fx * 0.8, 3.5, car.z - fz * 0.8);
    const wide = new THREE.Vector3(
      (car.x + other.x) / 2 + sx * (13 + gap * 0.7) * fit, 7 + gap * 0.15,
      (car.z + other.z) / 2 + sz * (13 + gap * 0.7) * fit);
    const wideAim = new THREE.Vector3((car.x + other.x) / 2, 2.2, (car.z + other.z) / 2);
    const t = Math.min(1, Math.max(0, (since - SUMMON.rise) / 0.35));
    const blend = t * t * (3 - 2 * t);
    // Saat roh menyerang, pemilik gear sudah menghilang: aksi kembali ke tengah layar.
    aside(1 - blend);

    // Kedua ujung lintasan berada di dalam oval sehingga transisinya juga aman.
    keepInsideHangar(close, closeAim, this.arena.scale.x, car, other);
    keepInsideHangar(wide, wideAim, this.arena.scale.x, car, other);
    this.cutCamera.position.lerpVectors(close, wide, blend);
    this.cutCamera.lookAt(closeAim.lerp(wideAim, blend));
    return this.cutCamera;
  }

  renderPreview(dt) {
    this.previewTime += dt;
    // Layar tegak sudah memakai FOV horizontal tetap. Menjauhkan kamera lagi
    // akan mendorong model melewati batas jarak pandang.
    const { aspect } = this.garageCamera;
    const fit = aspect < 1 ? 1.23 : Math.max(1.15, 1.5 / aspect);
    // Sama seperti di duel: gear menerjang dulu (ke arah sasaran di sumbu x), baru rohnya keluar.
    const rush = rushPose(this.previewTime / SUMMON.rush, 2.4);
    const still = this.reducedMotion;
    this.showcase.position.set(still ? 0 : rush.along, still ? 0 : rush.lift, 0);
    this.showcase.rotation.x = still ? 0 : rush.pitch;
    if (this.preview.group) this.preview.group.visible = this.previewTime >= SUMMON.rush;
    if (!this.preview.pose(Math.max(0, this.previewTime - SUMMON.rush), this.reducedMotion)) {
      this.select(this.shown);
    } else {
      this.garageCamera.position.set(9 * fit, 7, 23 * fit);
      // Titik pandang di tengah antara pemanggil dan sasaran, supaya tidak tertutup panel samping.
      this.garageCamera.lookAt(2.4, 3.6, 0);
    }
    this.shine(this.previewLamp, this.preview);
    this.renderer.render(this.garage, this.garageCamera);
  }
}
