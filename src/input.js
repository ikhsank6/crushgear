export function readInput(keys, touch) {
  const down = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    drive: touch.pointer === null ? down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') : -touch.y,
    steer: touch.pointer === null ? down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight') : -touch.x,
    boost: keys.has('Space') || touch.boostPointer !== null,
  };
}
