import { CLASH, EJECT, JURUS, RING } from './config.js';

// Titik terdalam (empat sudut dan moncong) yang menembus dinding, beserta normal ke luarnya.
export function ringWall({ x, z }, yaw, { halfWidth, rear, front }) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let deepest = null;
  for (const [side, ahead] of [[-halfWidth, -rear], [halfWidth, -rear], [-halfWidth, front], [halfWidth, front], [0, front]]) {
    const px = x + cos * side + sin * ahead;
    const pz = z - sin * side + cos * ahead;
    const dx = px - Math.max(-RING.halfStraight, Math.min(RING.halfStraight, px));
    const distance = Math.hypot(dx, pz);
    const depth = distance - RING.radius;
    if (depth > 0 && (!deepest || depth > deepest.depth)) deepest = { depth, nx: dx / distance, nz: pz / distance };
  }
  return deepest;
}

export function bounceOffWall({ x, z }, { nx, nz }, restitution = 0.55) {
  const outward = x * nx + z * nz;
  if (outward <= 0) return { x, z };
  const change = (1 + restitution) * outward;
  return { x: x - change * nx, z: z - change * nz };
}

export const meterGain = impact => Math.min(40, 14 + impact);

export function knockbackSpeed(approach, massRatio, jurus) {
  const speed = (approach - 2.6) * CLASH.knock * massRatio * (jurus ? JURUS.knock : 1);
  return Math.max(0, Math.min(16, speed));
}

export const isEjected = (outwardSpeed, launched) => launched > 0 && outwardSpeed >= EJECT.speed;

export function roundResult(player, rival, remaining) {
  if (player.out || player.hp <= 0) {
    if (rival.out || rival.hp <= 0) return { winner: 'draw', reason: 'simultaneous' };
    return { winner: 'rival', reason: player.out ? 'ringout' : 'knockout' };
  }
  if (rival.out || rival.hp <= 0) {
    return { winner: 'player', reason: rival.out ? 'ringout' : 'knockout' };
  }
  if (remaining > 0) return null;

  const a = Math.ceil(player.hp);
  const b = Math.ceil(rival.hp);
  return { winner: a === b ? 'draw' : a > b ? 'player' : 'rival', reason: 'timeout' };
}

export function matchResult(rounds) {
  const player = rounds.filter(({ winner }) => winner === 'player').length;
  const rival = rounds.filter(({ winner }) => winner === 'rival').length;
  const finished = player === 2 || rival === 2 || rounds.length === 3;
  const outcome = player === rival ? 'draw' : player > rival ? 'win' : 'loss';
  return { player, rival, finished, outcome };
}
