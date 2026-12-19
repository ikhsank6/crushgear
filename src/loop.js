// Satu rantai requestAnimationFrame, walau start() dipanggil berkali-kali.
export function createLoop(callback, raf = next => requestAnimationFrame(next)) {
  let running = false;
  let last = null;

  function frame(now) {
    const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    callback(seconds);
    raf(frame);
  }

  return {
    start() {
      if (running) return;
      running = true;
      raf(frame);
    },
    reset() {
      last = null;
    },
  };
}
