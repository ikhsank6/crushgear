// Roh penjaga yang muncul saat jurus.
// Semua gerak dihitung dari waktu sejak dipanggil, jadi ikut berhenti saat duel dijeda.
import * as THREE from 'three';
import { SUMMON } from './jurus.js';
import { blackDragonPath, makeBlackDragon, makeVoidImpact, poseBlackDragon } from './blackdragon.js';
import { jagged, zigzag } from './bolt.js';
import { makeBull, poseBull } from './bull.js';
import { makeFx } from './spirit-fx.js';
import { model } from './spirit-models.js';
import { makeMammoth, makeQuake, poseMammoth } from './mammoth.js';
import { makeMantis, makeSawSlash, poseMantis } from './mantis.js';
import { makeScorpion, makeVenom, poseScorpion } from './scorpion.js';
import { makeStorm, poseStorm } from './storm.js';
import { makeIceFangs, makeTiger, poseTiger } from './tiger.js';
import { makeWolf, makeWolfStorm, poseWolf } from './wolf.js';

export const SPIRIT_FADE = 0.6;
const up = new THREE.Vector3(0, 1, 0);
const clamp = value => Math.max(0, Math.min(1, value));
const easeOut = t => 1 - (1 - t) ** 3;
const easeIn = t => t ** 3;

// Bahan "roh": dua tingkat bayangan seperti anime, tepinya menyala.
function spirit(color, fade, rim = 0xffffff) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, rim: { value: new THREE.Color(rim) }, fade },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 position_ = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = -position_.xyz;
        gl_Position = projectionMatrix * position_;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform vec3 rim;
      uniform float fade;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float light = smoothstep(0.12, 0.2, dot(normal, normalize(vec3(0.35, 0.7, 0.6))));
        float edge = smoothstep(0.62, 0.8, 1.0 - abs(dot(normal, normalize(vView))));
        gl_FragColor = vec4(mix(color * (0.38 + 0.67 * light), rim, edge * 0.55), fade);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
  });
}

// Bahan untuk mesh Blender: logam dan kulit yang memantulkan cahaya arena, tepinya menyala warna
// roh. Warna titik membawa bayangan lipatan yang dipanggang di Blender.
function surface(color, { metalness = 0.3, roughness = 0.45, rim = color, strength = 0.7, glow = 0.1 } = {}) {
  const material = new THREE.MeshStandardMaterial({
    color, metalness, roughness, vertexColors: true, transparent: true, side: THREE.DoubleSide,
    emissive: color, emissiveIntensity: glow,
  });
  // Cut-in menggelapkan arena lewat exposure; roh tidak ikut digelapkan.
  material.toneMapped = false;
  const uniforms = { rimColor: { value: new THREE.Color(rim) }, rimStrength: { value: strength } };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = 'uniform vec3 rimColor;\nuniform float rimStrength;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += rimColor * rimStrength * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);`);
  };
  material.customProgramCacheKey = () => 'spirit-surface';
  return material;
}

function skins(base, hot, glow) {
  const white = new THREE.Color(0xffffff);
  const bright = base.clone().lerp(white, 0.45);
  return {
    body: surface(base.clone().multiplyScalar(0.55), { metalness: 0.5, roughness: 0.48, rim: bright }),
    dark: surface(base.clone().multiplyScalar(0.09), { metalness: 0.55, roughness: 0.5, rim: base, strength: 0.6 }),
    gold: surface(new THREE.Color(0xd99a1e), { metalness: 0.85, roughness: 0.26, rim: 0xffe9a8, strength: 0.45, glow: 0.14 }),
    red: surface(new THREE.Color(0xb3121f), { metalness: 0.3, roughness: 0.38, rim: 0xff9a5c }),
    white: surface(new THREE.Color(0xc9d0e4), { metalness: 0.35, roughness: 0.32, rim: bright, strength: 0.5 }),
    stone: surface(new THREE.Color(0x6d7288), { metalness: 0.1, roughness: 0.85, strength: 0.3 }),
    leaf: surface(new THREE.Color(0x9bdc2a), { metalness: 0.2, roughness: 0.4, rim: 0xfff7a0, glow: 0.3 }),
    hot,
    glow,
  };
}

// Garis tepi tinta: salinan sisi belakang yang sedikit lebih besar. Hanya untuk bentuk dasar yang
// berpusat di titik asalnya.
const outlined = new Set(['BoxGeometry', 'ConeGeometry', 'CylinderGeometry', 'IcosahedronGeometry', 'OctahedronGeometry']);

function energy(color, opacity) {
  const material = new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  material.userData.opacity = opacity;
  return material;
}

function part(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.frustumCulled = false;
  parent.add(mesh);
  if (material.userData.ink && outlined.has(geometry.type)) {
    const line = new THREE.Mesh(geometry, material.userData.ink);
    line.scale.setScalar(1.09);
    line.frustumCulled = false;
    mesh.add(line);
  }
  return mesh;
}

const cone = (radius, height, sides = 6) => new THREE.ConeGeometry(radius, height, sides);
const tube = (points, radius, segments = 24) => new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point))), segments, radius, 6);

function palette(color, fade) {
  const base = new THREE.Color(color);
  const ink = spirit(0x070a22, fade, 0x070a22);
  ink.side = THREE.BackSide;
  const solid = (...args) => {
    const material = spirit(...args);
    material.userData.ink = ink;
    return material;
  };
  const colors = {
    body: solid(base, fade),
    dark: solid(base.clone().multiplyScalar(0.22), fade, base),
    gold: solid(0xffb300, fade),
    red: solid(0xd81e2c, fade, 0xffc233),
    white: solid(0xdfe6ff, fade),
    hot: energy(0xffffff, 1),
    glow: energy(base, 0.5),
    ink,
  };
  colors.skin = skins(base, colors.hot, colors.glow);
  return colors;
}

// Lingkaran pemanggilan di lantai.
function makeCircle(colors) {
  const group = new THREE.Group();
  const flat = [-Math.PI / 2, 0, 0];
  part(group, new THREE.RingGeometry(3.3, 3.6, 64), colors.glow, [0, 0, 0], flat);
  part(group, new THREE.RingGeometry(2.3, 2.4, 64), colors.glow, [0, 0, 0], flat);
  for (const turn of [0, Math.PI / 3]) {
    part(group, new THREE.RingGeometry(2.55, 2.75, 3, 1), colors.glow, [0, 0, 0], [-Math.PI / 2, 0, turn]);
  }
  return group;
}

function makeDragon(colors) {
  const head = new THREE.Group();
  model(head, 'dragon_head', colors.skin);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.35, 0.3);
  model(jaw, 'dragon_jaw', colors.skin);
  head.add(jaw);
  head.scale.setScalar(1.3);

  const segments = Array.from({ length: 34 }, (_, index) => {
    const radius = 0.68 * (1 - index / 37) + 0.08;
    const segment = new THREE.Group();
    model(segment, 'dragon_segment', colors.skin).scale.setScalar(radius);
    if (index % 7 === 3) model(segment, 'dragon_fin', colors.skin).scale.setScalar(radius);
    return segment;
  });
  return { head, jaw, segments };
}

// Pedang panjang serupa bilah hidung Skyfang: perak, bergaris emas, dan ujungnya diberi nama
// supaya arah tebasan bisa diperiksa.
function makeSword(colors) {
  const sword = new THREE.Group();
  sword.name = 'sword';
  model(sword, 'knight_sword', colors.skin);
  const tip = new THREE.Object3D();
  tip.name = 'sword-tip';
  tip.position.z = 4.95;
  sword.add(tip);
  return sword;
}

// Perisai layang-layang, merah berbingkai putih seperti pelindung pipi Skyfang.
function makeShield(colors) {
  const shield = new THREE.Group();
  shield.name = 'shield';
  model(shield, 'knight_shield', colors.skin);
  return shield;
}

function makeKnight(colors, twinBlades) {
  if (twinBlades) {
    const { body, dark, gold } = colors.skin;
    for (const [material, tint] of [[body, 0x222231], [dark, 0x090914], [gold, 0xb01b2d]]) {
      material.color.setHex(tint);
      material.emissive.copy(material.color);
    }
  }
  const root = new THREE.Group();
  model(root, 'knight_body', colors.skin);
  const helmet = new THREE.Group();
  helmet.position.set(0, 5.15, 0.05);
  model(helmet, 'knight_helmet', colors.skin);
  root.add(helmet);

  const capeGeometry = new THREE.PlaneGeometry(3.8, 4.4, 8, 10);
  const capeRest = capeGeometry.attributes.position.array.slice();
  part(root, capeGeometry, colors.dark, [0, 2.5, -1.05], [0.16, 0, 0]);

  const arms = [['knight_arm_left', -1], ['knight_arm_right', 1]].map(([name, side]) => {
    const arm = new THREE.Group();
    arm.position.set(side * 1.75, 4, 0.1);
    model(arm, name, colors.skin);
    root.add(arm);
    return arm;
  });

  const sword = makeSword(colors);
  sword.position.set(0, -2.7, 0);
  arms[1].add(sword);
  const offhand = twinBlades ? makeSword(colors) : makeShield(colors);
  if (twinBlades) offhand.position.copy(sword.position);
  else offhand.position.set(-0.55, -2.7, 0.55);
  arms[0].add(offhand);
  return { root, arms, sword, offhand, capeGeometry, capeRest };
}

// Warna roh Phoenix diambil langsung dari material gear phoenix 3D di blender/build_assets.py.
function phoenixPalette(colors) {
  const skin = colors.skin;
  if (!skin.phoenixCobalt) {
    const cobalt = surface(new THREE.Color(0x092da9), { metalness: 0.44, roughness: 0.245, rim: 0x2653ce, strength: 0.9, glow: 0.38 });
    cobalt.emissive.setHex(0x2653ce);
    const blueFacet = surface(new THREE.Color(0x2653ce), { metalness: 0.48, roughness: 0.23, rim: 0xeef2fb, strength: 0.65, glow: 0.26 });
    const silver = surface(new THREE.Color(0xadb4c1), { metalness: 0.7, roughness: 0.29, rim: 0xeef2fb, strength: 0.65, glow: 0.16 });
    const gold = surface(new THREE.Color(0xe7b732), { metalness: 0.69, roughness: 0.25, rim: 0xffc024, strength: 0.55, glow: 0.2 });
    const ruby = surface(new THREE.Color(0xb00e28), { metalness: 0.37, roughness: 0.22, rim: 0xec2336, strength: 0.65, glow: 0.2 });
    // Simpan material di `skin` dan `colors` agar ikut memudar di pose() dan dibuang di clear().
    Object.assign(skin, {
      phoenixCobalt: cobalt,
      phoenixBlueFacet: blueFacet,
      phoenixSilver: silver,
      phoenixGold: gold,
      phoenixRuby: ruby,
    });
    colors.phoenixEye = energy(0xec2336, 1);
    colors.phoenixFlame = energy(0xf35a15, 0.75);
    colors.phoenixAmber = energy(0xffc024, 0.95);
    colors.phoenixBlueRing = energy(0x2653ce, 0.85);
  }
  return {
    body: { body: skin.phoenixSilver, gold: skin.phoenixGold, red: skin.phoenixRuby, hot: colors.phoenixEye },
    wing: { body: skin.phoenixCobalt, gold: skin.phoenixGold, red: skin.phoenixBlueFacet, hot: colors.phoenixFlame },
    plume: { body: skin.phoenixCobalt, gold: skin.phoenixGold },
    tip: { gold: skin.phoenixGold, red: skin.phoenixRuby, hot: colors.phoenixAmber },
  };
}

function makePhoenix(colors) {
  const palette = phoenixPalette(colors);
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  model(root, 'phoenix_body', palette.body);

  // Sayap dimodel untuk sisi kanan; sisi kiri adalah cerminannya.
  const wings = [-1, 1].map(side => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.55, 0.45, 0.25);
    model(shoulder, 'phoenix_wing_inner', palette.wing).scale.x = side;
    const elbow = new THREE.Group();
    elbow.position.set(side * 2.5, 0.7, 0);
    model(elbow, 'phoenix_wing_outer', palette.wing).scale.x = side;
    shoulder.add(elbow);
    root.add(shoulder);
    return { shoulder, elbow, side };
  });

  // Lima ekor panjang; tiap ruas diberi gelombang sendiri.
  const tails = [-2, -1, 0, 1, 2].map(spread => {
    const links = Array.from({ length: spread % 2 ? 6 : 8 }, (_, index) => {
      const link = model(root, 'phoenix_plume', palette.plume);
      link.scale.setScalar(1 - index * 0.06);
      return link;
    });
    links.push(model(root, 'phoenix_plume_tip', palette.tip));
    return { spread, links };
  });

  // Lidah api di belakang badan mengikuti Tail flame & Yellow enamel gear Phoenix.
  const flames = Array.from({ length: 9 }, (_, index) => part(root, cone(0.28, 1.6, 5),
    index % 2 ? colors.phoenixFlame : colors.phoenixAmber,
    [Math.sin(index * 2.4) * 0.9, Math.cos(index * 1.7) * 0.6, -1.2 - index * 0.45], [-Math.PI / 2, 0, 0]));
  return { root, wings, tails, flames };
}

// Serangan di posisi lawan: tebasan bulan sabit, pecahan batu, ledakan api, gempa, badai, atau pilar
// petir.
function makeImpact(kind, colors, fade) {
  if (kind === 'tiger') return makeIceFangs(colors, kit);
  if (kind === 'mammoth') return makeQuake(colors, kit);
  if (kind === 'scorpion') return makeVenom(colors, kit);
  if (kind === 'wolf') return makeWolfStorm(colors, kit);
  if (kind === 'mantis') return makeSawSlash(colors, { ...kit, fade });
  if (kind === 'blackdragon') return makeVoidImpact(colors, kit);
  const group = new THREE.Group();
  if (kind === 'sword' || kind === 'eclipse') {
    // Bulan sabit tegak searah tebasan, lalu gelombang angin di lantai.
    const slash = new THREE.Group();
    slash.name = 'slash';
    for (const tilt of kind === 'eclipse' ? [-0.78, 0.78] : [0]) {
      const arc = new THREE.Group();
      arc.rotation.z = tilt;
      arc.position.set(0, 1.6, -0.6);
      slash.add(arc);
      for (const [radius, width, material] of [[3.6, 0.34, colors.glow], [3.6, 0.12, colors.hot], [2.7, 0.1, colors.glow]]) {
        part(arc, new THREE.TorusGeometry(radius, width, 6, 48, Math.PI * 1.05), material,
          [0, 0, 0], [0, -Math.PI / 2, -0.35]);
      }
    }
    group.add(slash);
    for (const radius of [1.8, 2.8, 3.8]) {
      part(group, new THREE.TorusGeometry(radius, 0.09, 6, 48), radius > 3 ? colors.glow : colors.hot,
        [0, 0.25, 0], [Math.PI / 2, 0, 0]);
    }
  } else if (kind === 'dragon') {
    for (let i = 0; i < 14; i++) {
      const angle = i / 14 * Math.PI * 2;
      const height = 1.4 + (i % 3) * 0.8;
      part(group, cone(0.45, height, 4), i % 3 ? colors.dark : colors.gold,
        [Math.cos(angle) * 2.2, height / 2, Math.sin(angle) * 2.2], [Math.sin(angle) * 0.45, 0, -Math.cos(angle) * 0.45]);
    }
  } else if (kind === 'phoenix') {
    phoenixPalette(colors);
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * Math.PI * 2;
      const height = 2 + (i % 4) * 0.7;
      const reach = i % 2 ? 2.4 : 1.4;
      part(group, cone(0.55, height, 5), i % 2 ? colors.phoenixFlame : colors.phoenixAmber,
        [Math.cos(angle) * reach, height / 2, Math.sin(angle) * reach], [Math.sin(angle) * 0.3, 0, -Math.cos(angle) * 0.3]);
    }
    part(group, new THREE.TorusGeometry(2.9, 0.13, 6, 48), colors.phoenixBlueRing, [0, 0.2, 0], [Math.PI / 2, 0, 0]);
    part(group, new THREE.TorusGeometry(3.7, 0.13, 6, 48), colors.phoenixAmber, [0, 0.2, 0], [Math.PI / 2, 0, 0]);
  } else {
    const bolt = (offset, radius) => zigzag([0, 0, 0], [0, 14.4, 0], offset, radius, 10);
    part(group, jagged(bolt(0, 0.7), 0.11), colors.hot);
    part(group, jagged(bolt(2, 1.1), 0.05), colors.hot);
    part(group, jagged(bolt(0, 0.7), 0.3), colors.glow);
  }
  return group;
}

const kit = { part, cone, tube, energy, spirit, model, surface };
const colors = spirits => spirits.colors.skin;

export class Spirits {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    // Sedotan lubang hitam pada gear lawan; dipakai renderer.
    this.pull = { lift: 0, turn: 0 };
  }

  summon(kind, color, caster, victim) {
    this.clear();
    this.kind = kind;
    this.fade = { value: 1 };
    this.group = new THREE.Group();
    const colors = palette(color, this.fade);
    this.colors = colors;
    const from = new THREE.Vector3(caster.x, 0, caster.z);
    const to = new THREE.Vector3(victim.x, 0, victim.z);
    const forward = to.clone().sub(from).normalize();
    if (!forward.lengthSq()) forward.set(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(up, forward);
    Object.assign(this, { from, to, forward });

    this.circle = makeCircle(colors);
    this.circle.position.copy(from).setY(0.06);
    this.impact = makeImpact(kind, colors, this.fade);
    this.impact.position.copy(to);
    this.group.add(this.circle, this.impact);
    this.fx = makeFx(color, from, to);
    this.group.add(this.fx.group);

    if (kind === 'dragon') {
      this.dragon = makeDragon(colors);
      const at = (along, across, height) => from.clone().addScaledVector(forward, along).addScaledVector(side, across).setY(height);
      // Naga melilit naik dari lingkaran pemanggilan, lalu menukik ke lawan.
      this.path = new THREE.CatmullRomCurve3([
        at(-1, 0, -7), at(0.5, 3.2, 0.4), at(-3.4, 0.5, 2.2), at(-0.5, -3.4, 3.6), at(1.6, 0.6, 4.8),
        at(-2.2, 1.2, 6.6), to.clone().addScaledVector(forward, -1.2).setY(1.4),
        to.clone().addScaledVector(forward, 6).setY(3),
      ]);
      this.path.arcLengthDivisions = 400;
      const lengths = this.path.getLengths(400);
      this.marks = { length: lengths[400], rise: lengths[Math.round(400 * 5 / 7)], hit: lengths[Math.round(400 * 6 / 7)] };
      this.group.add(this.dragon.head, ...this.dragon.segments);
    } else if (kind === 'phoenix') {
      this.bird = makePhoenix(colors);
      this.group.add(this.bird.root);
    } else if (kind === 'tiger') {
      this.tiger = makeTiger(colors);
      this.group.add(this.tiger.root);
    } else if (kind === 'mammoth') {
      this.mammoth = makeMammoth(colors);
      this.group.add(this.mammoth.root);
    } else if (kind === 'scorpion') {
      this.scorpion = makeScorpion(colors);
      this.group.add(this.scorpion.root);
    } else if (kind === 'wolf') {
      this.wolf = makeWolf(colors, kit);
      this.group.add(this.wolf.root);
    } else if (kind === 'mantis') {
      this.mantis = makeMantis(colors, { ...kit, fade: this.fade });
      this.group.add(this.mantis.root, ...this.mantis.saws);
    } else if (kind === 'blackdragon') {
      this.blackDragon = makeBlackDragon(colors, kit);
      this.marks = blackDragonPath(from, to, forward, side);
      this.group.add(...this.blackDragon.objects);
    } else if (kind === 'thunder') {
      this.bull = makeBull(colors, kit);
      this.group.add(this.bull.root);
    } else {
      this.knight = makeKnight(colors, kind === 'eclipse');
      this.knight.root.rotation.y = Math.atan2(forward.x, forward.z);
      this.group.add(this.knight.root);
      const slash = this.impact.getObjectByName('slash');
      if (slash) slash.rotation.y = this.knight.root.rotation.y;
    }
    if (kind === 'thunder') {
      this.storm = makeStorm(colors, { ...kit, fade: this.fade });
      this.storm.position.copy(to);
      this.group.add(this.storm);
    }
    this.scene.add(this.group);
  }

  // `time` dalam detik sejak dipanggil. Mengembalikan false setelah roh selesai memudar.
  pose(time, calm = false) {
    if (!this.group) return false;
    const total = SUMMON.rise + SUMMON.strike;
    if (time > total + SPIRIT_FADE) {
      this.clear();
      return false;
    }
    const rise = calm ? 1 : easeOut(clamp(time / (SUMMON.rise * 0.8)));
    const attack = easeIn(clamp((time - SUMMON.rise - SUMMON.strike * 0.3) / (SUMMON.strike * 0.7)));
    const after = clamp((time - total) / SPIRIT_FADE);
    const clock = calm ? 0 : time;
    this.fade.value = (1 - after) * clamp(time * 4 + (calm ? 1 : 0));
    for (const material of [this.colors.glow, this.colors.hot, this.colors.phoenixEye,
      this.colors.phoenixFlame, this.colors.phoenixAmber, this.colors.phoenixBlueRing]) {
      if (material) material.opacity = material.userData.opacity * this.fade.value;
    }

    this.circle.rotation.y = clock * 1.4;
    this.circle.scale.setScalar(calm ? 1 : 0.3 + 0.7 * easeOut(clamp(time * 2.4)));
    this.circle.visible = time < total;

    const struck = time > total - 0.22;
    this.impact.visible = struck;
    const swell = calm ? 1 : 0.6 + 0.4 * easeOut(clamp((time - total + 0.22) / 0.4)) + after * 0.5;
    this.impact.scale.set(swell, this.kind === 'thunder' ? 1 : swell, swell);

    if (this.dragon) this.poseDragon(clock, calm, rise, attack, after);
    else if (this.bird) this.posePhoenix(clock, rise, attack, after);
    else if (this.tiger) poseTiger(this, clock, rise, attack, after);
    else if (this.mammoth) poseMammoth(this, time, calm, rise, attack, after);
    else if (this.scorpion) poseScorpion(this, time, calm, rise, attack, after);
    else if (this.wolf) poseWolf(this, clock, rise, attack, after);
    else if (this.mantis) poseMantis(this, time, calm, rise, attack, after);
    else if (this.blackDragon) poseBlackDragon(this, time, calm, rise, after);
    else if (this.bull) poseBull(this, clock, rise, attack, after);
    else this.poseKnight(clock, rise, attack, after);
    if (this.storm) poseStorm(this.storm, time, calm, after);
    for (const material of Object.values(colors(this))) if (material.isMeshStandardMaterial) material.opacity = this.fade.value;
    this.fx.pose(time, calm, this.fade.value);
    return true;
  }

  poseDragon(time, calm, rise, attack, after) {
    const { length, rise: apex, hit } = this.marks;
    let reach = apex * rise;
    if (time >= SUMMON.rise) reach = apex + (hit - apex) * attack;
    if (calm) reach = time < SUMMON.rise ? apex : hit;
    reach += (length - hit) * after + (time < SUMMON.rise ? Math.sin(time * 5) * 0.15 : 0);
    const point = new THREE.Vector3();
    const place = (object, distance) => {
      object.visible = distance > 0;
      if (!object.visible) return;
      const u = Math.min(1, distance / length);
      this.path.getPointAt(u, object.position);
      this.path.getTangentAt(u, point);
      object.lookAt(point.add(object.position));
    };
    place(this.dragon.head, reach);
    this.dragon.segments.forEach((segment, index) => {
      place(segment, reach - 1.15 - index * 0.5);
      segment.position.y += Math.sin(time * 8 - index * 0.55) * 0.14;
    });
    // Sebelum menukik kepala menoleh ke lawan dan mengaum.
    if (time < SUMMON.rise && rise > 0.85) this.dragon.head.lookAt(this.to.x, 3, this.to.z);
    this.dragon.jaw.rotation.x = 0.12 + 0.55 * clamp((time - SUMMON.rise * 0.6) * 3);
  }

  poseKnight(time, rise, attack, after) {
    const { root, arms, sword, offhand, capeGeometry, capeRest } = this.knight;
    const gap = this.from.distanceTo(this.to);
    const lunge = attack * Math.max(0, gap - 3.2);
    const back = -2.4 * (1 - attack);
    root.position.copy(this.from).addScaledVector(this.forward, back + lunge);
    root.position.y = -7 * (1 - rise) + (time < SUMMON.rise ? Math.sin(time * 4) * 0.12 : 0.1) + after * 1.5;
    root.scale.setScalar(0.7 + 0.3 * rise + after * 0.15);

    const windup = easeOut(clamp((time - SUMMON.rise * 0.6) / 0.5));
    const [left, right] = arms;
    if (this.kind === 'eclipse') {
      // Kedua ujung pedang menyilang di depan lawan pada ketinggian berbeda.
      for (const side of [-1, 1]) {
        const arm = side < 0 ? left : right;
        const blade = side < 0 ? offhand : sword;
        arm.rotation.set(-2.3 * windup + 1.32 * attack, 0, side * (0.46 - 0.38 * attack));
        blade.rotation.set(0.42 + (0.55 + side * 0.46) * attack, side * (0.21 - 0.99 * attack), 0);
      }
    } else {
      // Perisai tetap tegak di depan badan saat pedang diangkat dan ditebaskan.
      left.rotation.set(-1.15 * windup + 0.35 * attack, 0, -0.12);
      offhand.rotation.x = -left.rotation.x;
      right.rotation.set(-2.6 * windup + 2 * attack, 0, 0.22);
      sword.rotation.x = -1.2 + 1.5 * windup + 0.7 * attack;
    }

    const position = capeGeometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const hang = clamp((2.2 - capeRest[i * 3 + 1]) / 4.4);
      position.setZ(i, capeRest[i * 3 + 2] + Math.sin(time * 6 + capeRest[i * 3] * 1.6 + hang * 4) * 0.4 * hang - attack * 0.8 * hang);
    }
    position.needsUpdate = true;
  }

  posePhoenix(time, rise, attack, after) {
    const { root, wings, tails, flames } = this.bird;
    const { from, to, forward } = this;
    const hover = from.clone().addScaledVector(forward, -1);
    hover.y = -5 + 9.2 * rise + Math.sin(time * 3.2) * 0.25;
    // Menukik lewat lengkungan tinggi, lalu menembus lawan dan naik lagi.
    const crest = from.clone().lerp(to, 0.35).setY(8.5);
    const land = to.clone().setY(1.8);
    root.position.copy(hover).multiplyScalar((1 - attack) ** 2)
      .addScaledVector(crest, 2 * (1 - attack) * attack)
      .addScaledVector(land, attack ** 2)
      .addScaledVector(forward, after * 7);
    root.position.y += after * 5;
    root.scale.setScalar(0.55 + 0.3 * rise + after * 0.2);
    // Saat melayang ia agak menghadap penonton supaya sayapnya terbentang.
    root.rotation.y = Math.atan2(forward.x, forward.z) * (0.35 + 0.65 * attack);
    root.rotation.x = 0.55 * attack * (1 - after) - 0.4 * after;

    const beat = Math.sin(time * 7) * (1 - attack * 0.8);
    const open = easeOut(clamp((time - SUMMON.rise * 0.35) / 0.5));
    for (const { shoulder, elbow, side } of wings) {
      shoulder.rotation.set(0, side * (1.15 * (1 - open) + 1.05 * attack), side * (beat * 0.32 + 0.12));
      elbow.rotation.z = side * (Math.sin(time * 7 - 0.9) * 0.28 * (1 - attack) - 0.4 * (1 - open));
    }
    for (const { spread, links } of tails) {
      links.forEach((link, index) => {
        link.position.set(
          spread * (0.25 + index * 0.24 * (1 - attack * 0.6)),
          Math.sin(time * 6 - index * 0.7 + spread) * 0.07 * index - index * index * 0.04 * (1 - attack),
          -1.6 - index * 0.85);
      });
    }
    flames.forEach((flame, index) => {
      flame.scale.set(1, 0.6 + 0.6 * Math.abs(Math.sin(time * 11 + index * 1.9)) + attack, 1);
    });
  }

  clear() {
    if (!this.group) return;
    this.scene.remove(this.group);
    const { skin, ...rest } = this.colors;
    const materials = new Set([...Object.values(rest), ...Object.values(skin)]);
    this.fx.dispose();
    this.blackDragon?.dispose();
    this.group.remove(this.fx.group);
    // Geometri dari berkas model dipakai ulang di pemanggilan berikutnya.
    this.group.traverse(child => { if (!child.geometry?.userData.shared) child.geometry?.dispose(); });
    for (const material of materials) material.dispose();
    this.fx = this.group = this.dragon = this.knight = this.bull = this.bird = this.wolf = this.mantis = this.storm = null;
    this.blackDragon = null;
    this.tiger = this.mammoth = this.scorpion = null;
    this.pull.lift = this.pull.turn = 0;
  }
}
