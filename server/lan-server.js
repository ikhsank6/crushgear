import { randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';
import { gearIds } from '../src/config.js';
import { lanPath, playerName, validPin } from '../src/lan.js';
import { LanDuel } from './lan-duel.js';

function addresses(server) {
  const { address, port } = server.address();
  const hosts = Object.values(networkInterfaces()).flat()
    .filter(net => net.family === 'IPv4' && !net.internal &&
      (address === '0.0.0.0' || address === '::' || address === net.address));
  return hosts.map(net => net.address + ':' + port);
}

function send(peer, message) {
  if (peer.ws.readyState === WebSocket.OPEN) peer.ws.send(JSON.stringify(message));
}

function lobby(room) {
  const players = room.peers.map(({ name, gear, ready }) => ({ name, gear, ready }));
  room.peers.forEach((p, index) => send(p, { type: 'lobby', players, index, pin: room.pin }));
}

function publish(room, type = 'frame') {
  const { duel, peers, events } = room;
  peers.forEach((peer, index) => {
    if (peer.ws.bufferedAmount > 512 * 1024) return peer.ws.terminate();
    send(peer, { type, view: duel.viewFor(index), events, paused: peers.some(p => p.paused), mine: peer.paused });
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

export function attachLan(server) {
  const rooms = new Map();
  const failures = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  function upgrade(req, socket, head) {
    if (req.url !== lanPath) return;
    const origin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
    if (req.headers.origin !== origin || sockets.clients.size >= 64) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws, req));
  }
  server.on('upgrade', upgrade);

  function closeRoom(room, message) {
    rooms.delete(room.pin);
    for (const p of room.peers) {
      p.room = null;
      send(p, { type: 'closed', message });
      p.ws.close();
    }
  }

  sockets.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress;
    const peer = { ws, ready: false, paused: false };
    const fail = message => send(peer, { type: 'error', message });
    let alive = true;
    let budget = 50;
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
      send(peer, { type: 'heartbeat' });
    }, 5000);
    ws.on('pong', () => { alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearInterval(heartbeat);
      if (peer.room) closeRoom(peer.room, 'Lawan keluar dari ruang. Buat ruang baru untuk bertanding lagi.');
    });
    ws.on('message', (raw, binary) => {
      if (binary || --budget < 0) return ws.close(1008);
      let msg;
      try { msg = JSON.parse(raw); } catch { return ws.close(1008); }
      if (!msg || typeof msg.type !== 'string') return;
      const room = peer.room;
      if (!room) {
        if (msg.type !== 'create' && msg.type !== 'join') return;
        peer.name = playerName(msg.name);
        if (!peer.name || !gearIds.includes(msg.gear)) return fail('Cek nama pemain dan gear.');
        peer.gear = msg.gear;
        if (msg.type === 'create') {
          let pin;
          do { pin = String(randomInt(100000, 1000000)); } while (rooms.has(pin));
          peer.room = { pin, peers: [peer], expires: Date.now() + 600000 };
          rooms.set(pin, peer.room);
          send(peer, { type: 'addresses', hosts: addresses(server) });
        } else {
          const attempts = failures.get(ip) ?? { count: 0, until: Date.now() + 30000 };
          if (attempts.count >= 10) return fail('Terlalu banyak percobaan. Tunggu 30 detik.');
          const target = validPin(msg.pin) && rooms.get(msg.pin);
          if (!target || target.peers.length >= 2) {
            attempts.count++;
            failures.set(ip, attempts);
            return fail(target ? 'Ruang sudah penuh.' : 'PIN tidak ditemukan. Periksa PIN dan alamat game.');
          }
          peer.room = target;
          target.peers.push(peer);
        }
        lobby(peer.room);
        return;
      }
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
            if (msg.key === 'press' || msg.key === 'dash' || msg.key === 'spin') send(peer, { type: 'select' });
            publish(room);
          }
        }
      }
    });
    const refill = setInterval(() => { budget = 50; }, 1000);
    ws.on('close', () => clearInterval(refill));
  });

  const timer = setInterval(() => {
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
      room.expires = Date.now() + 600000;
      publish(room);
    }
    for (const [ip, attempts] of failures) if (attempts.until <= Date.now()) failures.delete(ip);
  }, 1000 / 60);
  function stop() {
    clearInterval(timer);
    server.off('upgrade', upgrade);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  }
  server.once('close', stop);
}
