import { ARENA_RADIUS } from './config.js';

export function outsideArena({ x, z }, yaw, { halfWidth, rear, front }) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const localX = -x * cos + z * sin;
  const localZ = -x * sin - z * cos;
  const nearestX = Math.max(-halfWidth, Math.min(halfWidth, localX));
  const nearestZ = Math.max(-rear, Math.min(front, localZ));
  return Math.hypot(localX - nearestX, localZ - nearestZ) > ARENA_RADIUS;
}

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
