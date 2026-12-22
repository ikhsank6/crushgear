import { createRooms } from './lan-room.js';

const prefix = 'gear-bentur-lan-';
// Tanpa server TURN: data duel hanya lewat jalur langsung antarperangkat.
const options = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };
const unreachable = 'Tidak bisa terhubung. Pastikan internet aktif dan kedua perangkat satu Wi-Fi.';
const notFound = 'PIN tidak ditemukan. Periksa PIN dan pastikan teman masih membuka ruangnya.';

const randomPin = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
const loadPeerJs = async () => (await import('peerjs')).Peer;

// Meniru WebSocket ke server LAN. Tanpa PIN, browser ini menjadi tuan rumah ruang;
// dengan PIN, ia menyambung langsung ke browser tuan rumah.
export function p2pSocket({ pin, page, loadPeer = loadPeerJs, makePin = randomPin, beat = 5000, silence = 12000 }) {
  let peer;
  let room;
  let remote;
  let timers = [];
  let closed = false;
  const socket = {
    readyState: 0,
    // Tuan rumah tidak perlu curiga kalau dirinya sendiri diam.
    local: !pin,
    onopen: null,
    onmessage: null,
    onclose: null,
    send(data) {
      if (socket.readyState !== 1) return;
      if (room) room.local.receive(JSON.parse(data));
      else remote.send(data);
    },
    close() {
      if (closed) return;
      closed = true;
      socket.readyState = 3;
      timers.forEach(clearInterval);
      room?.local.leave();
      // Beri waktu pesan "ruang ditutup" sampai ke lawan sebelum koneksi dibuang.
      const old = peer;
      if (old) setTimeout(() => old.destroy(), 300);
    },
  };

  // Pesan ke pemain di browser ini diantar terurut setelah pemanggilnya selesai.
  function deliver(data) {
    queueMicrotask(() => { if (!closed) socket.onmessage?.({ data }); });
  }

  function finish(message) {
    queueMicrotask(() => {
      if (closed) return;
      if (message) socket.onmessage?.({ data: JSON.stringify({ type: 'closed', message }) });
      if (closed) return;
      socket.close();
      socket.onclose?.();
    });
  }

  function opened() {
    socket.readyState = 1;
    socket.onopen?.();
  }

  function transmit(connection, data) {
    if (!connection.open) return;
    if (connection.dataChannel?.bufferedAmount > 512 * 1024) return connection.close();
    connection.send(data);
  }

  function accept(connection, guests) {
    if (guests.size >= 8) return connection.close();
    const guest = { seen: Date.now() };
    const link = room.rooms.connect({
      id: connection.peer,
      canCreate: false,
      send: message => transmit(connection, JSON.stringify(message)),
      close: () => setTimeout(() => connection.close(), 100),
    });
    guest.drop = () => {
      if (!guests.delete(guest)) return;
      link.leave();
      connection.close();
    };
    guest.send = data => transmit(connection, data);
    guests.add(guest);
    connection.on('data', data => {
      guest.seen = Date.now();
      let msg;
      try {
        if (typeof data !== 'string' || data.length > 1024) throw new Error('pesan tidak dikenal');
        msg = JSON.parse(data);
      } catch {
        return guest.drop();
      }
      if (!link.receive(msg)) guest.drop();
    });
    connection.on('close', guest.drop);
    connection.on('error', guest.drop);
  }

  function host(Peer, attempt) {
    const code = makePin();
    peer = new Peer(prefix + code, options);
    peer.on('open', () => {
      if (closed || room) return;
      const rooms = createRooms({ makePin: () => code, hosts: () => [page] });
      const local = rooms.connect({
        id: 'local',
        send: message => deliver(JSON.stringify(message)),
        close: () => finish(),
      });
      room = { rooms, local };
      const guests = new Set();
      peer.on('connection', connection => accept(connection, guests));
      const heartbeat = JSON.stringify({ type: 'heartbeat' });
      let checked = Date.now();
      let sent = checked;
      timers = [setInterval(rooms.tick, 1000 / 60), setInterval(() => {
        const now = Date.now();
        // Tab yang baru bangun dari tidur tidak boleh langsung menuduh lawan hilang.
        if (now - checked > Math.max(3000, silence / 2)) for (const guest of guests) guest.seen = now;
        checked = now;
        if (now - sent >= beat) {
          sent = now;
          deliver(heartbeat);
          for (const guest of guests) guest.send(heartbeat);
        }
        for (const guest of guests) if (now - guest.seen > silence) guest.drop();
      }, Math.min(1000, beat))];
      opened();
    });
    peer.on('error', error => {
      if (closed || room) return;
      if (error.type === 'unavailable-id' && attempt < 5) {
        peer.destroy();
        host(Peer, attempt + 1);
      } else finish(unreachable);
    });
    // Broker hanya dibutuhkan agar teman bisa menemukan ruang ini.
    peer.on('disconnected', () => {
      const current = peer;
      setTimeout(() => { if (!closed && !current.destroyed) current.reconnect(); }, 2000);
    });
  }

  function join(Peer) {
    peer = new Peer(options);
    peer.on('open', () => {
      if (closed || remote) return;
      remote = peer.connect(prefix + pin, { reliable: true, serialization: 'raw' });
      remote.on('open', () => {
        if (closed) return;
        const heartbeat = JSON.stringify({ type: 'heartbeat' });
        timers = [setInterval(() => transmit(remote, heartbeat), beat)];
        opened();
      });
      remote.on('data', data => { if (typeof data === 'string') deliver(data); });
      remote.on('close', () => finish());
      remote.on('error', () => finish());
    });
    peer.on('error', error => {
      // Setelah tersambung, gangguan broker tidak memutus duel.
      if (closed || socket.readyState === 1) return;
      finish(error.type === 'peer-unavailable' ? notFound : unreachable);
    });
  }

  loadPeer().then(Peer => {
    if (closed) return;
    if (pin) join(Peer);
    else host(Peer, 0);
  }).catch(() => finish(unreachable));

  return socket;
}
