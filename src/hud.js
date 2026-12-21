import { reasonLabels } from './config.js';

// Ringkasan duel sebatas yang tampil di layar, supaya Vue hanya memperbarui saat angkanya berubah.
export function hudSnapshot(view) {
  const last = view.rounds.at(-1);
  return {
    ...(view.command && {
      ...view.command, progress: Math.round(view.command.progress * 100),
      playerHp: view.player.hp, rivalHp: view.rival.hp, rivalEnergy: view.rival.energy,
      rivalAction: view.rival.action, rivalLevel: view.rival.level,
      playerAction: view.player.action, playerLevel: view.player.level,
    }),
    energy: Math.ceil(view.player.energy),
    meter: Math.floor(view.player.meter),
    jurusReady: view.player.meter >= 100,
    rivalMeter: Math.floor(view.rival.meter),
    weakWall: view.pressure >= 0.5,
    cutinSide: view.cutin?.side ?? null,
    cutinId: view.cutin?.id ?? null,
    cutinPhase: view.cutin?.phase ?? null,
    seconds: Math.ceil(view.remaining),
    round: view.round,
    playerScore: view.score.player,
    rivalScore: view.score.rival,
    phase: view.phase,
    countdown: view.countdown,
    lastWinner: last?.winner ?? null,
    lastReason: last?.reason ?? null,
  };
}

export function sameSnapshot(a, b) {
  return Boolean(a && b) && Object.keys(a).every(key => a[key] === b[key]);
}

// Teks besar di tengah layar: hitung mundur, aba-aba mulai, dan hasil ronde.
export function announcement(hud, started = false) {
  if (!hud) return null;
  if (hud.phase === 'countdown') {
    return { key: `count-${hud.round}-${hud.countdown}`, title: String(hud.countdown), subtitle: hud.stage ? 'Siap meluncur' : 'Atur sudut luncur', tone: 'count' };
  }
  if (hud.phase === 'live') return started ? { key: `go-${hud.round}`, title: 'Mulai!', subtitle: '', tone: 'go' } : null;
  if (hud.phase !== 'break') return null;
  const key = `break-${hud.round}`;
  if (hud.lastWinner === 'draw') return { key, title: 'Seri', subtitle: reasonLabels[hud.lastReason], tone: 'draw' };
  return {
    key, title: hud.stage ? (hud.lastReason === 'ko' ? 'K.O.!' : 'Unggul HP!') : 'Keluar ring!', tone: hud.lastWinner,
    subtitle: hud.lastWinner === 'player' ? 'Ronde ini milikmu' : 'Ronde ini milik lawan',
  };
}

export const stepGear = (ids, current, delta) => ids[(ids.indexOf(current) + delta + ids.length) % ids.length];
