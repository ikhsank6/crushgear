// Pakai server LAN kalau situsnya punya (npm run lan); kalau tidak, misalnya di
// GitHub Pages, pindah ke sambungan langsung antarbrowser.
export function openLanSocket(url, fallback, { Socket = WebSocket, wait = 4000 } = {}) {
  let target;
  let timer;
  let opened = false;
  let closed = false;
  const socket = {
    p2p: false,
    onopen: null,
    onmessage: null,
    onclose: null,
    get readyState() { return target.readyState; },
    get local() { return target.local === true; },
    send: data => target.send(data),
    close() {
      closed = true;
      clearTimeout(timer);
      target.close();
    },
  };

  function use(next) {
    target = next;
    next.onopen = () => {
      opened = true;
      clearTimeout(timer);
      socket.onopen?.();
    };
    next.onmessage = event => socket.onmessage?.(event);
    next.onclose = () => {
      if (!opened && !socket.p2p && !closed) switchOver();
      else socket.onclose?.();
    };
    next.onerror = () => {};
  }

  function switchOver() {
    clearTimeout(timer);
    socket.p2p = true;
    const old = target;
    old.onopen = old.onmessage = old.onclose = null;
    old.close();
    use(fallback());
  }

  use(new Socket(url));
  timer = setTimeout(() => { if (!opened && !closed) switchOver(); }, wait);
  return socket;
}
