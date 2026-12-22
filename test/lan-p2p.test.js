import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { attachLan } from '../server/lan-server.js';
import { lanPath, validPin } from '../src/lan.js';
import { p2pSocket } from '../src/lan-p2p.js';
import { openLanSocket } from '../src/lan-socket.js';

// Pengganti broker PeerJS dan DataChannel: Node tidak punya WebRTC.
function fakePeerJs() {
  const peers = new Map();
  let guests = 0;
  class Emitter {
    handlers = {};
    on(name, handler) { (this.handlers[name] ??= []).push(handler); }
    emit(name, value) { for (const handler of this.handlers[name] ?? []) handler(value); }
  }
  class Connection extends Emitter {
    open = false;
    send(data) {
      assert.ok(this.open, 'dikirim sebelum koneksi terbuka');
      const other = this.other;
      queueMicrotask(() => { if (other.open) other.emit('data', data); });
    }
    close() {
      for (const end of [this, this.other]) {
        queueMicrotask(() => {
          if (!end.open) return;
          end.open = false;
          end.emit('close');
        });
      }
    }
  }
  return class Peer extends Emitter {
    static peers = peers;
    connections = [];
    constructor(id) {
      super();
      this.id = typeof id === 'string' ? id : 'tamu-' + ++guests;
      queueMicrotask(() => {
        if (peers.has(this.id)) return this.emit('error', { type: 'unavailable-id' });
        peers.set(this.id, this);
        this.emit('open', this.id);
      });
    }
    connect(id) {
      const [mine, theirs] = [new Connection(), new Connection()];
      mine.other = theirs;
      theirs.other = mine;
      this.connections.push(mine);
      queueMicrotask(() => {
        const host = peers.get(id);
        if (!host) return this.emit('error', { type: 'peer-unavailable' });
        host.connections.push(theirs);
        host.emit('connection', theirs);
        mine.open = theirs.open = true;
        mine.emit('open');
        theirs.emit('open');
      });
      return mine;
    }
    destroy() {
      if (peers.get(this.id) === this) peers.delete(this.id);
      for (const connection of this.connections) connection.close();
    }
  };
}

function client(t, socket) {
  const inbox = [];
  const waiting = [];
  socket.onmessage = event => {
    const msg = JSON.parse(event.data);
    const at = waiting.findIndex(w => w.type === msg.type);
    if (at >= 0) waiting.splice(at, 1)[0].resolve(msg);
    else inbox.push(msg);
  };
  t.after(() => socket.close());
  return {
    socket,
    open: new Promise(resolve => { socket.onopen = resolve; }),
    send: msg => socket.send(JSON.stringify(msg)),
    next(type) {
      const at = inbox.findIndex(msg => msg.type === type);
      if (at >= 0) return Promise.resolve(inbox.splice(at, 1)[0]);
      return new Promise(resolve => waiting.push({ type, resolve }));
    },
  };
}

const page = 'contoh.github.io/crushgear/';
const fast = { timeout: 3000 };

async function hostRoom(t, Peer, options = {}) {
  const host = client(t, p2pSocket({ loadPeer: async () => Peer, page, ...options }));
  await host.open;
  host.send({ type: 'create', name: 'Api', gear: 'phoenix' });
  const addresses = await host.next('addresses');
  const lobby = await host.next('lobby');
  return { host, addresses, pin: lobby.pin };
}

async function joinRoom(t, Peer, pin, options = {}) {
  const guest = client(t, p2pSocket({ pin, loadPeer: async () => Peer, page, ...options }));
  await guest.open;
  guest.send({ type: 'join', name: 'Badai', gear: 'onyx', pin });
  return guest;
}

test('P2P: the room creator hosts the duel and both players see mirrored sides', fast, async t => {
  const Peer = fakePeerJs();
  const { host, addresses, pin } = await hostRoom(t, Peer);
  assert.ok(validPin(pin));
  assert.deepEqual(addresses.hosts, [page]);
  const guest = await joinRoom(t, Peer, pin);
  const lobby = await guest.next('lobby');
  assert.equal(lobby.index, 1);
  assert.deepEqual(lobby.players.map(p => p.name), ['Api', 'Badai']);
  host.send({ type: 'ready' });
  guest.send({ type: 'ready' });
  const [a, b] = await Promise.all([host.next('start'), guest.next('start')]);
  assert.deepEqual(a.view.player, b.view.rival);
  const frame = await guest.next('frame');
  assert.equal(frame.paused, false);
  guest.send({ type: 'pause', value: true });
  let paused;
  do paused = await host.next('frame'); while (!paused.paused);
  assert.equal(paused.mine, false);
});

test('P2P: a wrong PIN, a third player and a remote create are refused', fast, async t => {
  const Peer = fakePeerJs();
  const { pin } = await hostRoom(t, Peer);
  const lost = client(t, p2pSocket({ pin: pin === '111111' ? '222222' : '111111', loadPeer: async () => Peer, page }));
  assert.match((await lost.next('closed')).message, /PIN/);
  const guest = await joinRoom(t, Peer, pin);
  await guest.next('lobby');
  const third = await joinRoom(t, Peer, pin);
  assert.match((await third.next('error')).message, /penuh/);
  const sneaky = client(t, p2pSocket({ pin, loadPeer: async () => Peer, page }));
  await sneaky.open;
  const dropped = new Promise(resolve => { sneaky.socket.onclose = resolve; });
  sneaky.send({ type: 'create', name: 'Usil', gear: 'onyx' });
  await dropped;
});

test('P2P: the room closes when either player leaves', fast, async t => {
  const Peer = fakePeerJs();
  const first = await hostRoom(t, Peer);
  const guest = await joinRoom(t, Peer, first.pin);
  await guest.next('lobby');
  first.host.socket.close();
  assert.match((await guest.next('closed')).message, /keluar/);

  const second = await hostRoom(t, Peer);
  const leaver = await joinRoom(t, Peer, second.pin);
  await leaver.next('lobby');
  leaver.socket.close();
  assert.match((await second.host.next('closed')).message, /keluar/);
});

test('P2P: a PIN that is already registered is replaced', fast, async t => {
  const Peer = fakePeerJs();
  const pins = ['345678', '345678', '456789'];
  const makePin = () => pins.shift();
  assert.equal((await hostRoom(t, Peer, { makePin })).pin, '345678');
  assert.equal((await hostRoom(t, Peer, { makePin })).pin, '456789');
});

test('P2P: a guest that falls silent is dropped', fast, async t => {
  const Peer = fakePeerJs();
  const { host, pin } = await hostRoom(t, Peer, { silence: 150, beat: 20 });
  const guest = await joinRoom(t, Peer, pin, { beat: 60000 });
  await guest.next('lobby');
  assert.match((await host.next('closed')).message, /keluar/);
});

async function listen(t, setup) {
  const server = createServer();
  setup?.(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return '127.0.0.1:' + server.address().port;
}

function webSocket(host) {
  return class extends WebSocket {
    constructor(url) { super(url, { origin: 'http://' + host }); }
  };
}

test('LAN socket uses the local server when there is one', fast, async t => {
  const host = await listen(t, attachLan);
  const lan = client(t, openLanSocket('ws://' + host + lanPath, () => assert.fail('tidak perlu P2P'), { Socket: webSocket(host) }));
  await lan.open;
  assert.equal(lan.socket.p2p, false);
  lan.send({ type: 'create', name: 'Api', gear: 'phoenix' });
  assert.ok(validPin((await lan.next('lobby')).pin));
});

test('LAN socket falls back to P2P when the site has no server', fast, async t => {
  const host = await listen(t, server => server.on('upgrade', (req, socket) => socket.destroy()));
  const Peer = fakePeerJs();
  const fallback = () => p2pSocket({ loadPeer: async () => Peer, page });
  const lan = client(t, openLanSocket('ws://' + host + lanPath, fallback, { Socket: webSocket(host) }));
  await lan.open;
  assert.equal(lan.socket.p2p, true);
  assert.equal(lan.socket.local, true);
  lan.send({ type: 'create', name: 'Api', gear: 'phoenix' });
  assert.ok(validPin((await lan.next('lobby')).pin));
});
