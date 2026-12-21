import RAPIER from '@dimforge/rapier3d-compat';
import { AUTO, CLASH, EJECT, gears, levels, PRESSURE, RIVAL_LAUNCH, ROUND_SECONDS, SPIN, STEP } from './config.js';
import { GUARD, spirits, strikeVelocity, SUMMON } from './jurus.js';
import { pickMove, steerFor } from './moves.js';
import { bounceOffWall, isEjected, knockbackSpeed, matchResult, meterGain, ringPressure, ringWall, roundResult } from './rules.js';
import { RUSH } from './rush.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrapAngle = value => Math.atan2(Math.sin(value), Math.cos(value));
const blankInput = { steer: 0, boost: false, special: false };
let ready;

export function initPhysics() {
  ready ??= RAPIER.init();
  return ready;
}

function createCar(world, id, x, z, yaw, launch = 0) {
  const spec = gears[id];
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, 0.35, z)
      .enabledTranslations(true, false, true)
      .lockRotations()
      .setCcdEnabled(true)
      .setCanSleep(false),
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(spec.halfWidth, 0.3, (spec.rear + spec.front) / 2)
      .setTranslation(0, 0, (spec.front - spec.rear) / 2)
      .setMass(spec.mass)
      .setFriction(0.12)
      .setRestitution(0.48),
    body,
  );
  const car = { id, spec, body, collider, yaw: yaw + launch, baseYaw: yaw, launch, energy: 100, recharge: 0,
    boostTime: 0, lastBoost: false, speed: 0, out: false, hit: 0, fall: 0,
    meter: 0, lastSpecial: false, launched: 0, flingX: 0, flingZ: 0, spin: null, move: 'charge' };
  rotate(car);
  return car;
}

function rotate(car) {
  car.body.setRotation({ x: 0, y: Math.sin(car.yaw / 2), z: 0, w: Math.cos(car.yaw / 2) }, true);
}

// Jurus dipicu sekali per tekan. Mengembalikan true kalau baru saja aktif.
function fireJurus(car, special) {
  const fired = special && !car.lastSpecial && car.meter >= 100;
  car.lastSpecial = Boolean(special);
  if (fired) car.meter = 0;
  return fired;
}

const easeOut = t => 1 - (1 - t) ** 2;

// Putaran berakhir tepat menghadap arah pantulan, ditambah satu atau dua putaran penuh.
function startSpin(car, velocity, wall, outward) {
  const sense = Math.sign(velocity.x * wall.nz - velocity.z * wall.nx) || 1;
  const turns = outward >= SPIN.hard ? 2 : 1;
  const heading = Math.atan2(velocity.x, velocity.z);
  let total = wrapAngle(heading - car.yaw);
  if (total * sense < 0) total += sense * Math.PI * 2;
  car.spin = { age: 0, seconds: SPIN.seconds * (turns === 2 ? 1.25 : 1), from: car.yaw,
    total: total + sense * Math.PI * 2 * (Math.abs(total) < Math.PI ? turns : turns - 1) };
}

function twirl(car) {
  const { spin } = car;
  spin.age += STEP;
  const t = Math.min(1, spin.age / spin.seconds);
  car.yaw = wrapAngle(spin.from + spin.total * easeOut(t));
  rotate(car);
  if (t >= 1) car.spin = null;
}

function driveCar(car, { steer, boost }, target, plan, onEvent) {
  const { body, spec } = car;
  const velocity = body.linvel();
  car.recharge = Math.max(0, car.recharge - STEP);
  car.boostTime = Math.max(0, car.boostTime - STEP);
  car.hit = Math.max(0, car.hit - STEP);
  car.launched = Math.max(0, car.launched - STEP);
  if (!car.recharge) car.energy = Math.min(100, car.energy + 28 * STEP);
  // Selama melayang akibat hantaman, gear tidak bisa mengemudi atau mengerem ke samping.
  if (car.spin) twirl(car);
  if (car.spin || car.launched > 0) {
    car.lastBoost = boost;
    return { x: velocity.x, y: 0, z: velocity.z };
  }

  const here = body.translation();
  const bearing = Math.atan2(target.x - here.x, target.z - here.z);
  const gap = Math.hypot(target.x - here.x, target.z - here.z);
  car.move = plan.move;
  const style = steerFor(plan.move, plan.time, gap, plan.hand);
  const toTarget = wrapAngle(bearing + style.offset - car.yaw);
  const homing = clamp(toTarget, -style.turn * STEP, style.turn * STEP);
  car.yaw = wrapAngle(car.yaw + steer * spec.steering * AUTO.nudge * STEP + homing);
  rotate(car);

  const x = Math.sin(car.yaw);
  const z = Math.cos(car.yaw);
  let forward = velocity.x * x + velocity.z * z;
  let side = velocity.x * z - velocity.z * x;

  if (boost && !car.lastBoost && car.energy >= 38 && car.boostTime <= 0) {
    car.energy -= 38;
    car.recharge = 0.9;
    car.boostTime = 0.42;
    forward = Math.max(forward, 1.4) + spec.boost;
    onEvent('boost', car);
  }
  car.lastBoost = boost;

  forward += spec.acceleration * 1.27 * style.push * STEP;
  const topSpeed = spec.speed * 1.14 + style.top + spec.boost * (car.boostTime / 0.42);
  forward = clamp(forward, -4.5, topSpeed) * Math.exp(-0.17 * STEP);
  side *= Math.exp(-style.grip * STEP);
  car.speed = forward;
  const nextVelocity = { x: forward * x + side * z, y: 0, z: forward * z - side * x };
  body.setLinvel(nextVelocity, true);
  return nextVelocity;
}

// Dinding dihitung sendiri (bukan collider) supaya gear cepat tidak bisa menembusnya.
function containCar(car, pressure, onEvent) {
  const wall = ringWall(car.body.translation(), car.yaw, car.spec);
  if (!wall) return;
  const velocity = car.body.linvel();
  const outward = velocity.x * wall.nx + velocity.z * wall.nz;
  if (isEjected(outward, car.launched, pressure)) {
    car.out = true;
    car.flingX = wall.nx;
    car.flingZ = wall.nz;
    return;
  }
  if (outward > 0) {
    const next = bounceOffWall(velocity, wall);
    car.body.setLinvel({ x: next.x, y: 0, z: next.z }, true);
    if (!car.spin && outward >= SPIN.speed) {
      startSpin(car, next, wall, outward);
      const { x, z } = car.body.translation();
      onEvent('spin', { x, z });
    } else if (!car.spin && Math.hypot(next.x, next.z) > 0.5) {
      car.yaw = Math.atan2(next.x, next.z);
      rotate(car);
    }
    if (outward > 2.5) {
      const { x, z } = car.body.translation();
      onEvent('wall', { x: x + wall.nx, z: z + wall.nz, strength: Math.min(1, outward / 12) });
    }
  }
  // Setelah berbalik arah, sudut lain bisa menembus: ukur ulang lalu geser masuk.
  const after = ringWall(car.body.translation(), car.yaw, car.spec);
  if (!after) return;
  const { x, y, z } = car.body.translation();
  car.body.setTranslation({ x: x - after.nx * after.depth, y, z: z - after.nz * after.depth }, true);
}

function rivalInput(ai, player, time, level) {
  const a = ai.body.translation();
  const p = player.body.translation();
  const dx = p.x - a.x;
  const dz = p.z - a.z;
  const facing = Math.abs(wrapAngle(Math.atan2(dx, dz) - ai.yaw));
  const gap = Math.hypot(dx, dz) - ai.spec.front - player.spec.front;
  return {
    steer: 0,
    boost: facing < 0.38 && gap > 0 && gap < level.reach * 1.18 && Math.sin(time * 2.4) > level.eager - 0.15,
    special: ai.meter >= 100 && gap < 6,
  };
}

// Lawan menahan jurus hanya pada sebagian kesempatan.
const rivalGuards = (time, level) => Math.sin(time * 7.3) > level.guard;

export class Duel {
  constructor(playerId, rivalId, onEvent, { level = 'normal', seed = 0 } = {}) {
    this.level = levels[level] ?? levels.normal;
    this.seed = seed;
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = STEP;
    this.ids = [playerId, rivalId];
    this.onEvent = onEvent;
    this.rounds = [];
    this.accumulator = 0;
    this.startRound();
  }

  startRound() {
    if (this.player) {
      this.world.removeRigidBody(this.player.body);
      this.world.removeRigidBody(this.rival.body);
    }
    const direction = this.rounds.length % 2 === 0 ? 1 : -1;
    this.player = createCar(this.world, this.ids[0], -7.3 * direction, 0, direction * Math.PI / 2);
    this.rival = createCar(this.world, this.ids[1], 7.3 * direction, 0, -direction * Math.PI / 2,
      RIVAL_LAUNCH[this.rounds.length]);
    this.remaining = ROUND_SECONDS;
    this.countdown = 3;
    this.phase = 'countdown';
    this.inContact = false;
    this.hitCooldown = 0;
    this.freeze = 0;
    this.cutin = null;
    this.roundTime = 0;
    this.pressure = 0;
    this.onEvent('count');
  }

  tick(dt, input = blankInput) {
    this.accumulator += Math.min(dt, 0.1);
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.step(input);
    }
  }

  // Gear dilepas: laju awal mengikuti sudut luncur masing-masing.
  launch() {
    for (const car of [this.player, this.rival]) {
      const speed = car.spec.speed * 0.8;
      car.body.setLinvel({ x: Math.sin(car.yaw) * speed, y: 0, z: Math.cos(car.yaw) * speed }, true);
    }
    this.phase = 'live';
    this.onEvent('go');
  }

  aim(steer) {
    const car = this.player;
    car.launch = clamp(car.launch + steer * AUTO.launchRate * STEP, -AUTO.launchArc, AUTO.launchArc);
    car.yaw = car.baseYaw + car.launch;
    rotate(car);
  }

  step(input) {
    if (this.phase === 'countdown') {
      this.aim(input.steer);
      const previous = Math.ceil(this.countdown - 0.00001);
      this.countdown -= STEP;
      if (this.countdown < 0.0001) {
        this.launch();
      } else if (Math.ceil(this.countdown - 0.00001) < previous) {
        this.onEvent('count');
      }
      return;
    }
    if (this.phase === 'break') {
      this.breakTime -= STEP;
      for (const car of [this.player, this.rival]) if (car.out) car.fall += STEP;
      if (this.breakTime <= 0) {
        if (this.score.finished) {
          this.phase = 'finished';
          this.onEvent('finish');
        } else {
          this.startRound();
        }
      }
      return;
    }
    if (this.phase !== 'live') return;
    if (this.freeze > 0) {
      this.freeze -= STEP;
      const time = this.cutin.time + STEP;
      const phase = time < SUMMON.rush ? 'rush' : time < SUMMON.rush + SUMMON.rise ? 'summon' : 'strike';
      const striking = phase === 'strike' && this.cutin.phase !== 'strike';
      const contact = SUMMON.rush * RUSH.contact;
      if (this.cutin.time < contact && time >= contact) this.ram();
      this.cutin = { ...this.cutin, time, phase };
      if (striking) this.onEvent('strike', this.cutin);
      if (this.freeze <= 0) this.strike(input);
      return;
    }

    const p = this.player.body.translation();
    const r = this.rival.body.translation();
    const inputs = [input, rivalInput(this.rival, this.player, this.roundTime, this.level)];
    const casters = ['player', 'rival'].filter((side, index) => fireJurus(this[side], inputs[index].special));
    if (casters.length) {
      this.summon(casters);
      return;
    }

    this.roundTime += STEP;
    this.remaining = Math.max(0, ROUND_SECONDS - this.roundTime);
    this.pressure = ringPressure(this.roundTime);
    this.hitCooldown = Math.max(0, this.hitCooldown - STEP);

    const plan = side => ({ move: pickMove(this.seed, this.rounds.length, side, this.roundTime),
      time: this.roundTime, hand: (this.rounds.length + side) % 2 ? -1 : 1 });
    const a = driveCar(this.player, inputs[0], r, plan(0), this.onEvent);
    const b = driveCar(this.rival, inputs[1], p, plan(1), this.onEvent);
    this.world.step();
    this.handleImpact(p, r, a, b);

    for (const car of [this.player, this.rival]) containCar(car, this.pressure, this.onEvent);
    const result = roundResult(this.player, this.rival, this.remaining);
    if (!result) return;
    this.rounds.push(result);
    this.score = matchResult(this.rounds);
    this.phase = 'break';
    this.breakTime = this.score.finished ? 1.45 : 2.1;
    this.onEvent('round', result);
  }

  handleImpact(p, r, a, b) {
    // Gesekan tetap terdengar saat gear saling menekan di sela dua hantaman.
    this.inContact = false;
    this.world.contactPair(this.player.collider, this.rival.collider, manifold => {
      if (manifold.numSolverContacts() > 0) {
        this.inContact = true;
        const point = manifold.solverContactPoint(0);
        this.contact = point ? { x: point.x, z: point.z } : { x: (p.x + r.x) / 2, z: (p.z + r.z) / 2 };
      }
    });
    if (!this.inContact || this.hitCooldown > 0) return;
    const distance = Math.hypot(r.x - p.x, r.z - p.z);
    if (distance > this.player.spec.front + this.rival.spec.front + 0.4 || distance < 0.001) return;
    const dx = (r.x - p.x) / distance;
    const dz = (r.z - p.z) / distance;
    const approach = (a.x - b.x) * dx + (a.z - b.z) * dz;
    if (approach < 2.6) return;

    const impact = approach - 2.6;
    // Penyerang yang lebih kencang memberi pentalan lebih besar daripada yang diterimanya.
    const pushA = Math.max(0, a.x * dx + a.z * dz);
    const pushB = Math.max(0, -(b.x * dx + b.z * dz));
    const sides = [
      [this.player, this.rival, dx, dz, pushB / (pushA + pushB)],
      [this.rival, this.player, -dx, -dz, pushA / (pushA + pushB)],
    ];
    for (const [car, opponent, x, z, share] of sides) {
      const charge = clamp(share * 2, 0.5, 1.5);
      const facing = Math.sin(car.yaw) * x + Math.cos(car.yaw) * z;
      // Dihantam dari samping belakang lebih mudah terpental daripada dari depan.
      const exposed = facing > 0.58 ? 0.85 : facing < -0.55 ? 1.15 : 1;
      const strength = (opponent.spec.mass / car.spec.mass) ** CLASH.massPower;
      car.hit = 0.28;
      const computer = car === this.rival;
      car.meter = Math.min(100, car.meter + meterGain(impact) * (computer ? this.level.meter : 1));
      // Minimal 3 supaya dua gear selalu terpisah, tidak saling dorong di tempat.
      const knock = Math.max(3, knockbackSpeed(approach, strength * charge * exposed, false))
        * (1 + this.pressure * (PRESSURE.knock - 1))
        * (computer ? 1 / this.level.weight : this.level.power);
      car.body.setLinvel({ x: -x * knock, y: 0, z: -z * knock }, true);
      car.launched = EJECT.window + (PRESSURE.window - EJECT.window) * this.pressure;
    }
    this.hitCooldown = 0.43;
    this.onEvent('impact', { ...this.contact, strength: Math.min(1, impact / 18), jurus: null });
  }

  // Duel berhenti selama roh muncul. `casters` berisi sisi yang memanggil.
  summon(casters) {
    this.inContact = false;
    this.casters = casters;
    this.freeze = SUMMON.rush + SUMMON.rise + SUMMON.strike;
    this.hitCooldown = 0;
    this.cutin = { side: casters[0], id: this[casters[0]].id, casters, time: 0, phase: 'rush' };
    this.onEvent('jurus', this.cutin);
  }

  // Terjangan pembuka mendarat: hanya percikan dan suara, belum ada yang terlontar.
  ram() {
    const [a, b] = this.casters.length > 1 ? ['player', 'rival']
      : [this.casters[0], this.casters[0] === 'player' ? 'rival' : 'player'];
    const from = this[a].body.translation();
    const to = this[b].body.translation();
    // Satu penyerang: titik kena di moncong lawan. Dua penyerang: bertemu di tengah.
    const gap = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    const share = this.casters.length > 1 ? 0.5 : Math.max(0, 1 - this[b].spec.front / gap);
    this.onEvent('impact', { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share,
      strength: 0.9, jurus: null });
  }

  strike(input) {
    const guards = { player: input.boost, rival: rivalGuards(this.roundTime, this.level) };
    const places = { player: { ...this.player.body.translation() }, rival: { ...this.rival.body.translation() } };
    for (const side of this.casters) {
      const target = side === 'player' ? 'rival' : 'player';
      const caster = this[side];
      const victim = this[target];
      const guarded = Boolean(guards[target]) && victim.energy >= GUARD.cost;
      if (guarded) {
        victim.energy -= GUARD.cost;
        victim.recharge = 0.9;
        victim.lastBoost = true;
      }
      const push = strikeVelocity(spirits[caster.id].kind, places[side], places[target], guarded);
      victim.body.setLinvel({ x: push.x, y: 0, z: push.z }, true);
      victim.launched = guarded ? GUARD.window : SUMMON.window;
      victim.hit = 0.5;
      victim.spin = null;
      if (!this.casters.includes(target)) caster.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.onEvent('impact', { x: places[target].x, z: places[target].z, strength: 1, jurus: side, guarded });
    }
    this.cutin = null;
    this.hitCooldown = 0.43;
  }

  get view() {
    const car = item => ({ ...item.body.translation(), id: item.id, yaw: item.yaw,
      energy: item.energy, boostTime: item.boostTime, hit: item.hit, fall: item.fall,
      meter: item.meter, flingX: item.flingX, flingZ: item.flingZ, spinning: Boolean(item.spin) });
    return {
      player: car(this.player), rival: car(this.rival),
      countdown: Math.max(1, Math.ceil(this.countdown - 0.00001)),
      remaining: this.remaining, round: Math.min(3, this.rounds.length + Number(this.phase !== 'break' && this.phase !== 'finished')),
      score: this.score ?? matchResult(this.rounds), rounds: this.rounds,
      phase: this.phase,
      inContact: this.inContact, contact: this.inContact ? this.contact : null,
      pressure: this.pressure,
      cutin: this.cutin,
    };
  }

  free() {
    this.world.free();
  }
}
