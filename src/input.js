export function readInput(keys, touch) {
  const down = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    steer: touch.pointer === null ? down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight') : -touch.x,
    boost: keys.has('Space') || touch.boostPointer !== null,
    special: keys.has('KeyE') || touch.specialPointer != null,
  };
}
