export function readInput(keys, touch) {
  const down = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    steer: touch.pointer === null ? down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight') : -touch.x,
    boost: keys.has('Space') || touch.boostPointer !== null,
    special: keys.has('KeyE') || touch.specialPointer != null,
  };
}

// Urutan tombol mengikuti pemetaan standar Gamepad API. Gunakan tepi tekan di loop game.
export function gamepadCommands(pad) {
  const commands = new Set();
  if (!pad) return commands;
  const pressed = i => pad.buttons[i]?.pressed;
  if (pressed(12) || pad.axes[1] < -0.6) commands.add('dash');
  if (pressed(13) || pad.axes[1] > 0.6) commands.add('spin');
  if (pressed(14) || pad.axes[0] < -0.6) commands.add('guard');
  if (pressed(15) || pad.axes[0] > 0.6) commands.add('evade');
  if (pressed(9)) commands.add('pause');
  if (pressed(5)) commands.add('special');
  for (const [index, level] of [[1, 1], [0, 2], [2, 3], [3, 4]]) {
    if (pressed(index)) commands.add(level);
  }
  return commands;
}
