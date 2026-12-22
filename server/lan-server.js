import { randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';
import { createRooms } from '../src/lan-room.js';
import { lanPath } from '../src/lan.js';

function addresses(server) {
  const { address, port } = server.address();
  const hosts = Object.values(networkInterfaces()).flat()
    .filter(net => net.family === 'IPv4' && !net.internal &&
      (address === '0.0.0.0' || address === '::' || address === net.address));
  return hosts.map(net => net.address + ':' + port);
}

export function attachLan(server) {
  const rooms = createRooms({ makePin: () => String(randomInt(100000, 1000000)), hosts: () => addresses(server) });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  function upgrade(req, socket, head) {
    if (req.url !== lanPath) return;
    const origin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
    if (req.headers.origin !== origin || sockets.clients.size >= 64) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws, req));
  }
  server.on('upgrade', upgrade);

  sockets.on('connection', (ws, req) => {
    const send = message => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 512 * 1024) return ws.terminate();
      ws.send(JSON.stringify(message));
    };
    const link = rooms.connect({ id: req.socket.remoteAddress, send, close: () => ws.close() });
    let alive = true;
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
      send({ type: 'heartbeat' });
    }, 5000);
    ws.on('pong', () => { alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearInterval(heartbeat);
      link.leave();
    });
    ws.on('message', (raw, binary) => {
      if (binary) return ws.close(1008);
      let msg;
      try { msg = JSON.parse(raw); } catch { return ws.close(1008); }
      if (!link.receive(msg)) ws.close(1008);
    });
  });

  const timer = setInterval(rooms.tick, 1000 / 60);
  function stop() {
    clearInterval(timer);
    server.off('upgrade', upgrade);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  }
  server.once('close', stop);
}
