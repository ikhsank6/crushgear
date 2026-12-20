// Gerak otomatis. Tiap beberapa detik gear memilih polanya sendiri, supaya duel tidak selalu berupa
// dua gear yang lurus saling tabrak. Pilihan dihitung dari benih pertandingan, jadi bisa diulang.
import { AUTO } from './config.js';

// Lama awal ronde yang selalu lurus (sudut luncur pemain tetap berarti) dan lama tiap pola.
export const MOVES = { opening: 1.2, seconds: 1.4 };

const patterns = ['weave', 'flank', 'charge', 'dash', 'drift', 'charge'];

const scramble = value => {
  const x = Math.sin(value * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
};

const slotOf = (side, time) => Math.floor((time - MOVES.opening) / MOVES.seconds + side * 0.5) + 1;

export function pickMove(seed, round, side, time) {
  if (time < MOVES.opening) return 'charge';
  const roll = scramble(seed * 31 + round * 17 + side * 7 + slotOf(side, time) * 3.7);
  return patterns[Math.floor(roll * patterns.length)];
}

// Cara satu pola mengemudi: `offset` sudut dari arah lawan, `turn` laju belok, `push` pengali
// akselerasi, `top` tambahan laju puncak, dan `grip` cengkeraman ke samping (kecil = meluncur).
export function steerFor(move, time, gap, hand) {
  const base = { offset: 0, turn: AUTO.homing, push: 1, top: 0, grip: 3.1 };
  if (move === 'weave') return { ...base, offset: Math.sin(time * 7) * 0.8, turn: 3.4 };
  if (move === 'flank') return { ...base, offset: gap > 3 ? hand * 1.15 : 0, turn: 2.8 };
  if (move === 'dash') return { ...base, turn: 2.6, push: 1.5, top: 1.3 };
  if (move === 'drift') return { ...base, offset: hand * 0.55, turn: 2.6, grip: 0.8 };
  return base;
}
