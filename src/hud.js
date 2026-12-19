// Ringkasan duel sebatas yang tampil di layar, supaya Vue hanya memperbarui saat angkanya berubah.
export function hudSnapshot(view) {
  const last = view.rounds.at(-1);
  return {
    energy: Math.ceil(view.player.energy),
    meter: Math.floor(view.player.meter),
    jurusReady: view.player.meter >= 100,
    rivalMeter: Math.floor(view.rival.meter),
    weakWall: view.pressure >= 0.5,
    cutinSide: view.cutin?.side ?? null,
    cutinId: view.cutin?.id ?? null,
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
