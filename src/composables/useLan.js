import { reactive } from 'vue';
import { enterLandscape } from '../fullscreen.js';
import { p2pSocket } from '../lan-p2p.js';
import { openLanSocket } from '../lan-socket.js';
import { lanPath, playerName, validPin } from '../lan.js';

export function useLan(onStart, onFrame, onDisconnect, onSelect) {
  const state = reactive({
    open: false, name: '', pin: '', hosts: [], players: [], index: 0, error: '',
    connecting: false, playing: false, mine: false, ready: false,
  });
  let socket;
  let timeout;
  let lastMessage;

  function send(message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function leave() {
    clearInterval(timeout);
    socket?.close();
    socket = undefined;
    Object.assign(state, { open: false, pin: '', hosts: [], players: [], connecting: false,
      error: '', playing: false, mine: false, ready: false });
  }

  function disconnected(message) {
    const playing = state.playing;
    leave();
    state.open = !playing || onDisconnect();
    state.error = message;
  }

  function connect(gear, pin) {
    const name = playerName(state.name);
    if (!name) return state.error = 'Masukkan nama pemain dengan huruf atau angka, maksimal 16 karakter.';
    if (pin !== undefined && !validPin(pin)) return state.error = 'Masukkan PIN 6 digit.';
    leave();
    state.open = state.connecting = true;
    const url = new URL(lanPath, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const page = location.host + location.pathname;
    const ws = socket = openLanSocket(url, () => p2pSocket({ pin, page }));
    const unavailable = () => ws.p2p
      ? 'Koneksi ke lawan terputus. Pastikan kedua perangkat punya internet dan satu Wi-Fi.'
      : 'Koneksi LAN terputus. Buka alamat yang sama dari komputer yang menjalankan npm run lan.';
    lastMessage = Date.now();
    timeout = setInterval(() => {
      // Tuan rumah P2P yang sudah punya ruang tidak bisa terputus dari dirinya sendiri.
      if (ws.local && state.pin) return;
      if (Date.now() - lastMessage > 12000) disconnected(unavailable());
    }, 1000);
    ws.onopen = () => {
      if (socket === ws) send({ type: pin ? 'join' : 'create', name, gear, pin });
    };
    ws.onclose = () => { if (socket === ws) disconnected(unavailable()); };
    ws.onmessage = event => {
      if (socket !== ws) return;
      const msg = JSON.parse(event.data);
      lastMessage = Date.now();
      if (msg.type === 'error' || msg.type === 'closed') return disconnected(msg.message);
      if (msg.type === 'addresses') {
        const hosts = msg.hosts.includes(location.host) ? [location.host] : msg.hosts;
        state.hosts = hosts.map(host => location.protocol + '//' + host);
      } else if (msg.type === 'lobby') {
        Object.assign(state, { pin: msg.pin, players: msg.players, index: msg.index, connecting: false,
          ready: msg.players[msg.index].ready });
      } else if (msg.type === 'start') {
        Object.assign(state, { open: false, playing: true, ready: false });
        onStart(msg);
      } else if (msg.type === 'frame') {
        state.mine = msg.mine;
        onFrame(msg);
      } else if (msg.type === 'select') onSelect();
    };
  }

  function ready() {
    if (state.ready || state.players.length !== 2) return;
    enterLandscape();
    send({ type: 'ready' });
  }

  return { state, connect, leave, send, ready };
}
