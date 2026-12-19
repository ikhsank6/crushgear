import RAPIER from '@dimforge/rapier3d-compat';
import { gears, ROUND_SECONDS, STEP } from './config.js';
import { bounceOffWall, matchResult, ringWall, roundResult } from './rules.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrapAngle = value => Math.atan2(Math.sin(value), Math.cos(value));
const blankInput = { steer: 0, drive: 0, boost: false };
let ready;

export function initPhysics() {
  ready ??= RAPIER.init();
  return ready;
}

function createCar(world, id, x, z, yaw) {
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
  const car = { id, spec, body, collider, yaw, hp: 100, energy: 100, recharge: 0,
    boostTime: 0, lastBoost: false, speed: 0, out: false, hit: 0, fall: 0 };
  rotate(car);
  return car;
}

function rotate(car) {
  car.body.setRotation({ x: 0, y: Math.sin(car.yaw / 2), z: 0, w: Math.cos(car.yaw / 2) }, true);
}

function driveCar(car, { steer, drive, boost }, onEvent) {
  const { body, spec } = car;
  const velocity = body.linvel();
  const currentSpeed = Math.hypot(velocity.x, velocity.z);
  const steeringStrength = 0.32 + 0.68 * Math.min(currentSpeed / 3.8, 1);
  car.yaw = wrapAngle(car.yaw + steer * spec.steering * steeringStrength * STEP);
  rotate(car);

  const x = Math.sin(car.yaw);
  const z = Math.cos(car.yaw);
  let forward = velocity.x * x + velocity.z * z;
  let side = velocity.x * z - velocity.z * x;

  car.recharge = Math.max(0, car.recharge - STEP);
  car.boostTime = Math.max(0, car.boostTime - STEP);
  car.hit = Math.max(0, car.hit - STEP);
  if (boost && !car.lastBoost && car.energy >= 38 && car.boostTime <= 0) {
    car.energy -= 38;
    car.recharge = 0.9;
    car.boostTime = 0.42;
    forward = Math.max(forward, 1.4) + spec.boost;
    onEvent('boost', car);
  }
  car.lastBoost = boost;
  if (!car.recharge) car.energy = Math.min(100, car.energy + 28 * STEP);

  forward += drive * spec.acceleration * STEP;
  const topSpeed = spec.speed + spec.boost * (car.boostTime / 0.42);
  forward = clamp(forward, -4.5, topSpeed) * Math.exp(-(drive ? 0.17 : 2.05) * STEP);
  side *= Math.exp(-3.1 * STEP);
  car.speed = forward;
  const nextVelocity = { x: forward * x + side * z, y: 0, z: forward * z - side * x };
  body.setLinvel(nextVelocity, true);
  return nextVelocity;
}

// Dinding dihitung sendiri (bukan collider) supaya gear cepat tidak bisa menembusnya.
function containCar(car, onEvent) {
  const wall = ringWall(car.body.translation(), car.yaw, car.spec);
  if (!wall) return;
  const velocity = car.body.linvel();
  const outward = velocity.x * wall.nx + velocity.z * wall.nz;
  if (outward > 0) {
    const next = bounceOffWall(velocity, wall);
    car.body.setLinvel({ x: next.x, y: 0, z: next.z }, true);
    if (car.speed > 0 && Math.hypot(next.x, next.z) > 0.5) {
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

function rivalInput(ai, player, time) {
  const a = ai.body.translation();
  const p = player.body.translation();
  const dx = p.x - a.x + Math.sin(time * 1.4) * 0.65;
  const dz = p.z - a.z;
  const angle = wrapAngle(Math.atan2(dx, dz) - ai.yaw);
  const distance = Math.hypot(dx, dz);
  const facing = Math.abs(angle);
  const drive = facing > 1.35 ? 0.24 : facing > 0.55 ? 0.63 : 1;
  return {
    steer: clamp(angle * 1.6, -1, 1),
    drive,
    boost: facing < 0.27 && distance > 3.6 && distance < 6.3 && Math.sin(time * 2.4) > 0.15,
  };
}

export class Duel {
  constructor(playerId, rivalId, onEvent) {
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
    this.player = createCar(this.world, this.ids[0], -4.9 * direction, 0, direction * Math.PI / 2);
    this.rival = createCar(this.world, this.ids[1], 4.9 * direction, 0, -direction * Math.PI / 2);
    this.remaining = ROUND_SECONDS;
    this.countdown = 3;
    this.phase = 'countdown';
    this.hitCooldown = 0;
    this.roundTime = 0;
    this.onEvent('count');
  }

  tick(dt, input = blankInput) {
    this.accumulator += Math.min(dt, 0.1);
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.step(input);
    }
  }

  step(input) {
    if (this.phase === 'countdown') {
      const previous = Math.ceil(this.countdown - 0.00001);
      this.countdown -= STEP;
      if (this.countdown < 0.0001) {
        this.phase = 'live';
        this.onEvent('go');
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

    this.roundTime += STEP;
    this.remaining = Math.max(0, ROUND_SECONDS - this.roundTime);
    this.hitCooldown = Math.max(0, this.hitCooldown - STEP);

    const p = this.player.body.translation();
    const r = this.rival.body.translation();
    const a = driveCar(this.player, input, this.onEvent);
    const b = driveCar(this.rival, rivalInput(this.rival, this.player, this.roundTime), this.onEvent);
    this.world.step();
    this.handleImpact(p, r, a, b);

    for (const car of [this.player, this.rival]) containCar(car, this.onEvent);
    const result = roundResult(this.player, this.rival, this.remaining);
    if (!result) return;
    this.rounds.push(result);
    this.score = matchResult(this.rounds);
    this.phase = 'break';
    this.breakTime = this.score.finished ? 1.45 : 2.1;
    this.onEvent('round', result);
  }

  handleImpact(p, r, a, b) {
    if (this.hitCooldown > 0) return;
    const distance = Math.hypot(r.x - p.x, r.z - p.z);
    if (distance > this.player.spec.front + this.rival.spec.front + 0.4 || distance < 0.001) return;
    const dx = (r.x - p.x) / distance;
    const dz = (r.z - p.z) / distance;
    const approach = (a.x - b.x) * dx + (a.z - b.z) * dz;
    if (approach < 2.6) return;
    let contact = false;
    this.world.contactPair(this.player.collider, this.rival.collider, manifold => {
      if (manifold.numSolverContacts() > 0) contact = true;
    });
    if (!contact) return;

    const impact = (approach - 2.6) * 3.05;
    const sides = [
      [this.player, this.rival, dx, dz],
      [this.rival, this.player, -dx, -dz],
    ];
    for (const [car, opponent, x, z] of sides) {
      const facing = Math.sin(car.yaw) * x + Math.cos(car.yaw) * z;
      const exposed = facing > 0.58 ? 0.65 : facing < -0.55 ? 1.12 : 1;
      const strength = opponent.spec.mass / car.spec.mass;
      car.hp = Math.max(0, car.hp - Math.min(42, impact * strength * exposed));
      car.hit = 0.28;
    }
    this.hitCooldown = 0.43;
    this.onEvent('impact', { x: (p.x + r.x) / 2, z: (p.z + r.z) / 2, strength: Math.min(1, impact / 25) });
  }

  get view() {
    const car = item => ({ ...item.body.translation(), id: item.id, yaw: item.yaw, hp: item.hp,
      energy: item.energy, boostTime: item.boostTime, hit: item.hit, fall: item.fall });
    return {
      player: car(this.player), rival: car(this.rival),
      countdown: Math.max(1, Math.ceil(this.countdown - 0.00001)),
      remaining: this.remaining, round: Math.min(3, this.rounds.length + Number(this.phase !== 'break' && this.phase !== 'finished')),
      score: this.score ?? matchResult(this.rounds), rounds: this.rounds,
      phase: this.phase,
    };
  }

  free() {
    this.world.free();
  }
}
