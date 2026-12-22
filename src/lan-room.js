import { gearIds } from './config.js';
import { LanDuel } from './lan-duel.js';
import { playerName, validPin } from './lan.js';

const IDLE = 600000;

// Aturan ruang duel. Dipakai server LAN maupun browser pembuat ruang (P2P),
// jadi tidak boleh bergantung pada Node atau pada jenis koneksinya.
export function createRooms({ makePin, hosts = () => [] }) {
  const rooms = new Map();
  const failures = new Map();

  function lobby(room) {
    const players = room.peers.map(({ name, gear, ready }) => ({ name, gear, ready }));
    room.peers.forEach((p, index) => p.send({ type: 'lobby', players, index, pin: room.pin }));
  }

  function publish(room, type = 'frame') {
    const { duel, peers, events } = room;
    peers.forEach((peer, index) => {
      peer.send({ type, view: duel.viewFor(index), events, paused: peers.some(p => p.paused), mine: peer.paused });
    });
    room.events = [];
  }

  function start(room) {
    room.peers.forEach(p => { p.ready = p.paused = false; });
    room.events = [];
    const [a, b] = room.peers;
    room.duel = new LanDuel(a.gear, b.gear, (kind, data) => room.events.push([kind, data]));
    room.last = performance.now() + 1800;
    publish(room, 'start');
  }

  function closeRoom(room, message) {
    rooms.delete(room.pin);
    for (const p of room.peers) {
      p.room = null;
      p.send({ type: 'closed', message });
      p.close();
    }
  }

  function enter(peer, msg, canCreate) {
    const fail = message => peer.send({ type: 'error', message });
    peer.name = playerName(msg.name);
    if (!peer.name || !gearIds.includes(msg.gear)) return fail('Cek nama pemain dan gear.');
    peer.gear = msg.gear;
    if (msg.type === 'create') {
      if (!canCreate) return false;
      let pin;
      do { pin = makePin(); } while (rooms.has(pin));
      peer.room = { pin, peers: [peer], expires: Date.now() + IDLE };
      rooms.set(pin, peer.room);
      peer.send({ type: 'addresses', hosts: hosts() });
    } else {
      const attempts = failures.get(peer.id) ?? { count: 0, until: Date.now() + 30000 };
      if (attempts.count >= 10) return fail('Terlalu banyak percobaan. Tunggu 30 detik.');
      const target = validPin(msg.pin) && rooms.get(msg.pin);
      if (!target || target.peers.length >= 2) {
        attempts.count++;
        failures.set(peer.id, attempts);
        return fail(target ? 'Ruang sudah penuh.' : 'PIN tidak ditemukan. Periksa PIN dan alamat game.');
      }
      peer.room = target;
      target.peers.push(peer);
    }
    lobby(peer.room);
  }

  function handle(peer, msg) {
    const room = peer.room;
    const { peers, duel } = room;
    if (msg.type === 'ready' && (!duel || duel.phase === 'finished') && peers.length === 2) {
      peer.ready = true;
      if (peers.every(p => p.ready)) start(room);
      else lobby(room);
    } else if (duel && duel.phase !== 'finished') {
      if (msg.type === 'pause' && typeof msg.value === 'boolean') {
        peer.paused = msg.value;
        publish(room);
      } else if (msg.type === 'command' && !peers.some(p => p.paused)) {
        if (duel.command(peers.indexOf(peer), msg.key, msg.turn)) {
          if (msg.key === 'press' || msg.key === 'dash' || msg.key === 'spin') peer.send({ type: 'select' });
          publish(room);
        }
      }
    }
  }

  return {
    connect({ id, send, close, canCreate = true }) {
      const peer = { id, send, close, ready: false, paused: false };
      let budget = 50;
      let since = Date.now();
      return {
        // false berarti pengirim melanggar aturan dan koneksinya harus diputus.
        receive(msg) {
          if (Date.now() - since >= 1000) {
            since = Date.now();
            budget = 50;
          }
          if (--budget < 0) return false;
          if (!msg || typeof msg.type !== 'string') return true;
          if (peer.room) handle(peer, msg);
          else if (msg.type === 'create' || msg.type === 'join') return enter(peer, msg, canCreate) !== false;
          return true;
        },
        leave() {
          if (peer.room) closeRoom(peer.room, 'Lawan keluar dari ruang. Buat ruang baru untuk bertanding lagi.');
        },
      };
    },

    // Panggil sekitar 60 kali per detik.
    tick() {
      const now = performance.now();
      for (const room of rooms.values()) {
        const { duel, peers } = room;
        if (!duel || duel.phase === 'finished' || peers.some(p => p.paused)) {
          if (Date.now() >= room.expires) closeRoom(room, 'Ruang kedaluwarsa setelah 10 menit tidak aktif.');
          if (duel) room.last = Math.max(now, room.last);
          continue;
        }
        if (now <= room.last) continue;
        duel.tick((now - room.last) / 1000);
        room.last = now;
        room.expires = Date.now() + IDLE;
        publish(room);
      }
      for (const [id, attempts] of failures) if (attempts.until <= Date.now()) failures.delete(id);
    },
  };
}
