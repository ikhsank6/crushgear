import { gears, STEP } from './config.js';
import { approach, attackPath, grind, orbit, orbitRate, rebound } from './command-motion.js';
import { SUMMON } from './jurus.js';
import { RUSH } from './rush.js';
import { matchResult } from './rules.js';

export const COST = [0, 18, 36, 56];
export const COMMAND_SECONDS = 60;
const clamp = n => Math.min(1, Math.max(0, n));
const attack = action => action === 'dash' || action === 'spin';
const specialTime = SUMMON.rush + SUMMON.rise + SUMMON.strike;
const sides = ['player', 'rival'];
const other = side => side === 'player' ? 'rival' : 'player';

export const commandKeys = {
  ArrowUp: 'dash', KeyW: 'dash', ArrowDown: 'spin', KeyS: 'spin',
  ArrowLeft: 'guard', KeyA: 'guard', ArrowRight: 'evade', KeyD: 'evade',
  Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, KeyE: 'special', Space: 'press',
};

function fighter(id) {
  return { id, hp: 100, energy: 78, meter: 0, hit: 0, boostTime: 0, fall: 0, lift: 0, roll: 0,
    spinning: false, action: null, level: 0 };
}

export class CommandDuel {
  constructor(player, rival, onEvent, { level = 'normal', seed = 0 } = {}) {
    this.ids = [player, rival];
    this.onEvent = onEvent;
    this.difficulty = ({ easy: -1, hard: 1 })[level] ?? 0;
    this.seed = seed;
    this.rounds = [];
    this.startRound();
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  startRound() {
    this.player = fighter(this.ids[0]);
    this.rival = fighter(this.ids[1]);
    this.cars = [this.player, this.rival];
    this.path = null;
    this.phase = 'countdown';
    this.remaining = COMMAND_SECONDS;
    this.cutin = null;
    this.angle = Math.PI;
    this.exchange = 0;
    this.result = '';
    this.stage('launch', 3);
    this.circle(0);
    this.onEvent('count');
  }

  stage(name, seconds) {
    this.stageName = name;
    this.age = 0;
    this.duration = seconds;
  }

  circle(dt) {
    const speed = (gears[this.player.id].speed + gears[this.rival.id].speed) / 2;
    this.angle += dt * orbitRate(this.angle, speed);
    this.cars.forEach((car, i) => Object.assign(car, orbit(this.angle, i)));
  }

  prepareChoice() {
    this.result = '';
    this.selected = 'dash';
    this.pressed = false;
    this.defending = this.exchange % 2 === 1;
    this.stage('choose', 3);
    for (const side of sides) {
      const car = this[side];
      Object.assign(car, { action: null, level: 0, lift: 0, roll: 0, spinning: false });
      if (this.exchange) car.energy = Math.min(100, car.energy + 21);
    }
  }

  choose() {
    this.prepareChoice();
    // Keputusan lawan dikunci sebelum pemain memilih.
    const cpu = this.rival;
    if (this.defending && cpu.meter >= 100) cpu.action = 'special';
    else if (this.defending || (this.exchange > 0 && this.random() < 0.53 + this.difficulty * 0.18)) {
      cpu.action = this.random() < 0.5 ? 'spin' : 'dash';
      const wanted = Math.floor(1.86 + this.random() * 2.5 + this.difficulty * 0.65);
      cpu.level = Math.max(1, Math.min(wanted, COST.filter(cost => cost <= cpu.energy).length));
    } else if (this.exchange > 0 && this.random() < 0.45) cpu.action = 'guard';
  }

  command(key) {
    if (this.phase !== 'live') return false;
    if (this.stageName === 'clash' && key === 'press') {
      this.playerTaps++;
      this.pressed = true;
      this.clashPower = this.playerTaps - this.rivalTaps + this.clashBonus;
      this.onEvent('select');
      return true;
    }
    if (this.stageName !== 'choose') return false;
    if (this.rival.action === 'special' && key !== 'guard' && key !== 'special') return false;
    if (attack(key)) {
      this.selected = key;
      this.onEvent('select');
      return true;
    }
    if (key === 'press') key = 1;
    if (Number.isInteger(key) && COST[key - 1] <= this.player.energy) {
      this.player.action = this.selected;
      this.player.level = key;
    } else if (key === 'special' && this.player.meter === 100) {
      this.player.action = 'special';
    } else if (this.defending && (key === 'guard' || key === 'evade')) {
      this.player.action = key;
    } else return false;
    this.commit();
    return true;
  }

  commit() {
    const { player, rival } = this;
    // Melewatkan kesempatan memberi lawan serangan bebas.
    if (!player.action && !attack(rival.action) && rival.action !== 'special') {
      rival.action = 'dash';
      rival.level = 1;
    }
    const special = player.action === 'special' ? 'player' : rival.action === 'special' ? 'rival' : null;
    this.startAngle = this.angle;
    this.evaded = (player.action === 'evade' && rival.action === 'dash') ||
      (rival.action === 'evade' && player.action === 'dash');
    if (special) {
      this[special].meter = 0;
      this.cutin = { side: special, id: this[special].id, casters: [special], phase: 'rush', time: 0 };
      this.stage('special', specialTime);
      this.onEvent('jurus', this.cutin);
      return;
    }
    for (const car of [player, rival]) {
      if (car.level) car.energy -= COST[car.level - 1];
      car.boostTime = car.level ? 1 : 0;
      car.spinning = car.action === 'spin';
    }
    const attacker = player.level ? player : rival;
    const speed = gears[attacker.id].speed;
    this.path = attackPath(player, rival, this.exchange);
    const spin = player.spinning || rival.spinning;
    this.stage('rush', Math.max(0.38, (spin ? 0.66 : 0.56) - (speed - 6) * 0.028 - attacker.level * 0.023));
    this.onEvent(spin ? 'spin' : 'boost');
  }

  contact() {
    if (attack(this.player.action) && attack(this.rival.action)) {
      this.stage('clash', 2.4);
      this.playerTaps = 0;
      this.rivalTaps = 0;
      this.rivalTapTimer = 0;
      this.clashBonus = (this.player.level - this.rival.level) * 1.5;
      this.clashPower = this.clashBonus;
      this.rivalTapRate = 4.5 + this.difficulty * 1.5;
      this.onEvent('impact', { ...this.path.contact, strength: 0.8 });
    } else {
      this.resolve(attack(this.player.action) ? 'player' : 'rival');
    }
  }

  checkClash(done, dt = 0) {
    if (this.rivalTapRate > 0 && dt > 0) {
      this.rivalTapTimer += dt;
      const interval = 1 / this.rivalTapRate;
      while (this.rivalTapTimer >= interval) {
        this.rivalTapTimer -= interval;
        this.rivalTaps++;
      }
      this.clashPower = this.playerTaps - this.rivalTaps + this.clashBonus;
    }
    if (done || Math.abs(this.clashPower) >= 10) {
      this.resolve(this.clashPower >= 0 ? 'player' : 'rival');
    }
  }

  resolve(winner) {
    const loser = other(winner);
    const from = this[winner];
    const target = this[loser];
    const special = Boolean(this.cutin);
    const guard = target.action === 'guard';
    const blocked = guard && from.action !== 'dash';
    const scale = this.evaded ? 0 : blocked ? 0.22 : guard ? 0.55 : 1;
    const spec = gears[from.id];
    const power = special ? 37 : 9 + from.level * 5 + (from.action === 'spin' ? spec.steering - 1 : spec.boost - 4);
    const damage = Math.round(power * scale * (gears[from.id].mass / gears[target.id].mass) ** 0.35);
    target.hp = Math.max(0, target.hp - damage);
    target.hit = damage ? 0.42 : 0;
    from.meter = Math.min(100, from.meter + (special ? 0 : 26));
    target.meter = Math.min(100, target.meter + 31);
    this.loser = loser;
    this.damage = damage;
    this.result = this.evaded ? 'Lolos!' : guard ? 'Ditahan' : target.hp === 0 ? 'K.O.!' :
      this.stageName === 'clash' ? (winner === 'player' ? 'Adu kuat menang!' : 'Adu kuat kalah!') :
      target.action === 'evade' ? 'Tersapu!' : 'Kena!';
    this.dodgeAngle = this.evaded ? Math.atan2(this.rival.z - this.player.z, this.rival.x - this.player.x) : null;
    this.origins = this.cars.map(({ x, z, yaw, heading, spinTrail }) => ({ x, z, yaw, heading, spinTrail }));
    this.startAngle = this.angle;
    this.cutin = null;
    this.stage('recover', target.hp === 0 ? 1.05 : 0.73);
    if (!this.evaded) {
      const { x, z } = special ? target : this.path.contact;
      this.onEvent('impact', { x, z,
        strength: Math.min(1, 0.32 + damage / 40), jurus: special ? winner : null, guarded: guard });
      if (guard && !special) this.onEvent('guard');
    } else this.onEvent('spin');
  }

  endRound() {
    const delta = this.player.hp - this.rival.hp;
    const result = { winner: delta === 0 ? 'draw' : delta > 0 ? 'player' : 'rival',
      reason: !this.player.hp || !this.rival.hp ? 'ko' : delta ? 'hp' : 'timeout' };
    this.rounds.push(result);
    this.score = matchResult(this.rounds);
    this.phase = 'break';
    this.stage('break', 1.35);
    this.onEvent('round', result);
  }

  tick(dt) {
    // Simulasikan juga pecahan langkah di layar 90/120 Hz agar animasi tidak mengulang frame.
    let left = Math.min(dt, 0.1);
    while (left > 1e-8 && this.phase !== 'finished') {
      const span = Math.min(left, STEP, this.duration - this.age);
      this.step(span);
      left -= span;
    }
  }

  step(dt = STEP) {
    if (this.phase === 'finished') return;
    const before = this.duration - this.age;
    this.age = Math.min(this.duration, this.age + dt);
    const t = this.age / this.duration;
    const done = t >= 1 - 1e-8;
    if (this.phase === 'countdown') {
      if (done) {
        this.phase = 'live';
        this.choose();
        this.onEvent('go');
      } else if (Math.ceil(before - 1e-6) > Math.ceil(this.duration - this.age - 1e-6)) this.onEvent('count');
      return;
    }
    if (this.phase === 'break') {
      if (done && !this.score.finished) this.startRound();
      else if (done) {
        this.phase = 'finished';
        this.onEvent('finish');
      }
      return;
    }
    for (const car of [this.player, this.rival]) car.hit = Math.max(0, car.hit - dt);
    this.remaining = Math.max(0, this.remaining - dt);
    switch (this.stageName) {
      case 'choose':
        this.circle(dt);
        if (!this.remaining) this.endRound();
        else if (done) this.commit();
        break;
      case 'rush':
        this.angle = this.startAngle + 0.48 * t;
        approach(this.cars, this.path, t, this.duration, this.evaded);
        if (done) this.contact();
        break;
      case 'clash': {
        grind(this.cars, this.path, t, dt, this.clashPower);
        this.checkClash(done, dt);
        break;
      }
      case 'special': {
        const cut = this.cutin;
        if (cut.time < SUMMON.rush * RUSH.contact && this.age >= SUMMON.rush * RUSH.contact) {
          const victim = this[other(cut.side)];
          this.onEvent('impact', { x: victim.x, z: victim.z, strength: 0.8 });
        }
        cut.time = this.age;
        cut.phase = this.age < SUMMON.rush ? 'rush' : this.age < SUMMON.rush + SUMMON.rise ? 'summon' : 'strike';
        if (cut.phase === 'strike' && before > SUMMON.strike) this.onEvent('strike');
        if (done) this.resolve(cut.side);
        break;
      }
      case 'recover':
        this.angle = rebound(this.cars, this.origins, this.startAngle, t, this.evaded, this[this.loser], this.damage);
        if (done) {
          if (!this.remaining || !this.player.hp || !this.rival.hp) this.endRound();
          else { this.exchange++; this.choose(); }
        }
        break;
    }
  }

  get view() {
    const stage = this.stageName;
    return { player: this.player, rival: this.rival, phase: this.phase, remaining: this.remaining,
      countdown: Math.max(1, Math.ceil(this.duration - this.age - 1e-6)), score: this.score ?? matchResult([]),
      round: Math.min(3, this.rounds.length + Number(this.phase !== 'break' && this.phase !== 'finished')),
      rounds: this.rounds, contact: stage === 'clash' ? this.path.contact : null, inContact: stage === 'clash', pressure: 0, cutin: this.cutin,
      command: { stage, dodgeAngle: stage === 'recover' ? this.dodgeAngle : null, progress: this.age / this.duration, defending: this.defending, selected: this.selected,
        playerTaps: this.playerTaps ?? 0, rivalTaps: this.rivalTaps ?? 0, clashPower: this.clashPower ?? 0,
        pressed: this.pressed, damage: this.damage, loser: this.loser, result: this.result } };
  }
}
