import { CommandDuel, COST } from '../src/command-duel.js';
import { matchResult } from '../src/rules.js';

const sides = ['player', 'rival'];
const reverse = side => side === 'player' ? 'rival' : side === 'rival' ? 'player' : side;

// Satu simulasi untuk kedua layar. Pemain yang menyerang berganti setiap giliran.
export class LanDuel extends CommandDuel {
  turn = 0;

  choose() {
    this.prepareChoice();
    this.turn++;
    this.attacker = (this.exchange + this.rounds.length) % 2;
    this.active = this.attacker;
    this.presses = [0, 0];
  }

  command(index, key, turn) {
    if (this.phase !== 'live' || turn !== this.turn) return false;
    if (this.stageName === 'clash' && key === 'press') {
      this.presses[index]++;
      this.clashPower = this.clashBonus + this.presses[0] - this.presses[1];
      this.pressed = true;
      return true;
    }
    if (this.stageName !== 'choose' || this.active !== index) return false;
    const car = this.cars[index];
    const incoming = this.cars[1 - index].action;
    if (incoming === 'special' && key !== 'guard') return false;
    if (key === 'dash' || key === 'spin') {
      this.selected = key;
      return true;
    }
    if (key === 'press') key = 1;
    if (Number.isInteger(key) && key >= 1 && COST[key - 1] <= car.energy) {
      car.action = this.selected;
      car.level = key;
    } else if (key === 'special' && car.meter === 100) {
      car.action = key;
    } else if (index !== this.attacker && (key === 'guard' || key === 'evade')) {
      car.action = key;
    } else return false;
    this.commit();
    return true;
  }

  // Waktu habis juga melewati jalur ini. Serangan default gratis, pertahanan default kosong.
  commit() {
    this.turn++;
    if (this.active === this.attacker) {
      const car = this.cars[this.active];
      if (!car.action) Object.assign(car, { action: 'dash', level: 1 });
      this.active = 1 - this.active;
      this.selected = 'dash';
      this.stage('choose', 3);
    } else super.commit();
  }

  checkClash(done) {
    if (!done) return;
    const [a, b] = this.presses.map((taps, i) => taps + this.cars[i].level * 1.5);
    this.resolve(sides[a === b ? this.attacker : a > b ? 0 : 1]);
  }

  viewFor(index) {
    const view = this.view;
    const cmd = view.command;
    cmd.turn = this.turn;
    cmd.waiting = cmd.stage === 'choose' && this.active !== index;
    cmd.defending = this.attacker !== index;
    if (cmd.waiting) cmd.selected = null;
    if (cmd.stage === 'clash') {
      const mine = this.presses[index];
      const theirs = this.presses[1 - index];
      Object.assign(cmd, {
        pressed: mine > 0,
        playerTaps: mine,
        rivalTaps: theirs,
        clashPower: mine - theirs + (this.cars[index].level - this.cars[1 - index].level) * 1.5,
      });
    }
    if (index === 0) return view;
    [view.player, view.rival] = [view.rival, view.player];
    view.rounds = view.rounds.map(r => ({ ...r, winner: reverse(r.winner) }));
    view.score = matchResult(view.rounds);
    if (view.cutin) view.cutin = { ...view.cutin, side: reverse(view.cutin.side), casters: view.cutin.casters.map(reverse) };
    cmd.loser = reverse(cmd.loser);
    if (cmd.dodgeAngle != null) cmd.dodgeAngle += Math.PI;
    if (cmd.result === 'Adu kuat menang!') cmd.result = 'Adu kuat kalah!';
    else if (cmd.result === 'Adu kuat kalah!') cmd.result = 'Adu kuat menang!';
    return view;
  }
}
