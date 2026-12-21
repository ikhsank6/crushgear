import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { LanDuel } from '../server/lan-duel.js';
import { attachLan } from '../server/lan-server.js';
import { lanPath, playerName, validPin } from '../src/lan.js';

function advance(game, stage) {
  for (let i = 0; i < 400 && game.stageName !== stage; i++) game.step();
  assert.equal(game.stageName, stage);
}

function match() {
  const game = new LanDuel('phoenix', 'onyx', () => {});
  advance(game, 'choose');
  return game;
}

test('LAN validates the nickname and six-digit room PIN', () => {
  assert.equal(playerName('  Awan   3  '), 'Awan 3');
  for (const bad of ['', '  ', null, {}, 'x'.repeat(17), 'X\u202eY']) assert.equal(playerName(bad), '');
  assert.ok(validPin('234567'));
  for (const bad of ['1', '1.2534', '12345', '1234567', 123456]) assert.ok(!validPin(bad));
});

test('LAN alternates the lead and rejects out-of-turn, delayed or unaffordable moves', () => {
  const game = match();
  const turn = game.turn;
  assert.equal(game.viewFor(1).command.waiting, true);
  assert.equal(game.command(1, 3, turn), false);
  assert.equal(game.command(0, 'guard', turn), false);
  assert.equal(game.command(0, 'special', turn), false);
  assert.equal(game.command(0, 4, turn), true);
  assert.equal(game.command(1, 'evade', turn), false);
  assert.equal(game.command(1, 'evade', game.turn), true);
  advance(game, 'recover');
  assert.equal(game.damage, 0);
  advance(game, 'choose');
  assert.equal(game.active, 1);
  game.command(1, 2, game.turn);
  assert.equal(game.command(0, 4, game.turn), false);
  game.command(0, 'guard', game.turn);
  advance(game, 'recover');
  assert.ok(game.damage > 0);
  assert.equal(game.viewFor(1).command.loser, 'rival');
});

test('LAN clash counts repeated presses from both players', () => {
  const game = match();
  game.command(0, 'spin', game.turn);
  game.command(0, 3, game.turn);
  game.command(1, 1, game.turn);
  advance(game, 'clash');
  assert.ok(game.command(0, 'press', game.turn));
  assert.equal(game.viewFor(1).command.pressed, false);
  for (let i = 0; i < 6; i++) assert.ok(game.command(1, 'press', game.turn));
  assert.equal(game.viewFor(0).command.playerTaps, 1);
  assert.equal(game.viewFor(0).command.rivalTaps, 6);
  assert.equal(game.viewFor(1).command.playerTaps, 6);
  assert.equal(game.viewFor(1).command.rivalTaps, 1);
  advance(game, 'recover');
  assert.equal(game.viewFor(0).command.result, 'Adu kuat kalah!');
  assert.equal(game.viewFor(1).command.result, 'Adu kuat menang!');
  assert.equal(game.viewFor(0).player.hp, game.viewFor(1).rival.hp);
});

test('LAN timeout advances the attacker and defender, with mirrored specials and match scores', () => {
  const game = match();
  advance(game, 'recover');
  assert.ok(game.rival.hp < 100);
  advance(game, 'choose');
  game.rival.meter = 100;
  game.command(1, 'special', game.turn);
  assert.equal(game.command(0, 'evade', game.turn), false);
  game.command(0, 'guard', game.turn);
  assert.equal(game.viewFor(1).cutin.side, 'player');
  assert.equal(game.viewFor(0).cutin.side, 'rival');
  for (let i = 0; i < 3000 && game.phase !== 'finished'; i++) game.tick(0.1);
  assert.equal(game.phase, 'finished');
  const [a, b] = [game.viewFor(0), game.viewFor(1)];
  assert.equal(a.score.rival, b.score.player);
  assert.equal(a.score.player, b.score.rival);
  assert.equal(a.rounds.length, b.rounds.length);
});

test('LAN room requires a valid PIN, two ready players, shared pause and closes on exit', { timeout: 5000 }, async t => {
  const server = createServer();
  attachLan(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  const sockets = [];
  t.after(() => {
    for (const ws of sockets) ws.terminate();
    server.close();
  });
  async function connect() {
    const ws = new WebSocket('ws://' + host + lanPath, { origin: 'http://' + host });
    sockets.push(ws);
    await once(ws, 'open');
    return ws;
  }
  function receive(ws, type) {
    return new Promise(resolve => {
      function message(data) {
        const msg = JSON.parse(data);
        if (msg.type !== type) return;
        ws.off('message', message);
        resolve(msg);
      }
      ws.on('message', message);
    });
  }
  const [a, b, c] = await Promise.all([connect(), connect(), connect()]);
  a.send(JSON.stringify({ type: 'create', name: 'Api', gear: 'phoenix' }));
  const { pin } = await receive(a, 'lobby');
  assert.ok(validPin(pin));
  const join = { type: 'join', name: 'Badai', gear: 'onyx', pin };
  b.send(JSON.stringify({ ...join, pin: '000000' }));
  assert.match((await receive(b, 'error')).message, /PIN/);
  b.send(JSON.stringify(join));
  const room = await receive(b, 'lobby');
  assert.equal(room.index, 1);
  assert.deepEqual(room.players.map(p => p.name), ['Api', 'Badai']);
  c.send(JSON.stringify(join));
  assert.match((await receive(c, 'error')).message, /penuh/);
  a.send('{"type":"ready"}');
  assert.equal((await receive(b, 'lobby')).players[0].ready, true);
  const started = Promise.all([receive(a, 'start'), receive(b, 'start')]);
  b.send('{"type":"ready"}');
  const [first, second] = await started;
  assert.deepEqual(first.view.player, second.view.rival);
  b.send('{"type":"pause","value":true}');
  assert.equal((await receive(a, 'frame')).paused, true);
  a.send('{"type":"pause","value":false}');
  assert.equal((await receive(a, 'frame')).paused, true);
  b.send('{"type":"pause","value":false}');
  assert.equal((await receive(a, 'frame')).paused, false);
  a.close();
  assert.match((await receive(b, 'closed')).message, /keluar/);
  c.send(JSON.stringify(join));
  assert.match((await receive(c, 'error')).message, /PIN/);
});

test('LAN clash moves the contact point toward the player losing the push', () => {
  const drive = pressing => {
    const duel = match();
    duel.command(0, 2, duel.turn);
    duel.command(1, 2, duel.turn);
    advance(duel, 'clash');
    for (let i = 0; i < 30; i++) {
      if (i % 5 === 0) duel.command(pressing, 'press', duel.turn);
      duel.step();
    }
    const { normal, center, contact } = duel.path;
    assert.deepEqual(duel.viewFor(0).contact, duel.viewFor(1).contact);
    return (contact.x - center.x) * normal.x + (contact.z - center.z) * normal.z;
  };
  assert.ok(drive(0) - drive(1) > 1.5);
});
